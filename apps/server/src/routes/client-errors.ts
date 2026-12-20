import type { FastifyPluginAsync } from "fastify";

import { getSession } from "../lib/auth.js";
import { AttemptLimiter } from "../lib/rate-limit.js";

/** 前端错误上报：公开（登录页、分享页的错误也要能报），按 IP 和全局双重限流，只写日志不落库。 */
export const CLIENT_ERROR_PATH = "/api/v1/client-errors";

const KINDS = ["error", "unhandledrejection", "boundary", "chunk"] as const;
type ClientErrorKind = (typeof KINDS)[number];

const clip = (value: unknown, max: number): string | undefined => {
  if (typeof value !== "string") return undefined;
  // eslint-disable-next-line no-control-regex -- 去掉控制字符，防止日志注入
  const text = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/\/share\/[A-Za-z0-9_-]{8,}/g, "/share/:token").trim();
  return text ? text.slice(0, max) : undefined;
};

/** 只保留同源路径部分，去掉查询串里可能的分享 token 等。 */
const clipPath = (value: unknown): string | undefined => {
  const text = clip(value, 500);
  if (!text) return undefined;
  try {
    // 分享页路径里是分享 token，不进日志
    return new URL(text, "http://local").pathname.replace(/^\/share\/[^/]+/, "/share/:token").slice(0, 200);
  } catch {
    return undefined;
  }
};

export const sanitizeClientError = (body: unknown) => {
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const message = clip(input.message, 500);
  if (!message) return null;
  const kind: ClientErrorKind = KINDS.includes(input.kind as ClientErrorKind) ? (input.kind as ClientErrorKind) : "error";
  return {
    kind,
    message,
    stack: clip(input.stack, 2000),
    source: clip(input.source, 300),
    page: clipPath(input.page),
    release: clip(input.release, 40)
  };
};

export const clientErrorRoutes: FastifyPluginAsync<{ perIpPerMinute?: number; globalPerMinute?: number }> = async (app, options) => {
  const perIp = new AttemptLimiter(options.perIpPerMinute ?? 10, 60_000, 2_000);
  const global = new AttemptLimiter(options.globalPerMinute ?? 120, 60_000, 1);

  app.post(CLIENT_ERROR_PATH, { bodyLimit: 8 * 1024 }, async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!perIp.allow(request.ip) || !global.allow("all")) {
      return reply.status(429).send({ code: 4290, message: "too many reports" });
    }
    const report = sanitizeClientError(request.body);
    if (!report) return reply.status(400).send({ code: 4000, message: "message required" });
    const session = getSession(request);
    request.log.warn({ clientError: report, userId: session?.user.id, ua: clip(request.headers["user-agent"], 200) }, "client error");
    return reply.status(204).send();
  });
};
