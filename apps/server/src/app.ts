import websocket from "@fastify/websocket";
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
  HEALTH_PATH,
  INPUT_BALANCE_PATH,
  INPUT_SYNC_PATH,
  WS_AUTH_TIMEOUT_MS,
  WS_CLOSE_SESSION_INVALID,
  WS_PATH,
  WS_PING_INTERVAL_MS,
  type WsClientMessage,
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
import { authenticate, authenticateToken, login, logout, readBearer, requireRole } from "./accounts.js";
import { createInvite, issueResetCode, listAccounts, listInvites, resetPassword, signup } from "./invites.js";
import { applyInputBatch, getBalance } from "./inputs.js";
import { WsRegistry } from "./ws-registry.js";

export interface BuildAppOptions {
  /** WebSocket 연결 후 auth 메시지를 기다리는 시간(테스트에서 줄인다). */
  wsAuthTimeoutMs?: number;
  /** 서버가 ping 프레임을 보내는 간격(테스트에서 줄인다). */
  wsPingIntervalMs?: number;
}

export interface BuiltApp extends FastifyInstance {
  wsRegistry: WsRegistry;
}

export function buildApp(db: Database.Database, opts: BuildAppOptions = {}): BuiltApp {
  const authTimeoutMs = opts.wsAuthTimeoutMs ?? WS_AUTH_TIMEOUT_MS;
  const pingIntervalMs = opts.wsPingIntervalMs ?? WS_PING_INTERVAL_MS;
  const wsRegistry = new WsRegistry();
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" }) as unknown as BuiltApp;
  app.wsRegistry = wsRegistry;
  app.register(websocket);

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

  // ---- 입력 횟수 동기화 (Bearer 토큰의 계정 기준) ----
  app.get(INPUT_BALANCE_PATH, async (req, reply): Promise<InputBalanceResponse | { error: string }> => {
    const account = authenticate(db, req);
    if (!account) {
      reply.code(401);
      return { error: "session_invalid" };
    }
    return { balance: getBalance(db, account.id) };
  });

  app.post(INPUT_SYNC_PATH, async (req, reply): Promise<InputSyncResponse | { error: string }> => {
    const account = authenticate(db, req);
    if (!account) {
      reply.code(401);
      return { error: "session_invalid" };
    }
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
    return applyInputBatch(db, account.id, batchId, delta);
  });

  // ---- WebSocket: 첫 메시지로 토큰 인증, 계정당 하나만 유지 ----
  app.register(async (scope) => {
    scope.get(WS_PATH, { websocket: true }, (ws) => {
      let accountId: string | null = null;
      let alive = true;
      const authTimer = setTimeout(() => {
        if (!accountId) wsRegistry.closeSocket(ws, { type: "session_invalid" }, WS_CLOSE_SESSION_INVALID);
      }, authTimeoutMs);
      const pingTimer = setInterval(() => {
        if (!alive) {
          ws.terminate();
          return;
        }
        alive = false;
        try {
          ws.ping();
        } catch {
          /* 닫히는 중 */
        }
      }, pingIntervalMs);
      ws.on("pong", () => {
        alive = true;
      });
      ws.on("close", () => {
        clearTimeout(authTimer);
        clearInterval(pingTimer);
        if (accountId) wsRegistry.unregister(accountId, ws);
      });
      ws.on("error", () => ws.terminate());
      ws.on("message", (raw: Buffer) => {
        alive = true;
        let msg: Partial<WsClientMessage> | null = null;
        try {
          msg = JSON.parse(raw.toString()) as Partial<WsClientMessage>;
        } catch {
          msg = null;
        }
        if (!accountId) {
          // 인증 전에는 auth 메시지만 받는다.
          const account =
            msg?.type === "auth" && typeof msg.token === "string" ? authenticateToken(db, msg.token) : null;
          if (!account) {
            wsRegistry.closeSocket(ws, { type: "session_invalid" }, WS_CLOSE_SESSION_INVALID);
            return;
          }
          clearTimeout(authTimer);
          accountId = account.id;
          wsRegistry.register(account.id, ws);
          wsRegistry.sendTo(ws, { type: "ready", account });
          return;
        }
        if (msg?.type === "ping") wsRegistry.sendTo(ws, { type: "pong" });
      });
    });
  });

  // ---- 계정·세션 ----
  app.post(AUTH_LOGIN_PATH, async (req, reply): Promise<LoginResponse | { error: string }> => {
    const body = (req.body ?? {}) as Partial<LoginRequest>;
    const result = await login(db, body.loginId as string, body.password as string);
    if (!result) {
      reply.code(401);
      return { error: "invalid_credentials" };
    }
    wsRegistry.notifySessionReplaced(result.account.id);
    return result;
  });

  app.post(AUTH_LOGOUT_PATH, async (req, reply) => {
    const accountId = logout(db, readBearer(req));
    if (accountId) wsRegistry.notifySessionInvalid(accountId);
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
    wsRegistry.notifySessionInvalid(r.accountId);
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
