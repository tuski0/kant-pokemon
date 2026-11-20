import type Database from "better-sqlite3";
import type { LoadedGameData } from "@kant/gamedata";
import { MAX_LEVEL, TIME_EXP_BOX_PER_MIN, TIME_EXP_PARTY_PER_MIN } from "@kant/shared";
import { expForLevel } from "./experience.js";
import { toCreature } from "./starter.js";

interface Row {
  id: string;
  species_id: number;
  level: number;
  exp: number;
  party_slot: number | null;
  cur_hp: number | null;
  [k: string]: unknown;
}

/**
 * 게임을 켜 둔 시간(ms)만큼 경험치를 준다. 파티는 분당 300, 박스는 분당 50. 노력값은 주지 않는다.
 * 레벨이 오르면 체력도 늘어난 최대 체력만큼 오른다(쓰러진 포켓몬은 그대로). 레벨이 오른 개체를 돌려준다.
 */
export function grantTimeExp(db: Database.Database, data: LoadedGameData, accountId: string, activeMs: number): { id: string; speciesId: number; nameKo: string; level: number }[] {
  if (!(activeMs > 0)) return [];
  const rows = db
    .prepare(`SELECT * FROM creatures WHERE account_id = ? AND (party_slot IS NOT NULL OR box_no IS NOT NULL)`)
    .all(accountId) as Row[];
  const up = db.prepare(`UPDATE creatures SET exp = ?, level = ?, cur_hp = ? WHERE id = ?`);
  const leveled: { id: string; speciesId: number; nameKo: string; level: number }[] = [];
  db.transaction(() => {
    for (const r of rows) {
      const sp = data.speciesById.get(r.species_id);
      if (!sp || r.level >= MAX_LEVEL) continue;
      const gain = Math.floor((activeMs / 60_000) * (r.party_slot !== null ? TIME_EXP_PARTY_PER_MIN : TIME_EXP_BOX_PER_MIN));
      if (gain <= 0) continue;
      const exp = Math.min(expForLevel(data, sp, MAX_LEVEL), r.exp + gain);
      let level = r.level;
      while (level < MAX_LEVEL && exp >= expForLevel(data, sp, level + 1)) level++;
      let hp = r.cur_hp;
      if (level > r.level) {
        leveled.push({ id: r.id, speciesId: r.species_id, nameKo: sp.nameKo, level });
        if (hp !== null && hp > 0) {
          const diff = toCreature(data, { ...r, level, exp } as never).stats.hp - toCreature(data, r as never).stats.hp;
          hp = hp + Math.max(0, diff);
        }
      }
      up.run(exp, level, hp, r.id);
    }
  })();
  return leveled;
}
