import type { FastifyPluginAsync } from "fastify";
import { ok } from "../lib/api.js";
import { getSession } from "../lib/auth.js";
import { getHealth } from "../services/health-service.js";

/**
 * 健康检查免鉴权（容器 HEALTHCHECK、反代探活用），但未登录只返回 status / db；
 * 版本、构建修订、uptime、扫描状态只给已登录用户，不向外网暴露。
 */
export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/v1/health", async (request, reply) => {
    const health = getHealth();
    reply.header("Cache-Control", "no-store");
    const body = getSession(request) ? health : { status: health.status, db: health.db };
    return reply.status(health.status === "ok" ? 200 : 503).send(ok(body));
  });
};
