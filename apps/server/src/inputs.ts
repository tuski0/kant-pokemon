import type Database from "better-sqlite3";
import { MAX_INPUT_BALANCE, type InputSyncResponse } from "@kant/shared";

/** 사람이 낼 수 있는 입력 속도의 넉넉한 상한. 초과분은 버린다(오토클리커 완화). */
export const MAX_INPUTS_PER_SEC = 20;
/** 경과 시간과 무관하게 한 번에 더 받아 주는 여유분. */
export const SYNC_SLACK = 200;
/** 새 플레이어의 첫 동기화에 인정하는 경과 시간(앱을 켜기 전 로컬 집계분). */
export const NEW_PLAYER_GRACE_MS = 60 * 60 * 1000;

interface PlayerRow {
  input_balance: number;
  last_input_sync_ms: number;
}

export function getBalance(db: Database.Database, playerId: string): number {
  const row = db.prepare(`SELECT input_balance FROM players WHERE id = ?`).get(playerId) as
    | Pick<PlayerRow, "input_balance">
    | undefined;
  return row?.input_balance ?? 0;
}

/**
 * 입력 증가분 묶음을 한 트랜잭션으로 반영한다.
 * - 같은 batchId 는 한 번만 더한다.
 * - 잔액은 60,000 을 넘지 않고, 마지막 동기화 이후 경과 시간에 비례하는 상한을 넘는 양은 버린다.
 */
export function applyInputBatch(
  db: Database.Database,
  playerId: string,
  batchId: string,
  delta: number,
  nowMs: number = Date.now(),
): InputSyncResponse {
  return db.transaction((): InputSyncResponse => {
    db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(
      playerId,
      nowMs - NEW_PLAYER_GRACE_MS,
    );
    const player = db.prepare(`SELECT input_balance, last_input_sync_ms FROM players WHERE id = ?`).get(playerId) as PlayerRow;

    const seen = db
      .prepare(`SELECT delta, accepted FROM input_batches WHERE player_id = ? AND batch_id = ?`)
      .get(playerId, batchId) as { delta: number; accepted: number } | undefined;
    if (seen) {
      return { balance: player.input_balance, accepted: seen.accepted, rejected: seen.delta - seen.accepted, duplicate: true };
    }

    const elapsedSec = Math.max(0, (nowMs - player.last_input_sync_ms) / 1000);
    const rateCap = Math.floor(elapsedSec * MAX_INPUTS_PER_SEC) + SYNC_SLACK;
    const room = MAX_INPUT_BALANCE - player.input_balance;
    const accepted = Math.max(0, Math.min(delta, rateCap, room));
    const balance = player.input_balance + accepted;

    db.prepare(`UPDATE players SET input_balance = ?, last_input_sync_ms = ? WHERE id = ?`).run(balance, nowMs, playerId);
    db.prepare(
      `INSERT INTO input_batches (player_id, batch_id, delta, accepted, created_at_ms) VALUES (?, ?, ?, ?, ?)`,
    ).run(playerId, batchId, delta, accepted, nowMs);
    return { balance, accepted, rejected: delta - accepted, duplicate: false };
  })();
}
