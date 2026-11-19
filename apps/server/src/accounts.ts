import { createHash, randomBytes, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AccountInfo, AccountRole } from "@kant/shared";
import { hashPassword, verifyPassword } from "./password.js";
import { validateLoginId, validatePassword } from "./validation.js";

interface AccountRow {
  id: string;
  login_id: string;
  password_hash: string;
  role: AccountRole;
}

const toInfo = (r: AccountRow): AccountInfo => ({ id: r.id, loginId: r.login_id, role: r.role });

export type CreateAccountResult =
  | { ok: true; account: AccountInfo }
  | { ok: false; error: "invalid_login_id" | "invalid_password" | "login_id_taken" };

/** CLI·HTTP 와 분리된 계정 생성. 입력 규칙 검사와 중복 확인을 포함한다. */
export async function createAccount(
  db: Database.Database,
  loginId: string,
  password: string,
  role: AccountRole,
  nowMs: number = Date.now(),
): Promise<CreateAccountResult> {
  const bad = validateLoginId(loginId) ?? validatePassword(password);
  if (bad) return { ok: false, error: bad };
  const hash = await hashPassword(password);
  const id = randomUUID();
  try {
    db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES (?, ?, ?, ?, ?)`).run(
      id,
      loginId,
      hash,
      role,
      nowMs,
    );
  } catch (e) {
    if ((e as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE") return { ok: false, error: "login_id_taken" };
    throw e;
  }
  return { ok: true, account: { id, loginId, role } };
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// 없는 아이디에도 같은 비용의 검증을 수행해 응답 시간 차이를 줄인다.
const dummyHash = hashPassword("dummy-password");

/** 성공하면 새 토큰을 발급한다. 같은 트랜잭션에서 그 계정의 기존 세션을 지운다. */
export async function login(
  db: Database.Database,
  loginId: string,
  password: string,
  nowMs: number = Date.now(),
): Promise<{ token: string; account: AccountInfo } | null> {
  const row = typeof loginId === "string"
    ? (db.prepare(`SELECT * FROM accounts WHERE login_id = ?`).get(loginId) as AccountRow | undefined)
    : undefined;
  const ok = await verifyPassword(typeof password === "string" ? password : "", row?.password_hash ?? (await dummyHash));
  if (!row || !ok) return null;
  const token = randomBytes(32).toString("base64url");
  db.transaction(() => {
    db.prepare(`DELETE FROM sessions WHERE account_id = ?`).run(row.id);
    db.prepare(`INSERT INTO sessions (token_hash, account_id, created_at_ms, last_seen_ms) VALUES (?, ?, ?, ?)`).run(
      sha256(token),
      row.id,
      nowMs,
      nowMs,
    );
  })();
  return { token, account: toInfo(row) };
}

export function readBearer(req: FastifyRequest): string | null {
  const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "");
  return m ? m[1]! : null;
}

/** 세션을 지우고, 지워진 세션의 계정 id 를 돌려준다(없으면 null). */
export function logout(db: Database.Database, token: string | null): string | null {
  if (!token) return null;
  const row = db.prepare(`SELECT account_id FROM sessions WHERE token_hash = ?`).get(sha256(token)) as
    | { account_id: string }
    | undefined;
  if (!row) return null;
  db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(sha256(token));
  return row.account_id;
}

/** 토큰 문자열로 계정을 찾는다. 무효면 null. (WebSocket 인증용) */
export function authenticateToken(db: Database.Database, token: string): AccountInfo | null {
  const row = db
    .prepare(
      `SELECT a.id, a.login_id, a.password_hash, a.role FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ?`,
    )
    .get(sha256(token)) as AccountRow | undefined;
  return row ? toInfo(row) : null;
}

/** 요청의 Bearer 토큰으로 계정을 찾는다. 무효면 null. (DB 쓰기 없음) */
export function authenticate(db: Database.Database, req: FastifyRequest): AccountInfo | null {
  const token = readBearer(req);
  return token ? authenticateToken(db, token) : null;
}

/**
 * 역할을 요구한다. 통과하면 계정을 돌려주고, 아니면 401(세션 무효)/403(권한 없음) 응답을 보내고 null.
 * 사용: `const acct = requireRole(db, req, reply, "admin"); if (!acct) return reply;`
 */
export function requireRole(
  db: Database.Database,
  req: FastifyRequest,
  reply: FastifyReply,
  role: AccountRole,
): AccountInfo | null {
  const account = authenticate(db, req);
  if (!account) {
    reply.code(401).send({ error: "session_invalid" });
    return null;
  }
  if (account.role !== role) {
    reply.code(403).send({ error: "forbidden" });
    return null;
  }
  return account;
}
