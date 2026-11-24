import type Database from "better-sqlite3";
import { CD_REWARD_PERCENT, cdItemId, type BoxCd } from "@kant/shared";
import type { LoadedMoveData } from "@kant/gamedata";
import type { RandomInt } from "./starter.js";

/** 가방에 CD 를 `qty` 개 더한다. */
export function addCd(db: Database.Database, accountId: string, moveId: number, qty = 1): void {
  db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(account_id, item) DO UPDATE SET qty = qty + excluded.qty`).run(accountId, cdItemId(moveId), qty);
}

/**
 * 상자 개봉의 CD 추첨(기본 보상과 독립): CD_REWARD_PERCENT% 로 당첨되면 지금 갖고 있지 않은 CD 중 균등하게 하나,
 * 전부 가졌으면 전체에서 하나를 골라 가방에 넣는다. 열린 트랜잭션 안에서 부른다. 당첨 아니면 null.
 */
export function rollBoxCd(db: Database.Database, moves: Pick<LoadedMoveData, "cdMoveIds" | "moveById">, accountId: string, rng: RandomInt): BoxCd | null {
  const all = moves.cdMoveIds.filter((id) => moves.moveById.has(id));
  if (all.length === 0) return null;
  if (rng(100) >= CD_REWARD_PERCENT) return null;
  const owned = new Set(
    (db.prepare(`SELECT item FROM player_bag WHERE account_id = ? AND item LIKE 'tm-%' AND qty > 0`).all(accountId) as { item: string }[]).map((r) => r.item),
  );
  const fresh = all.filter((id) => !owned.has(cdItemId(id)));
  const pool = fresh.length > 0 ? fresh : all;
  const moveId = pool[rng(pool.length)]!;
  addCd(db, accountId, moveId);
  const m = moves.moveById.get(moveId)!;
  return { moveId, nameKo: m.nameKo, typeId: m.typeId };
}
