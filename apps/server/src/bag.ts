import type Database from "better-sqlite3";
import type { LoadedGameData } from "@kant/gamedata";
import { applyItem } from "@kant/shared";
import { bagCounts } from "./shop.js";
import { toCreature } from "./starter.js";

export class BagError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

export interface UseResult {
  creatureId: string;
  hp: number;
  maxHp: number;
  status: string | null;
  healed: number;
  cured: boolean;
  revived: boolean;
  left: number;
}

/** 전투 밖에서 가방의 회복 물건을 포켓몬에게 쓴다. 쓸 수 없는 경우엔 물건을 소모하지 않는다. */
export function useItemOn(db: Database.Database, data: LoadedGameData, accountId: string, item: unknown, creatureId: unknown): UseResult {
  if (typeof item !== "string" || typeof creatureId !== "string") throw new BagError(400, "invalid_request");
  return db.transaction(() => {
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new BagError(409, "battle_active");
    const row = db.prepare(`SELECT * FROM creatures WHERE id = ? AND account_id = ?`).get(creatureId, accountId) as Record<string, unknown> | undefined;
    if (!row) throw new BagError(404, "creature_not_found");
    const c = toCreature(data, row as never);
    const r = applyItem(item, { hp: c.hp, maxHp: c.stats.hp, status: c.status });
    if (!r.ok) throw new BagError(400, r.reason);
    const have = bagCounts(db, accountId)[item] ?? 0;
    if (have < 1) throw new BagError(400, "no_item");
    db.prepare(`UPDATE player_bag SET qty = qty - 1 WHERE account_id = ? AND item = ?`).run(accountId, item);
    db.prepare(`UPDATE creatures SET cur_hp = ?, status = ? WHERE id = ?`).run(r.hp, r.status, creatureId);
    return { creatureId, hp: r.hp, maxHp: c.stats.hp, status: r.status, healed: r.healed, cured: r.cured, revived: r.revived, left: have - 1 };
  })();
}
