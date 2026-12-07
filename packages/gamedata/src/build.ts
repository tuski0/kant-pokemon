import { parseCsv } from "./csv.js";
import type {
  AbilityData,
  GameData,
  GrowthGroup,
  NatureData,
  NatureStatKey,
  ReviewEntry,
  SpeciesData,
  StatKey,
  TownData,
  TypeData,
} from "./types.js";

/** 수록 상한 세대(2026-11-19: DS 세대까지). 올리면 스타팅·마을·후보가 다시 늘어난다. 종 데이터 자체는 전체를 유지한다. 2026-11-26: 연두 지역과 함께 2세대로 열었다. 2026-12-07: 완성 범위로 5세대(#001~649) 전부 연다. */
export const MAX_GENERATION = 5;

/**
 * 전투·육성 데이터(기술·학습 목록·진화·포획률·뒷모습 그림)를 준비해 두는 세대(2026-11-23: 2세대까지).
 * 플레이어에게 열린 세대(MAX_GENERATION: 스타팅·마을·상자·야생)보다 먼저 데이터를 만들어 두었고, 연두 지역과 함께 MAX_GENERATION 을 2 로 올렸다(2026-11-26).
 */
export const DATA_GENERATION = 5;

/** 세대별 [풀, 불, 물] 스타팅 전체(1~9세대). 실제 수록은 STARTERS. */
const ALL_STARTERS: [number, number, number][] = [
  [1, 4, 7],
  [152, 155, 158],
  [252, 255, 258],
  [387, 390, 393],
  [495, 498, 501],
  [650, 653, 656],
  [722, 725, 728],
  [810, 813, 816],
  [906, 909, 912],
];

export const STARTERS: [number, number, number][] = ALL_STARTERS.slice(0, MAX_GENERATION);

export const SPECIES_COUNT = 1025;

export const GROWTH_GROUPS: GrowthGroup[] = [
  "slow",
  "medium-fast",
  "fast",
  "medium-slow",
  "slow-then-very-fast",
  "fast-then-very-slow",
];

/** 세대별 대표(시작) 마을의 PokéAPI locations identifier. 인덱스 0 = 1세대. */
const ALL_TOWN_IDENTIFIERS = [
  "pallet-town",
  "new-bark-town",
  "littleroot-town",
  "twinleaf-town",
  "nuvema-town",
  "vaniville-town",
  "iki-town",
  "postwick",
  "cabo-poco",
] as const;

/** 지도가 있는 지역 수(태초·연두). 5세대를 열어도 지역은 둘뿐이라 마을 수는 MAX_GENERATION 과 별개다(2026-12-07). */
export const TOWN_COUNT = 2;
/** 수록 마을(지역이 있는 세대까지). 상자·알 후보는 마을 세대와 상관없이 1~5세대 전체다. */
export const TOWN_IDENTIFIERS = ALL_TOWN_IDENTIFIERS.slice(0, TOWN_COUNT);

/** PokéAPI에 한국어 이름이 없는 마을의 표시 이름(사용자 지정, 2026-11-19). 데이터에 한국어 이름이 있어도 이 값이 우선한다. */
export const TOWN_NAME_KO_OVERRIDES: Partial<Record<(typeof ALL_TOWN_IDENTIFIERS)[number], string>> = {
  "pallet-town": "태초마을",
  "new-bark-town": "연두마을",
  "twinleaf-town": "떡잎마을",
  "nuvema-town": "마름꽃마을",
  "postwick": "펄롱마을",
  "cabo-poco": "티스푼 타운",
};

export const CSV_FILES = [
  "languages",
  "pokemon_species",
  "pokemon_species_names",
  "pokemon",
  "pokemon_types",
  "types",
  "type_names",
  "pokemon_stats",
  "stats",
  "pokemon_abilities",
  "abilities",
  "ability_names",
  "natures",
  "nature_names",
  "generations",
  "locations",
  "location_names",
  "growth_rates",
  "experience",
] as const;
export type CsvName = (typeof CSV_FILES)[number];
/** 도감 설명문(없어도 빌드는 된다: 설명이 비어 있을 뿐). 용량이 커서 따로 둔다. */
export const OPTIONAL_CSV_FILES = ["pokemon_species_flavor_text"] as const;
export type OptionalCsvName = (typeof OPTIONAL_CSV_FILES)[number];
export type CsvTexts = Record<CsvName, string> & Partial<Record<OptionalCsvName, string>>;

/**
 * 도감 설명문을 고르는 게임 버전 우선순위(PokéAPI version id). 4·5세대 DS 게임(DPPt·HGSS·BW·B2W2)이 먼저다.
 * 단, PokéAPI 에는 DS 게임의 한국어 문장이 없다(한국어는 X·Y(23)부터). 그럴 땐 번호가 가장 낮은(오래된) 한국어 버전의 문장을 쓴다.
 */
export const FLAVOR_VERSION_PRIORITY = [17, 18, 21, 22, 15, 16, 14, 12, 13] as const;

/** 줄바꿈(\n·\f)이 섞인 도감 문장을 한 줄로 정리한다. */
export function cleanFlavor(text: string): string {
  return text.replace(/[\n\f\r]+/g, " ").replace(/\s+/g, " ").trim();
}

/** 종마다 도감 설명 한 개를 고른다(키: species_id). */
export function pickFlavors(rows: Row[], koId: string): Map<number, string> {
  const best = new Map<number, { rank: number; text: string }>();
  for (const r of rows) {
    if (r.language_id !== koId) continue;
    const v = num(r.version_id);
    const pi = (FLAVOR_VERSION_PRIORITY as readonly number[]).indexOf(v);
    const rank = pi >= 0 ? pi : FLAVOR_VERSION_PRIORITY.length + v; // 우선순위 밖은 버전 번호가 낮을수록 앞
    const id = num(r.species_id);
    const cur = best.get(id);
    const text = cleanFlavor(r.flavor_text ?? "");
    if (text && (!cur || rank < cur.rank)) best.set(id, { rank, text });
  }
  return new Map([...best].map(([id, x]) => [id, x.text]));
}

type Row = Record<string, string>;
const num = (s: string | undefined): number => Number(s ?? "");

export interface Candidates {
  townCandidates: Record<string, number[]>;
  eggCandidates: number[];
  review: ReviewEntry[];
}

/** 마을·알 후보와 검토 목록 계산 (종 목록만 있으면 된다). */
export function computeCandidates(
  species: Pick<SpeciesData, "id" | "generation" | "isLegendary" | "isMythical" | "evolvesFromId">[],
  maxGeneration: number = MAX_GENERATION,
): Candidates {
  const byId = new Map(species.map((s) => [s.id, s]));
  const town: Record<string, number[]> = {};
  for (let g = 1; g <= maxGeneration; g++) town[String(g)] = [];
  const eggs: number[] = [];
  const review: ReviewEntry[] = [];
  for (const s of species) {
    if (s.generation > maxGeneration) continue; // 수록 범위 밖은 새 후보에서 제외
    const special = s.isLegendary || s.isMythical;
    const from = s.evolvesFromId === null ? undefined : byId.get(s.evolvesFromId);
    // 첫 단계 판정은 그 종이 처음 나온 세대 시점 기준: 이전 단계가 나중 세대에 추가됐으면 첫 단계로 본다.
    const laterPrevo = from !== undefined && from.generation > s.generation;
    if (laterPrevo) {
      review.push({
        id: s.id,
        generation: s.generation,
        evolvesFromId: s.evolvesFromId!,
        evolvesFromGeneration: from.generation,
      });
    }
    if (s.evolvesFromId === null || laterPrevo) {
      if (special) eggs.push(s.id);
      else town[String(s.generation)]?.push(s.id);
    }
  }
  // review: 세대 시점 기준으로 첫 단계가 된 종(참고용 목록).
  return { townCandidates: town, eggCandidates: eggs, review };
}

/** 스타팅 검증. 문제 설명 목록을 돌려준다(비어 있으면 통과). */
export function validateStarters(
  species: Pick<SpeciesData, "id" | "generation" | "evolvesFromId">[],
  starters: [number, number, number][] = STARTERS,
): string[] {
  const byId = new Map(species.map((s) => [s.id, s]));
  const problems: string[] = [];
  starters.forEach((trio, idx) => {
    const gen = idx + 1;
    for (const id of trio) {
      const s = byId.get(id);
      if (!s) problems.push(`스타팅 #${id}: 종 없음`);
      else {
        if (s.generation !== gen) problems.push(`스타팅 #${id}: 세대 ${s.generation} (기대 ${gen})`);
        if (s.evolvesFromId !== null) problems.push(`스타팅 #${id}: 진화 계열의 첫 단계가 아님`);
      }
    }
  });
  return problems;
}

export function buildGameData(
  csv: CsvTexts,
  source: { repo: string; ref: string; generatedAt: string },
): GameData {
  const t = (n: CsvName): Row[] => parseCsv(csv[n]);
  const ko = t("languages").find((r) => r.identifier === "ko");
  const en = t("languages").find((r) => r.identifier === "en");
  if (!ko || !en) throw new Error("languages.csv에서 ko/en을 찾지 못했다");
  const koId = ko.id!;
  const enId = en.id!;

  const flavors = pickFlavors(parseCsv(csv.pokemon_species_flavor_text ?? ""), koId);
  const speciesNames = new Map<string, { ko?: string; en?: string; genus?: string }>();
  for (const r of t("pokemon_species_names")) {
    const key = r.pokemon_species_id!;
    const e = speciesNames.get(key) ?? {};
    if (r.local_language_id === koId) {
      e.ko = r.name;
      if (r.genus) e.genus = r.genus;
    }
    if (r.local_language_id === enId) e.en = r.name;
    speciesNames.set(key, e);
  }

  const defaultPokemon = new Map<number, number>(); // species_id -> pokemon id
  const bodyByPokemon = new Map<number, { heightDm: number; weightHg: number }>();
  for (const r of t("pokemon")) {
    if (r.is_default !== "1") continue;
    defaultPokemon.set(num(r.species_id), num(r.id));
    bodyByPokemon.set(num(r.id), { heightDm: num(r.height), weightHg: num(r.weight) });
  }

  const typesByPokemon = new Map<number, { slot: number; type: number }[]>();
  for (const r of t("pokemon_types")) {
    const k = num(r.pokemon_id);
    const l = typesByPokemon.get(k) ?? [];
    l.push({ slot: num(r.slot), type: num(r.type_id) });
    typesByPokemon.set(k, l);
  }

  const statIdent = new Map<string, string>();
  for (const r of t("stats")) statIdent.set(r.id!, r.identifier!);
  const statKey: Record<string, StatKey> = {
    hp: "hp",
    attack: "atk",
    defense: "def",
    "special-attack": "spa",
    "special-defense": "spd",
    speed: "spe",
  };
  const statsByPokemon = new Map<number, Partial<Record<StatKey, number>>>();
  for (const r of t("pokemon_stats")) {
    const key = statKey[statIdent.get(r.stat_id!) ?? ""];
    if (!key) continue;
    const k = num(r.pokemon_id);
    const o = statsByPokemon.get(k) ?? {};
    o[key] = num(r.base_stat);
    statsByPokemon.set(k, o);
  }

  const abByPokemon = new Map<number, { slot: number; id: number; hidden: boolean }[]>();
  for (const r of t("pokemon_abilities")) {
    const k = num(r.pokemon_id);
    const l = abByPokemon.get(k) ?? [];
    l.push({ slot: num(r.slot), id: num(r.ability_id), hidden: r.is_hidden === "1" });
    abByPokemon.set(k, l);
  }

  const growthIdent = new Map<string, GrowthGroup>();
  for (const r of t("growth_rates")) {
    const ident = (r.identifier === "medium" ? "medium-fast" : r.identifier) as GrowthGroup; // PokéAPI는 "medium"
    if (!GROWTH_GROUPS.includes(ident)) throw new Error(`알 수 없는 성장 그룹: ${r.identifier}`);
    growthIdent.set(r.id!, ident);
  }
  const experience = {} as Record<GrowthGroup, number[]>;
  for (const gname of GROWTH_GROUPS) experience[gname] = [];
  for (const r of t("experience")) {
    const gname = growthIdent.get(r.growth_rate_id!);
    if (!gname) continue;
    const level = num(r.level);
    if (level >= 1 && level <= 100) experience[gname][level - 1] = num(r.experience);
  }
  for (const gname of GROWTH_GROUPS)
    for (let i = 0; i < 100; i++)
      if (typeof experience[gname][i] !== "number") throw new Error(`경험치표 ${gname} Lv.${i + 1} 없음`);

  const species: SpeciesData[] = [];
  const usedAbilities = new Set<number>();
  const usedTypes = new Set<number>();
  for (const r of t("pokemon_species")) {
    const id = num(r.id);
    if (id < 1 || id > SPECIES_COUNT) continue;
    const pid = defaultPokemon.get(id);
    if (pid === undefined) throw new Error(`종 #${id}: 기본 폼 없음`);
    const names = speciesNames.get(r.id!) ?? {};
    const nameEn = names.en ?? r.identifier!;
    const types = (typesByPokemon.get(pid) ?? []).sort((a, b) => a.slot - b.slot).map((x) => x.type);
    const st = statsByPokemon.get(pid) ?? {};
    for (const k of ["hp", "atk", "def", "spa", "spd", "spe"] as const)
      if (st[k] === undefined) throw new Error(`종 #${id}: 종족값 ${k} 없음`);
    const abs = (abByPokemon.get(pid) ?? []).sort((a, b) => a.slot - b.slot);
    const normal: number[] = [];
    for (const a of abs) if (!a.hidden && !normal.includes(a.id)) normal.push(a.id);
    const hidden = abs.find((a) => a.hidden)?.id ?? null;
    normal.forEach((a) => usedAbilities.add(a));
    if (hidden !== null) usedAbilities.add(hidden);
    types.forEach((x) => usedTypes.add(x));
    const growth = growthIdent.get(r.growth_rate_id ?? "");
    if (!growth) throw new Error(`종 #${id}: 성장 그룹 없음`);
    species.push({
      id,
      growth,
      nameKo: names.ko ?? nameEn,
      nameEn,
      generation: num(r.generation_id),
      isLegendary: r.is_legendary === "1",
      isMythical: r.is_mythical === "1",
      evolvesFromId: r.evolves_from_species_id === "" ? null : num(r.evolves_from_species_id),
      evolutionChainId: num(r.evolution_chain_id),
      types,
      baseStats: st as SpeciesData["baseStats"],
      abilities: { normal, hidden },
      dex: {
        genus: names.genus ?? "",
        heightDm: bodyByPokemon.get(pid)?.heightDm ?? 0,
        weightHg: bodyByPokemon.get(pid)?.weightHg ?? 0,
        flavor: flavors.get(id) ?? "",
      },
    });
  }
  species.sort((a, b) => a.id - b.id);

  const nameMap = (file: CsvName, idField: string): Map<string, string> => {
    const m = new Map<string, string>();
    for (const r of t(file)) if (r.local_language_id === koId) m.set(r[idField]!, r.name!);
    return m;
  };
  const typeKo = nameMap("type_names", "type_id");
  const types: TypeData[] = t("types")
    .filter((r) => num(r.id) < 10000 && usedTypes.has(num(r.id)))
    .map((r) => ({ id: num(r.id), identifier: r.identifier!, nameKo: typeKo.get(r.id!) ?? r.identifier! }))
    .sort((a, b) => a.id - b.id);

  const abKo = nameMap("ability_names", "ability_id");
  const abilities: AbilityData[] = t("abilities")
    .filter((r) => usedAbilities.has(num(r.id)))
    .map((r) => ({ id: num(r.id), identifier: r.identifier!, nameKo: abKo.get(r.id!) ?? r.identifier! }))
    .sort((a, b) => a.id - b.id);

  const natKo = nameMap("nature_names", "nature_id");
  const natStat = (sid: string | undefined): NatureStatKey | null => {
    const k = statKey[statIdent.get(sid ?? "") ?? ""];
    return k && k !== "hp" ? k : null;
  };
  const natures: NatureData[] = t("natures")
    .map((r) => {
      const inc = natStat(r.increased_stat_id);
      const dec = natStat(r.decreased_stat_id);
      return {
        id: num(r.id),
        identifier: r.identifier!,
        nameKo: natKo.get(r.id!) ?? r.identifier!,
        increasedStat: inc === dec ? null : inc,
        decreasedStat: inc === dec ? null : dec,
      };
    })
    .sort((a, b) => a.id - b.id);

  const locByIdent = new Map(t("locations").map((r) => [r.identifier!, r.id!]));
  const locNames = new Map<string, { ko?: string; en?: string }>();
  for (const r of t("location_names")) {
    const e = locNames.get(r.location_id!) ?? {};
    if (r.local_language_id === koId) e.ko = r.name;
    if (r.local_language_id === enId) e.en = r.name;
    locNames.set(r.location_id!, e);
  }
  const towns: TownData[] = TOWN_IDENTIFIERS.map((identifier, i) => {
    const lid = locByIdent.get(identifier);
    if (lid === undefined) throw new Error(`마을 ${identifier}를 locations.csv에서 찾지 못했다`);
    const n = locNames.get(lid) ?? {};
    return { generation: i + 1, identifier, nameKo: TOWN_NAME_KO_OVERRIDES[identifier] ?? n.ko ?? n.en ?? identifier };
  });

  return {
    source,
    species,
    experience,
    types,
    abilities,
    natures,
    starters: STARTERS,
    towns,
    ...computeCandidates(species),
  };
}
