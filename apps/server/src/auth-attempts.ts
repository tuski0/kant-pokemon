import { createHash } from "node:crypto";
import type Database from "better-sqlite3";

export const AUTH_ATTEMPT_LIMIT = 5;
export const AUTH_ATTEMPT_WINDOW_MS = 24 * 60 * 60 * 1000;

export type AttemptKind = "signup" | "reset";

// IP·아이디 원문은 저장하지 않고 해시만 둔다.
const hashKey = (kind: AttemptKind, key: string) => createHash("sha256").update(`${kind}:${key}`).digest("hex");

/** 한도에 걸렸으면 남은 대기 초(올림), 아니면 null. */
export function checkAttemptLimit(db: Database.Database, kind: AttemptKind, key: string, nowMs: number): number | null {
  const rows = db
    .prepare(`SELECT at_ms FROM auth_attempts WHERE kind = ? AND key_hash = ? AND at_ms > ? ORDER BY at_ms ASC`)
    .all(kind, hashKey(kind, key), nowMs - AUTH_ATTEMPT_WINDOW_MS) as { at_ms: number }[];
  if (rows.length < AUTH_ATTEMPT_LIMIT) return null;
  // 가장 오래된 실패가 창을 벗어나면 한 자리가 빈다.
  const oldest = rows[rows.length - AUTH_ATTEMPT_LIMIT]!.at_ms;
  return Math.max(1, Math.ceil((oldest + AUTH_ATTEMPT_WINDOW_MS - nowMs) / 1000));
}

/** 실패를 기록하고 같은 키의 24시간 지난 행을 지운다. */
export function recordAttemptFailure(db: Database.Database, kind: AttemptKind, key: string, nowMs: number): void {
  const h = hashKey(kind, key);
  db.prepare(`DELETE FROM auth_attempts WHERE kind = ? AND key_hash = ? AND at_ms <= ?`).run(kind, h, nowMs - AUTH_ATTEMPT_WINDOW_MS);
  db.prepare(`INSERT INTO auth_attempts (kind, key_hash, at_ms) VALUES (?, ?, ?)`).run(kind, h, nowMs);
}
