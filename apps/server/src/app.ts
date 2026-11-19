import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import type Database from "better-sqlite3";
import {
  ADMIN_ACCOUNTS_PATH,
  ADMIN_INVITES_PATH,
  AUTH_LOGIN_PATH,
  AUTH_RESET_PASSWORD_PATH,
  AUTH_SIGNUP_PATH,
  AUTH_LOGOUT_PATH,
  AUTH_ME_PATH,
  DEV_PLAYER_ID,
  HEALTH_PATH,
  INPUT_BALANCE_PATH,
  INPUT_SYNC_PATH,
  type AdminAccountItem,
  type HealthResponse,
  type InviteCreateResponse,
  type InviteListItem,
  type ResetCodeResponse,
  type ResetPasswordRequest,
  type SignupRequest,
  type InputBalanceResponse,
  type LoginRequest,
  type LoginResponse,
  type MeResponse,
  type InputSyncRequest,
  type InputSyncResponse,
} from "@kant/shared";
import { schemaVersion } from "./db/index.js";
import { authenticate, login, logout, readBearer, requireRole } from "./accounts.js";
import { createInvite, issueResetCode, listAccounts, listInvites, resetPassword, signup } from "./invites.js";
import { applyInputBatch, getBalance } from "./inputs.js";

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

  // ---- 입력 횟수 동기화 (임시 개발용: 고정 플레이어. 3단계에서 로그인 세션으로 교체) ----
  app.get(INPUT_BALANCE_PATH, async (): Promise<InputBalanceResponse> => ({
    balance: getBalance(db, DEV_PLAYER_ID),
  }));

  app.post(INPUT_SYNC_PATH, async (req, reply): Promise<InputSyncResponse | { error: string }> => {
    const body = req.body as Partial<InputSyncRequest> | null;
    const { batchId, delta } = body ?? {};
    if (
      typeof batchId !== "string" ||
      batchId.length < 1 ||
      batchId.length > 64 ||
      typeof delta !== "number" ||
      !Number.isInteger(delta) ||
      delta < 0 ||
      delta > 10_000_000
    ) {
      reply.code(400);
      return { error: "invalid_request" };
    }
    return applyInputBatch(db, DEV_PLAYER_ID, batchId, delta);
  });

  // ---- 계정·세션 ----
  app.post(AUTH_LOGIN_PATH, async (req, reply): Promise<LoginResponse | { error: string }> => {
    const body = (req.body ?? {}) as Partial<LoginRequest>;
    const result = await login(db, body.loginId as string, body.password as string);
    if (!result) {
      reply.code(401);
      return { error: "invalid_credentials" };
    }
    return result;
  });

  app.post(AUTH_LOGOUT_PATH, async (req, reply) => {
    logout(db, readBearer(req));
    reply.code(204);
  });

  app.get(AUTH_ME_PATH, async (req, reply): Promise<MeResponse | { error: string }> => {
    const account = authenticate(db, req);
    if (!account) {
      reply.code(401);
      return { error: "session_invalid" };
    }
    return { account };
  });

  app.post(AUTH_SIGNUP_PATH, async (req, reply): Promise<LoginResponse | { error: string }> => {
    const b = (req.body ?? {}) as Partial<SignupRequest>;
    const r = await signup(db, b.inviteCode, b.loginId, b.password);
    if (!r.ok) {
      reply.code(r.error === "login_id_taken" ? 409 : 400);
      return { error: r.error };
    }
    return r.response;
  });

  app.post(AUTH_RESET_PASSWORD_PATH, async (req, reply) => {
    const b = (req.body ?? {}) as Partial<ResetPasswordRequest>;
    const r = await resetPassword(db, b.loginId, b.resetCode, b.newPassword);
    if (!r.ok) {
      reply.code(400);
      return { error: r.error };
    }
    reply.code(204);
  });

  // ---- 운영자 API ----
  app.post(ADMIN_INVITES_PATH, async (req, reply): Promise<InviteCreateResponse | FastifyReply> => {
    const admin = requireRole(db, req, reply, "admin");
    if (!admin) return reply;
    return createInvite(db, admin.id);
  });

  app.get(ADMIN_INVITES_PATH, async (req, reply): Promise<InviteListItem[] | FastifyReply> => {
    if (!requireRole(db, req, reply, "admin")) return reply;
    return listInvites(db);
  });

  app.get(ADMIN_ACCOUNTS_PATH, async (req, reply): Promise<AdminAccountItem[] | FastifyReply> => {
    if (!requireRole(db, req, reply, "admin")) return reply;
    return listAccounts(db);
  });

  app.post(`${ADMIN_ACCOUNTS_PATH}/:id/reset-code`, async (req, reply): Promise<ResetCodeResponse | FastifyReply | { error: string }> => {
    if (!requireRole(db, req, reply, "admin")) return reply;
    const code = issueResetCode(db, (req.params as { id: string }).id);
    if (!code) {
      reply.code(404);
      return { error: "not_found" };
    }
    return { code };
  });

  return app;
}
