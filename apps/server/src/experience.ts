import type { LoadedGameData, SpeciesData } from "@kant/gamedata";
import { MAX_LEVEL } from "@kant/shared";

/** 그 종의 성장 그룹에서 `level` 레벨이 시작되는 누적 경험치(원작 표). 음수는 0으로 맞춘다. */
export function expForLevel(data: LoadedGameData, sp: Pick<SpeciesData, "growth">, level: number): number {
  const lv = Math.min(Math.max(Math.trunc(level), 1), 100);
  return Math.max(0, data.experience[sp.growth][lv - 1]!);
}

/** 다음 레벨 시작 누적 경험치. 최대 레벨이면 null. */
export function expToNext(data: LoadedGameData, sp: Pick<SpeciesData, "growth">, level: number): number | null {
  return level >= MAX_LEVEL ? null : expForLevel(data, sp, level + 1);
}
