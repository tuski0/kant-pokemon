import { readFileSync } from "node:fs";
import { MAX_GENERATION, SPECIES_COUNT, STARTERS, TOWN_IDENTIFIERS, validateStarters } from "./build.js";
import type { AbilityData, GameData, NatureData, SpeciesData, TypeData } from "./types.js";

export interface LoadedGameData extends GameData {
  speciesById: Map<number, SpeciesData>;
  typeById: Map<number, TypeData>;
  abilityById: Map<number, AbilityData>;
  natureById: Map<number, NatureData>;
}

export function loadGameData(path: string): LoadedGameData {
  const data = JSON.parse(readFileSync(path, "utf8")) as GameData;
  if (data.species.length !== SPECIES_COUNT)
    throw new Error(`종 수가 ${SPECIES_COUNT}이 아니다: ${data.species.length}`);
  data.species.forEach((s, i) => {
    if (s.id !== i + 1) throw new Error(`종 id가 연속이 아니다: 위치 ${i} id ${s.id}`);
  });
  if (data.starters.length !== MAX_GENERATION || data.starters.some((t) => t.length !== 3))
    throw new Error("스타팅은 세대별 3마리씩 (수록 세대 수 x 3)개여야 한다");
  const problems = validateStarters(data.species, data.starters);
  if (problems.length > 0) throw new Error(`스타팅 검증 실패: ${problems.join("; ")}`);
  if (JSON.stringify(data.starters) !== JSON.stringify(STARTERS)) throw new Error("스타팅 목록이 기준과 다르다");
  if (
    !Array.isArray(data.towns) ||
    data.towns.length !== TOWN_IDENTIFIERS.length ||
    data.towns.some((x, i) => x.generation !== i + 1 || x.identifier !== TOWN_IDENTIFIERS[i] || !x.nameKo)
  )
    throw new Error("마을 수가 기준과 다르다 (pnpm data:fetch를 다시 실행)");
  if (
    !data.experience ||
    data.species.some((s) => !s.growth || !data.experience[s.growth] || data.experience[s.growth]!.length !== 100)
  )
    throw new Error("성장 그룹·경험치표가 없다 (pnpm data:fetch를 다시 실행)");
  const speciesById = new Map(data.species.map((s) => [s.id, s]));
  for (const [g, ids] of Object.entries(data.townCandidates))
    for (const id of ids) if (!speciesById.has(id)) throw new Error(`마을 후보 ${g}세대의 #${id}가 종 목록에 없다`);
  return {
    ...data,
    speciesById,
    typeById: new Map(data.types.map((x) => [x.id, x])),
    abilityById: new Map(data.abilities.map((x) => [x.id, x])),
    natureById: new Map(data.natures.map((x) => [x.id, x])),
  };
}

import type { MoveData, MoveInfo } from "./moves.js";

export interface LoadedMoveData extends MoveData {
  moveById: Map<number, MoveInfo>;
}

export function loadMoveData(path: string): LoadedMoveData {
  const data = JSON.parse(readFileSync(path, "utf8")) as MoveData;
  if (data.moves.length === 0) throw new Error("기술 데이터가 비어 있다");
  return { ...data, hmLearners: data.hmLearners ?? {}, cdMoveIds: data.cdMoveIds ?? [], cdLearners: data.cdLearners ?? {}, moveById: new Map(data.moves.map((m) => [m.id, m])) };
}
