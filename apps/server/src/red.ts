import type Database from "better-sqlite3";
import { RED_TRAINER_ID } from "@kant/shared";

/**
 * 이스터에그 ② 은빛산 정상의 레드(2026-12-14). 포켓몬리그를 우승한 계정(league_clears 한 줄 이상)에게만 나타나고, 보상 없이 기록만 남긴다.
 * 기록: red_defeats(계정당 한 줄: 처음 이긴 시각·마지막 시각·이긴 횟수). 몇 번이든 다시 도전할 수 있다.
 */
export { RED_TRAINER_ID };

export const redUnlocked = (db: Database.Database, accountId: string): boolean => db.prepare(`SELECT 1 FROM league_clears WHERE account_id = ? LIMIT 1`).get(accountId) !== undefined;

export const redBeaten = (db: Database.Database, accountId: string): boolean => {
  try {
    return db.prepare(`SELECT 1 FROM red_defeats WHERE account_id = ?`).get(accountId) !== undefined;
  } catch {
    return false; // 마이그레이션 전인 DB(일부 시험)
  }
};

/** 승리를 기록한다(보상 없음). 한 번의 전투 정산에서 한 번만 부른다. */
export function redWin(db: Database.Database, accountId: string, now: number): void {
  db.prepare(
    `INSERT INTO red_defeats (account_id, first_at_ms, last_at_ms, wins) VALUES (?, ?, ?, 1)
     ON CONFLICT(account_id) DO UPDATE SET last_at_ms = excluded.last_at_ms, wins = wins + 1`,
  ).run(accountId, now, now);
}
