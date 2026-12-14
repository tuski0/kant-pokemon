import type Database from "better-sqlite3";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import { MAX_LEVEL, SHOP_ITEMS, applyItem } from "@kant/shared";
import { expForLevel } from "./experience.js";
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
  /** 이상한사탕: 오른 뒤 레벨(다른 물건이면 없다) */
  level?: number;
  /** 이상한사탕: 이번 레벨에 새로 떠올릴 수 있게 된 기술 수(전투 레벨업 뒤와 같다. 0 이면 없다) */
  learnable?: number;
}

/** 전투 밖에서 가방의 회복 물건을 포켓몬에게 쓴다. 쓸 수 없는 경우엔 물건을 소모하지 않는다. */
export function useItemOn(db: Database.Database, data: LoadedGameData, accountId: string, item: unknown, creatureId: unknown, moves: LoadedMoveData | null = null): UseResult {
  if (typeof item !== "string" || typeof creatureId !== "string") throw new BagError(400, "invalid_request");
  return db.transaction(() => {
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new BagError(409, "battle_active");
    const row = db.prepare(`SELECT * FROM creatures WHERE id = ? AND account_id = ?`).get(creatureId, accountId) as Record<string, unknown> | undefined;
    if (!row) throw new BagError(404, "creature_not_found");
    const c = toCreature(data, row as never);
    // 이상한사탕: 레벨 +1. 경험치는 새 레벨의 시작값으로 맞추고, 살아 있으면 늘어난 최대 체력만큼 체력도 오른다. 소모·레벨업이 한 트랜잭션이다.
    if ((SHOP_ITEMS.find((i) => i.id === item) as { levelUp?: boolean } | undefined)?.levelUp) {
      const sp = data.speciesById.get(c.speciesId);
      if (!sp) throw new BagError(404, "creature_not_found");
      if (c.level >= MAX_LEVEL) throw new BagError(400, "max_level");
      const have = bagCounts(db, accountId)[item] ?? 0;
      if (have < 1) throw new BagError(400, "no_item");
      const level = c.level + 1;
      const maxHp = toCreature(data, { ...row, level } as never).stats.hp;
      const hp = c.hp > 0 ? Math.min(maxHp, c.hp + (maxHp - c.stats.hp)) : c.hp;
      db.prepare(`UPDATE player_bag SET qty = qty - 1 WHERE account_id = ? AND item = ?`).run(accountId, item);
      db.prepare(`UPDATE creatures SET level = ?, exp = ?, cur_hp = ? WHERE id = ?`).run(level, Math.max(Number(row.exp) || 0, expForLevel(data, sp, level)), hp, creatureId);
      // 이번에 새로 떠올릴 수 있게 된 기술(배우는 레벨이 방금 오른 레벨인 것) — 전투 레벨업 뒤와 같은 기준
      const learnable = (moves?.learnsets[String(c.speciesId)] ?? []).filter(([lv]) => lv > c.level && lv <= level).length;
      return { creatureId, hp, maxHp, status: c.status, healed: 0, cured: false, revived: false, left: have - 1, level, learnable };
    }
    const r = applyItem(item, { hp: c.hp, maxHp: c.stats.hp, status: c.status });
    if (!r.ok) throw new BagError(400, r.reason);
    const have = bagCounts(db, accountId)[item] ?? 0;
    if (have < 1) throw new BagError(400, "no_item");
    db.prepare(`UPDATE player_bag SET qty = qty - 1 WHERE account_id = ? AND item = ?`).run(accountId, item);
    db.prepare(`UPDATE creatures SET cur_hp = ?, status = ? WHERE id = ?`).run(r.hp, r.status, creatureId);
    return { creatureId, hp: r.hp, maxHp: c.stats.hp, status: r.status, healed: r.healed, cured: r.cured, revived: r.revived, left: have - 1 };
  })();
}
