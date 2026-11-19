import Fastify, { type FastifyInstance } from "fastify";
import type Database from "better-sqlite3";
import { HEALTH_PATH, type HealthResponse } from "@kant/shared";
import { schemaVersion } from "./db/index.js";

export function buildApp(db: Database.Database): FastifyInstance {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });

  // 로컬 개발용 CORS: 운영자 웹(Vite)과 Tauri 웹뷰가 다른 출처에서 호출한다. 배포 단계에서 허용 출처를 좁힌다.
  app.addHook("onSend", async (_req, reply) => {
    reply.header("access-control-allow-origin", "*");
  });

  app.get(HEALTH_PATH, async (_req, reply) => {
    let body: HealthResponse;
    try {
      db.prepare("SELECT 1").get();
      body = { status: "ok", time: new Date().toISOString(), db: { ok: true, schemaVersion: schemaVersion(db) } };
    } catch {
      body = { status: "error", time: new Date().toISOString(), db: { ok: false, schemaVersion: null } };
      reply.code(503);
    }
    return body;
  });

  return app;
}
