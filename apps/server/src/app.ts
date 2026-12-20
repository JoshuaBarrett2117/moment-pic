import Fastify from "fastify";
import { STATUS_CODES } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import fastifyCompress from "@fastify/compress";
import zlib from "node:zlib";

import { env } from "./config/env.js";
import { getSession } from "./lib/auth.js";
import { isAllowedForRole } from "./lib/permissions.js";
import { ensureInitialAdmin, purgeExpiredSessions } from "./services/auth-service.js";
import { AdminPasswordConfigError } from "./config/security.js";
import { sealLegacyAiTokenDb } from "./repositories/smart-album-repository.js";
import { CLIENT_CLOSED_STATUS, isClientAbortError, isReplyChannelClosed } from "./lib/media-request.js";
import { isAllowedOrigin } from "./lib/origin.js";
import { applySecurityHeaders } from "./lib/security-headers.js";
import { albumProgressRoutes } from "./routes/album-progress.js";
import { albumRoutes } from "./routes/albums.js";
import { authRoutes } from "./routes/auth.js";
import { CLIENT_ERROR_PATH, clientErrorRoutes } from "./routes/client-errors.js";
import { assetRoutes } from "./routes/assets.js";
import { healthRoutes } from "./routes/health.js";
import { libraryRootRoutes } from "./routes/library-roots.js";
import { scanRoutes } from "./routes/scan.js";
import { smartAlbumRoutes } from "./routes/smart-albums.js";
import { systemConfigRoutes } from "./routes/system-config.js";
import { networkRoutes } from "./routes/network.js";
import { userBackgroundRoutes } from "./routes/user-background.js";
import { wsService } from "./services/websocket-service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(env.publicDir);

const getPathname = (url: string): string => {
  const queryIndex = url.indexOf("?");
  return queryIndex >= 0 ? url.slice(0, queryIndex) : url;
};

const appendUtf8Charset = (contentType: string): string => {
  if (/;\s*charset=/i.test(contentType)) {
    return contentType;
  }

  const normalized = contentType.toLowerCase();
  const shouldForceUtf8 =
    normalized.startsWith("text/") ||
    normalized.startsWith("application/json") ||
    normalized.startsWith("application/javascript") ||
    normalized.startsWith("text/javascript") ||
    normalized.startsWith("application/xml") ||
    normalized.startsWith("image/svg+xml");

  return shouldForceUtf8 ? `${contentType}; charset=utf-8` : contentType;
};

/** 只压缩 JSON 和纯文本（API 响应）；其它类型（图片、HTML、JS、CSS）交给各自的路径处理。 */
export const API_COMPRESSIBLE_TYPES = /^(application\/json|application\/problem\+json|text\/plain)(\s*;|$)/i;
export const API_COMPRESS_THRESHOLD_BYTES = 1024;

export const buildApp = () => {
  let startupDbError: unknown = null;
  try {
    ensureInitialAdmin(env.adminPassword, { reset: process.env.ADMIN_PASSWORD_RESET === "true" });
    purgeExpiredSessions();
    sealLegacyAiTokenDb();
  } catch (error) {
    // 配置错误（缺少/非法 ADMIN_PASSWORD）拒绝启动；数据库暂不可用时继续启动，由 /api/v1/health 报 503
    if (error instanceof AdminPasswordConfigError) throw error;
    startupDbError = error;
  }
  const app = Fastify({
    logger: { level: env.logLevel },
    trustProxy: env.trustedProxies.length ? env.trustedProxies : false
  });

  app.decorate("config", env);
  app.decorateRequest("authSession", null);
  if (startupDbError) app.log.error({ err: startupDbError }, "启动时初始化管理员失败（数据库不可用），稍后登录将失败");

  wsService.initialize(app);

  app.addHook("onRequest", async (request, reply) => {
    applySecurityHeaders(reply);
    const origin = request.headers.origin;
    if (origin) reply.header("Vary", "Origin");
    if (origin && isAllowedOrigin(request.raw, app.config.wsAllowedOrigins)) {
      reply.header("Access-Control-Allow-Origin", origin);
      reply.header("Access-Control-Allow-Credentials", "true");
      reply.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
      reply.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS");
    }

    if (request.method === "OPTIONS") {
      return reply.status(200).send();
    }

    const pathname = getPathname(request.url);

    if (pathname === "/ws") {
      return;
    }

    if (pathname.startsWith("/api/")) {
      if (pathname === "/api/v1/auth/login" || pathname === "/api/v1/auth/logout" || pathname === "/api/v1/health" || pathname === CLIENT_ERROR_PATH || pathname.startsWith("/api/v1/shares/")) {
        return;
      }
      const session = getSession(request);
      if (!session) {
        return reply.status(401).send({
          code: 4010,
          message: "unauthorized"
        });
      }
      request.authSession = session;
      if (!isAllowedForRole(session.user.role, request.method, pathname)) {
        return reply.status(403).send({ code: 4030, message: "当前账号没有权限执行此操作" });
      }
    }
  });

  app.addHook("onSend", async (request, reply, payload) => {
    const pathname = getPathname(request.url);
    const contentTypeHeader = reply.getHeader("Content-Type");
    const contentType = Array.isArray(contentTypeHeader)
      ? String(contentTypeHeader[0] ?? "")
      : String(contentTypeHeader ?? "");

    if (!pathname.startsWith("/api/") && !pathname.startsWith("/ws") && contentType.toLowerCase().startsWith("text/html")) {
      reply.header("Cache-Control", "no-store");
    }

    return payload;
  });

  // API 的 JSON / 纯文本响应压缩（br 优先，其次 gzip；≥1KB 才压）。图片、原图、Range（206）不在类型白名单里或由插件跳过；
  // 前端静态资源已由 @fastify/static 发送预压缩的 .br/.gz（带 Content-Encoding，插件不会重复压缩）。不解压请求体。
  app.register(fastifyCompress, {
    globalCompression: true,
    globalDecompression: false,
    encodings: ["br", "gzip"],
    threshold: API_COMPRESS_THRESHOLD_BYTES,
    customTypes: API_COMPRESSIBLE_TYPES,
    brotliOptions: { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
    zlibOptions: { level: 6 }
  });

  app.register(healthRoutes);
  app.register(authRoutes);
  app.register(albumRoutes);
  app.register(albumProgressRoutes);
  app.register(assetRoutes);
  app.register(scanRoutes);
  app.register(smartAlbumRoutes);
  app.register(libraryRootRoutes);
  app.register(systemConfigRoutes);
  app.register(networkRoutes);
  app.register(clientErrorRoutes);
  app.register(userBackgroundRoutes);
  app.register(fastifyStatic, {
    root: PUBLIC_DIR,
    prefix: "/",
    index: ["index.html"],
    wildcard: false,
    preCompressed: true,
    setHeaders: (res, filePath) => {
      const baseName = path.basename(filePath).replace(/\.(br|gz)$/, "");
      if (baseName === "index.html") {
        res.header("Cache-Control", "no-store");
      } else if (filePath.split(path.sep).includes("assets")) {
        // Vite 产物文件名带内容哈希，可永久缓存。
        res.header("Cache-Control", "public, max-age=31536000, immutable");
      }
      const currentTypeHeader = res.getHeader("Content-Type");
      const currentType = Array.isArray(currentTypeHeader)
        ? String(currentTypeHeader[0] ?? "")
        : String(currentTypeHeader ?? "");
      if (!currentType) {
        return;
      }

      const nextType = appendUtf8Charset(currentType);
      if (nextType !== currentType) {
        res.header("Content-Type", nextType);
      }
    }
  });

  // 客户端主动断开（快速翻页/关页面/切换视图）会让提取链路抛 AbortError。
  // 这类中止属正常用户行为：回 499 并降为 info 日志，不能算服务端 500。
  // 其余错误保持 Fastify 默认语义（取 error.statusCode，error 级日志，返回 { statusCode, code?, error, message }）。
  app.setErrorHandler((error, request, reply) => {
    if (isClientAbortError(error)) {
      request.log.info({ err: error, url: request.url }, "客户端断开，请求已取消");
      if (isReplyChannelClosed(reply)) {
        return;
      }
      reply.status(CLIENT_CLOSED_STATUS).send({
        statusCode: CLIENT_CLOSED_STATUS,
        error: "Client Closed Request",
        message: "客户端已断开"
      });
      return;
    }

    const rawStatus = (error as { statusCode?: unknown }).statusCode;
    const statusCode = typeof rawStatus === "number" && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
    const code = (error as { code?: unknown }).code;

    request.log.error({ err: error }, (error as Error).message);
    reply.status(statusCode).send({
      statusCode,
      ...(code === undefined ? {} : { code }),
      error: STATUS_CODES[String(statusCode)] ?? "Error",
      message: (error as Error).message
    });
  });

  app.setNotFoundHandler(async (request, reply) => {
    const pathname = getPathname(request.url);

    if (pathname.startsWith("/api/") || pathname.startsWith("/ws")) {
      return reply.status(404).send({ error: "Not Found" });
    }

    reply.header("Cache-Control", "no-store");
    return reply.type("text/html; charset=utf-8").sendFile("index.html");
  });

  return app;
};
