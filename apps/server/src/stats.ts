import type { BaseStats, NatureData } from "@kant/gamedata";
import type { StatValues } from "@kant/shared";

const KEYS = ["hp", "atk", "def", "spa", "spd", "spe"] as const;

/** 9세대 공식으로 실제 능력치를 계산한다. 종족값 HP가 1인 종(껍질몬류)은 HP가 항상 1이다. */
export function calcStats(
  base: BaseStats,
  ivs: StatValues,
  evs: StatValues,
  level: number,
  nature: Pick<NatureData, "increasedStat" | "decreasedStat"> | undefined,
): StatValues {
  const out = {} as StatValues;
  for (const k of KEYS) {
    const core = Math.floor(((2 * base[k] + ivs[k] + Math.floor(evs[k] / 4)) * level) / 100);
    if (k === "hp") {
      out.hp = base.hp === 1 ? 1 : core + level + 10;
      continue;
    }
    const mult = nature?.increasedStat === k ? 11 : nature?.decreasedStat === k ? 9 : 10;
    out[k] = Math.floor(((core + 5) * mult) / 10);
  }
  return out;
}
