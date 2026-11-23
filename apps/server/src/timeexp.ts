import type Database from "better-sqlite3";
import type { LoadedGameData } from "@kant/gamedata";
import { MAX_LEVEL, timeExpPerMin } from "@kant/shared";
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
 * 게임을 켜 둔 시간(ms)만큼 경험치를 준다. 분당 경험치는 레벨 구간별(`TIME_EXP_TIERS`), 박스는 파티보다 적다. 노력값은 주지 않는다.
 * 레벨이 오르면 체력도 늘어난 최대 체력만큼 오른다(쓰러진 포켓몬은 그대로). 레벨이 오른 파티 포켓몬을 돌려준다(알림용, 박스는 빼고).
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
      // 레벨마다 분당 경험치가 다르므로, 다음 레벨까지 필요한 시간을 그 레벨의 속도로 쓰고 남은 시간을 넘긴다.
      const inParty = r.party_slot !== null;
      let minutes = activeMs / 60_000;
      let exp = r.exp;
      let level = r.level;
      while (level < MAX_LEVEL && minutes > 0) {
        const rate = timeExpPerMin(level, inParty);
        const next = expForLevel(data, sp, level + 1);
        const need = Math.max(0, next - exp);
        if (minutes * rate >= need) {
          exp = next;
          level++;
          minutes -= need / rate;
        } else {
          exp += Math.floor(minutes * rate);
          minutes = 0;
        }
      }
      if (exp === r.exp) continue;
      let hp = r.cur_hp;
      if (level > r.level) {
        // 알림은 파티 포켓몬만(박스는 레벨만 오르고 알리지 않는다, 2026-11-23 결정).
        if (inParty) leveled.push({ id: r.id, speciesId: r.species_id, nameKo: sp.nameKo, level });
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
