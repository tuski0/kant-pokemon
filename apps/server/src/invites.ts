import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type {
  AccountInfo,
  AdminAccountItem,
  InviteCreateResponse,
  InviteListItem,
  LoginResponse,
} from "@kant/shared";
import { hashPassword } from "./password.js";
import { validateLoginId, validatePassword } from "./validation.js";

// 혼동 문자(0 O 1 I L)를 뺀 대문자·숫자.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 8;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function generateCode(): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

export const formatCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** 대소문자·하이픈·공백을 무시하고 정규화한다. 형식이 맞지 않으면 null. */
export function normalizeCode(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const c = v.replace(/[-\s]/g, "").toUpperCase();
  return c.length === CODE_LENGTH && [...c].every((ch) => ALPHABET.includes(ch)) ? c : null;
}

export function createInvite(db: Database.Database, adminId: string, nowMs: number = Date.now()): InviteCreateResponse {
  for (;;) {
    const code = generateCode();
    try {
      db.prepare(`INSERT INTO invite_codes (code, created_by, created_at_ms) VALUES (?, ?, ?)`).run(code, adminId, nowMs);
      return { code: formatCode(code), createdAt: nowMs };
    } catch (e) {
      if ((e as { code?: string }).code === "SQLITE_CONSTRAINT_PRIMARYKEY") continue; // 드문 충돌: 다시 뽑는다.
      throw e;
    }
  }
}

export function listInvites(db: Database.Database): InviteListItem[] {
  const rows = db
    .prepare(
      `SELECT i.code, i.created_at_ms, i.used_at_ms, a.login_id AS used_by_login
       FROM invite_codes i LEFT JOIN accounts a ON a.id = i.used_by
       ORDER BY i.created_at_ms DESC, i.rowid DESC`,
    )
    .all() as { code: string; created_at_ms: number; used_at_ms: number | null; used_by_login: string | null }[];
  return rows.map((r) => ({
    code: formatCode(r.code),
    createdAt: r.created_at_ms,
    usedAt: r.used_at_ms,
    usedByLoginId: r.used_by_login,
  }));
}

export function listAccounts(db: Database.Database): AdminAccountItem[] {
  const rows = db
    .prepare(`SELECT id, login_id, role, created_at_ms FROM accounts ORDER BY created_at_ms ASC, rowid ASC`)
    .all() as { id: string; login_id: string; role: AdminAccountItem["role"]; created_at_ms: number }[];
  return rows.map((r) => ({ id: r.id, loginId: r.login_id, role: r.role, createdAt: r.created_at_ms }));
}

/** 계정당 1개. 새로 발급하면 기존 행을 교체해 이전 코드는 무효가 된다. 없는 계정이면 null. */
export function issueResetCode(db: Database.Database, accountId: string, nowMs: number = Date.now()): string | null {
  const exists = db.prepare(`SELECT 1 FROM accounts WHERE id = ?`).get(accountId);
  if (!exists) return null;
  const code = generateCode();
  db.prepare(
    `INSERT INTO password_reset_codes (account_id, code_hash, created_at_ms, used_at_ms) VALUES (?, ?, ?, NULL)
     ON CONFLICT(account_id) DO UPDATE SET code_hash = excluded.code_hash, created_at_ms = excluded.created_at_ms, used_at_ms = NULL`,
  ).run(accountId, sha256(code), nowMs);
  return formatCode(code);
}

class Abort extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

export type SignupResult =
  | { ok: true; response: LoginResponse }
  | { ok: false; error: "invalid_login_id" | "invalid_password" | "invite_invalid" | "login_id_taken" };

export async function signup(
  db: Database.Database,
  inviteCode: unknown,
  loginId: unknown,
  password: unknown,
  nowMs: number = Date.now(),
): Promise<SignupResult> {
  const bad = validateLoginId(loginId) ?? validatePassword(password);
  if (bad) return { ok: false, error: bad };
  const code = normalizeCode(inviteCode);
  if (!code) return { ok: false, error: "invite_invalid" };
  const hash = await hashPassword(password as string); // 트랜잭션 밖에서 계산
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  try {
    db.transaction(() => {
      // used_by 가 아직 없는 계정 id 를 가리키므로, 외래 키 검사를 커밋 시점으로 미룬다.
      db.pragma("defer_foreign_keys = ON");
      const used = db
        .prepare(`UPDATE invite_codes SET used_by = ?, used_at_ms = ? WHERE code = ? AND used_by IS NULL AND used_at_ms IS NULL`)
        .run(id, nowMs, code);
      if (used.changes !== 1) throw new Abort("invite_invalid");
      try {
        db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES (?, ?, ?, 'player', ?)`).run(
          id,
          loginId as string,
          hash,
          nowMs,
        );
      } catch (e) {
        if ((e as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE") throw new Abort("login_id_taken");
        throw e;
      }
      db.prepare(`INSERT INTO sessions (token_hash, account_id, created_at_ms, last_seen_ms) VALUES (?, ?, ?, ?)`).run(
        sha256(token),
        id,
        nowMs,
        nowMs,
      );
    })();
  } catch (e) {
    if (e instanceof Abort) return { ok: false, error: e.reason as "invite_invalid" | "login_id_taken" };
    throw e;
  }
  const account: AccountInfo = { id, loginId: loginId as string, role: "player" };
  return { ok: true, response: { token, account } };
}

export type ResetResult = { ok: true; accountId: string } | { ok: false; error: "reset_invalid" | "invalid_password" };

export async function resetPassword(
  db: Database.Database,
  loginId: unknown,
  resetCode: unknown,
  newPassword: unknown,
  nowMs: number = Date.now(),
): Promise<ResetResult> {
  const badPw = validatePassword(newPassword);
  if (badPw) return { ok: false, error: badPw };
  const hash = await hashPassword(newPassword as string); // 트랜잭션 밖에서 계산
  const code = normalizeCode(resetCode);
  if (typeof loginId !== "string" || !code) return { ok: false, error: "reset_invalid" };
  let accountId = "";
  try {
    db.transaction(() => {
      const acct = db.prepare(`SELECT id FROM accounts WHERE login_id = ?`).get(loginId) as { id: string } | undefined;
      if (!acct) throw new Abort("reset_invalid");
      const used = db
        .prepare(
          `UPDATE password_reset_codes SET used_at_ms = ? WHERE account_id = ? AND code_hash = ? AND used_at_ms IS NULL`,
        )
        .run(nowMs, acct.id, sha256(code));
      if (used.changes !== 1) throw new Abort("reset_invalid");
      db.prepare(`UPDATE accounts SET password_hash = ? WHERE id = ?`).run(hash, acct.id);
      db.prepare(`DELETE FROM sessions WHERE account_id = ?`).run(acct.id);
      accountId = acct.id;
    })();
  } catch (e) {
    if (e instanceof Abort) return { ok: false, error: "reset_invalid" };
    throw e;
  }
  return { ok: true, accountId };
}
