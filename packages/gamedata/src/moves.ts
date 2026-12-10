import { parseCsv } from "./csv.js";

// 기술 데이터: 기술 표, 종별 레벨업 학습 목록, 타입 상성표. 전투 엔진이 쓴다.
// 첫 버전은 1세대 종만 다루고, 학습 목록은 그 종이 처음 나온 작품(레드·블루·옐로)의 것이다.

export const MOVE_CSV_FILES = [
  "moves",
  "move_names",
  "move_meta",
  "move_meta_stat_changes",
  "pokemon_moves",
  "type_efficacy",
  "pokemon",
  "pokemon_species",
  "pokemon_evolution",
  "items",
] as const;
export type MoveCsvName = (typeof MOVE_CSV_FILES)[number];
/** move_flavor_text 는 없어도 된다(기술 설명만 비게 된다). */
export type MoveCsvTexts = Record<MoveCsvName, string> & { move_flavor_text?: string };

export type DamageClass = "status" | "physical" | "special";
export type BattleStat = "atk" | "def" | "spa" | "spd" | "spe" | "acc" | "eva";

export interface MoveInfo {
  id: number;
  identifier: string;
  nameKo: string;
  typeId: number;
  /** 변화 기술은 null */
  power: number | null;
  pp: number;
  /** 필중 기술은 null */
  accuracy: number | null;
  priority: number;
  damageClass: DamageClass;
  /** PokéAPI target_id (10 = 상대 하나, 7 = 자신 등) */
  target: number;
  /** PokéAPI move_meta: 종류(0 damage, 1 ailment, 2 net-good-stats ...), 상태이상, 확률, 흡수, 회복, 급소 단계, 연타 */
  metaCategory: number;
  ailment: number;
  ailmentChance: number;
  flinchChance: number;
  statChance: number;
  drain: number;
  healing: number;
  critRate: number;
  minHits: number | null;
  maxHits: number | null;
  statChanges: { stat: BattleStat; change: number }[];
  /** 한국어 기술 설명문(원작 도감 문장, 가장 최근 작품 것). 설명문 자료가 없으면 빈 문자열 또는 없음. */
  flavorKo?: string;
}

export interface MoveData {
  moves: MoveInfo[];
  /** 종 id → [레벨, 기술 id] (레벨 오름차순). 레벨 1 은 처음부터 아는 기술이다. */
  learnsets: Record<string, [number, number][]>;
  /** typeChart[공격 타입][방어 타입] = 배율(0, 0.5, 1, 2) */
  typeChart: Record<string, Record<string, number>>;
  /** 종 id → 기초 경험치(base_experience). 전투 경험치 계산에 쓴다. */
  baseExp: Record<string, number>;
  /** 종 id → 잡기 쉬운 정도(capture_rate, 3~255). 포획 판정에 쓴다. */
  captureRate: Record<string, number>;
  /** 종 id → 그 종에서 진화할 수 있는 경로. 특수 조건(시간대·장소·성별 등)이 필요한 경로는 뺐다. */
  evolutions: Record<string, EvolutionInfo[]>;
  /** 비전머신 호환표: 기술 번호("15" 풀베기, "19" 하늘을 나는) → 배울 수 있는 종 번호 목록(오름차순). 원작 1~5세대 기술머신/비전머신 학습 기록에서 모은다. */
  hmLearners: Record<string, number[]>;
  /** 기술머신 CD 후보 기술 번호(열린 세대 본가의 기술머신 기술, 비전머신 제외, 오름차순). */
  cdMoveIds: number[];
  /** CD 호환표: 기술 번호 → 배울 수 있는 종 번호 목록. 각 종의 최초 등장 세대 작품의 기술머신 호환표를 쓴다. */
  cdLearners: Record<string, number[]>;
}

/** 비전머신으로 가르치는 기술(레벨업·떠올리기 목록에는 넣지 않는다). */
export const HM_MOVE_IDS = [15, 19, 57, 70, 127, 249, 431] as const;
/**
 * 원작 1~5세대에서 비전머신으로 나온 기술(풀베기·공중날기·파도타기·괴력·소용돌이·폭포오르기·바위깨기·다이빙·안개제거·바위오르기). CD 후보에서 뺀다.
 * 플래시(148)는 예외로 CD 후보에 둔다(2026-12-01): 이 게임에는 플래시를 배울 다른 길이 없고, 알프 프테라 숨은 방을 여는 데 쓴다.
 */
export const ALL_HM_MOVE_IDS: ReadonlySet<number> = new Set([15, 19, 57, 70, 250, 127, 249, 291, 432, 431]);
/** 호환 판정에 쓰는 버전 그룹(1~5세대 = version_group_id 1~14) */
export const HM_MAX_VERSION_GROUP = 14;

/** 기술을 알면 진화하는 종이 그 기술을 레벨업으로 배우지 않을 때 쓰는 진화 레벨 */
export const KNOWN_MOVE_FALLBACK_LEVEL = 32;
/** 파티에 특정 포켓몬이 있어야 진화하는 종(타만타)을 레벨 진화로 바꿀 때의 레벨 */
export const PARTY_SPECIES_LEVEL = 24;

/** level: 요구 레벨 이상이면 진화(친밀도 진화는 Lv.20). item: 진화 물건을 쓴다. trade: 교환 없이 직접 진화(item 이 있으면 그 물건을 쓴다). */
export interface EvolutionInfo {
  to: number;
  kind: "level" | "item" | "trade";
  minLevel: number | null;
  /** PokéAPI 물건 식별자(예: "fire-stone"). 필요 없으면 null */
  item: string | null;
}

/**
 * 세대별로 그 세대가 처음 나온 작품 묶음(PokéAPI version_group): 1세대 = 레드·그린·블루·옐로, 2세대 = 골드·실버·크리스탈,
 * 3세대 = 루비·사파이어·에메랄드, 4세대 = 다이아몬드·펄·플래티넘, 5세대 = 블랙·화이트(2026-12-07 5세대까지).
 */
export const FIRST_VERSION_GROUPS: Record<number, number[]> = { 1: [1, 2], 2: [3, 4], 3: [5, 6], 4: [8, 9], 5: [11] };
/** 각 세대의 마지막 종 번호(1세대 151 … 5세대 649). 종이 어느 세대인지 가려 그 세대 작품의 학습 목록을 쓴다. */
export const GENERATION_LAST_SPECIES_ID = [151, 251, 386, 493, 649] as const;
export const generationOfSpecies = (speciesId: number): number => {
  const i = GENERATION_LAST_SPECIES_ID.findIndex((last) => speciesId <= last);
  return i < 0 ? GENERATION_LAST_SPECIES_ID.length + 1 : i + 1;
};

const STAT_BY_ID: Record<number, BattleStat> = { 2: "atk", 3: "def", 4: "spa", 5: "spd", 6: "spe", 7: "acc", 8: "eva" };
const CLASS_BY_ID: Record<number, DamageClass> = { 1: "status", 2: "physical", 3: "special" };

type Row = Record<string, string>;
function rows(text: string): Row[] {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const head = lines[0]!.split(",");
  return lines.slice(1).map((l) => {
    const cells = l.split(",");
    const r: Row = {};
    head.forEach((h, i) => (r[h] = cells[i] ?? ""));
    return r;
  });
}
const num = (s: string | undefined): number => Number(s ?? "");
const numOrNull = (s: string | undefined): number | null => (s === undefined || s === "" ? null : Number(s));

/**
 * @param maxSpeciesId 이 번호까지의 종만 학습 목록을 만든다(5세대 = 649).
 * @param cdGeneration CD 후보로 삼을 세대(열린 세대, `MAX_GENERATION`). 이 세대까지의 본가 작품에서 기술머신으로 나온 기술이 후보다.
 * @param generation 이 세대까지 만든다. 종마다 **자기 세대**가 처음 나온 작품의 레벨업 목록을 쓴다(1세대 종은 레드·블루·옐로, 2세대 종은 골드·실버·크리스탈).
 */
export function buildMoveData(csv: MoveCsvTexts, maxSpeciesId: number, generation = 1, cdGeneration = 1): MoveData {
  const groupsOf = (pid: number): Set<number> => {
    const g = generationOfSpecies(pid);
    return new Set(g <= generation ? (FIRST_VERSION_GROUPS[g] ?? []) : []);
  };

  // 학습 목록: 레벨업(방법 1), 종마다 같은 기술은 가장 낮은 레벨
  const best = new Map<number, Map<number, number>>();
  for (const r of rows(csv.pokemon_moves)) {
    const pid = num(r.pokemon_id);
    if (pid > maxSpeciesId || num(r.pokemon_move_method_id) !== 1 || !groupsOf(pid).has(num(r.version_group_id))) continue;
    const m = best.get(pid) ?? new Map<number, number>();
    const lv = num(r.level);
    const mv = num(r.move_id);
    if (!m.has(mv) || lv < m.get(mv)!) m.set(mv, lv);
    best.set(pid, m);
  }
  // 비전머신 호환표: 방법 4(기술머신/비전머신), 1~5세대 버전 그룹, 1세대 종
  const hmSets = new Map<number, Set<number>>(HM_MOVE_IDS.map((id) => [id, new Set<number>()]));
  for (const r of rows(csv.pokemon_moves)) {
    const set = hmSets.get(num(r.move_id));
    const pid = num(r.pokemon_id);
    if (set && pid <= maxSpeciesId && num(r.pokemon_move_method_id) === 4 && num(r.version_group_id) <= HM_MAX_VERSION_GROUP) set.add(pid);
  }
  const hmLearners: MoveData["hmLearners"] = {};
  for (const [id, set] of hmSets) hmLearners[String(id)] = [...set].sort((a, b) => a - b);

  // CD: 열린 세대 본가의 기술머신(방법 4) 기술에서 비전머신 기술을 뺀 목록, 호환은 각 종의 최초 등장 세대 작품 기준
  const cdGroups = new Set<number>();
  for (let g = 1; g <= cdGeneration; g++) for (const vg of FIRST_VERSION_GROUPS[g] ?? []) cdGroups.add(vg);
  const cdSet = new Set<number>();
  for (const r of rows(csv.pokemon_moves)) {
    const mv = num(r.move_id);
    if (num(r.pokemon_move_method_id) === 4 && cdGroups.has(num(r.version_group_id)) && !ALL_HM_MOVE_IDS.has(mv)) cdSet.add(mv);
  }
  const cdMoveIds = [...cdSet].sort((a, b) => a - b);
  const cdSets = new Map<number, Set<number>>(cdMoveIds.map((id) => [id, new Set<number>()]));
  for (const r of rows(csv.pokemon_moves)) {
    const set = cdSets.get(num(r.move_id));
    const pid = num(r.pokemon_id);
    if (set && pid <= maxSpeciesId && num(r.pokemon_move_method_id) === 4 && groupsOf(pid).has(num(r.version_group_id))) set.add(pid);
  }
  const cdLearners: MoveData["cdLearners"] = {};
  for (const [id, set] of cdSets) cdLearners[String(id)] = [...set].sort((a, b) => a - b);

  const learnsets: MoveData["learnsets"] = {};
  const used = new Set<number>([...HM_MOVE_IDS, ...cdMoveIds]);
  for (const [pid, m] of best) {
    learnsets[String(pid)] = [...m.entries()].map(([mv, lv]): [number, number] => [lv, mv]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const mv of m.keys()) used.add(mv);
  }

  const names = new Map<number, string>();
  for (const r of rows(csv.move_names)) if (num(r.local_language_id) === 3) names.set(num(r.move_id), r.name!);
  // 한국어 설명문: 기술마다 가장 최근 작품(version_group 이 큰 것)의 문장. 줄바꿈은 공백으로.
  const flavor = new Map<number, { vg: number; text: string }>();
  if (csv.move_flavor_text)
    for (const r of parseCsv(csv.move_flavor_text)) { // 설명문은 따옴표 안에 줄바꿈이 있어 전용 파서를 쓴다
      if (num(r.language_id) !== 3) continue;
      const id = num(r.move_id);
      const vg = num(r.version_group_id);
      if (vg >= (flavor.get(id)?.vg ?? 0)) flavor.set(id, { vg, text: (r.flavor_text ?? "").replace(/[\n\f\u00ad]+/g, " ").replace(/\s+/g, " ").trim() });
    }
  const meta = new Map<number, Row>();
  for (const r of rows(csv.move_meta)) meta.set(num(r.move_id), r);
  const stat = new Map<number, { stat: BattleStat; change: number }[]>();
  for (const r of rows(csv.move_meta_stat_changes)) {
    const s = STAT_BY_ID[num(r.stat_id)];
    if (!s) continue;
    const list = stat.get(num(r.move_id)) ?? [];
    list.push({ stat: s, change: num(r.change) });
    stat.set(num(r.move_id), list);
  }

  const moves: MoveInfo[] = [];
  for (const r of rows(csv.moves)) {
    const id = num(r.id);
    if (!used.has(id)) continue;
    const m = meta.get(id);
    moves.push({
      id,
      identifier: r.identifier!,
      nameKo: names.get(id) ?? r.identifier!,
      typeId: num(r.type_id),
      power: numOrNull(r.power),
      pp: num(r.pp),
      accuracy: numOrNull(r.accuracy),
      priority: num(r.priority),
      damageClass: CLASS_BY_ID[num(r.damage_class_id)] ?? "status",
      target: num(r.target_id),
      metaCategory: num(m?.meta_category_id),
      ailment: num(m?.meta_ailment_id),
      ailmentChance: num(m?.ailment_chance),
      flinchChance: num(m?.flinch_chance),
      statChance: num(m?.stat_chance),
      drain: num(m?.drain),
      healing: num(m?.healing),
      critRate: num(m?.crit_rate),
      minHits: numOrNull(m?.min_hits),
      maxHits: numOrNull(m?.max_hits),
      statChanges: stat.get(id) ?? [],
      ...(flavor.get(id)?.text ? { flavorKo: flavor.get(id)!.text } : {}),
    });
  }

  const typeChart: MoveData["typeChart"] = {};
  for (const r of rows(csv.type_efficacy)) {
    const a = r.damage_type_id!;
    (typeChart[a] ??= {})[r.target_type_id!] = num(r.damage_factor) / 100;
  }
  const baseExp: MoveData["baseExp"] = {};
  for (const r of rows(csv.pokemon)) {
    const sid = num(r.species_id);
    if (sid <= maxSpeciesId && num(r.is_default) === 1 && r.base_experience !== "") baseExp[String(sid)] = num(r.base_experience);
  }
  const captureRate: MoveData["captureRate"] = {};
  for (const r of rows(csv.pokemon_species)) {
    const sid = num(r.id);
    if (sid <= maxSpeciesId && r.capture_rate !== "") captureRate[String(sid)] = num(r.capture_rate);
  }

  const itemName = new Map(rows(csv.items).map((r) => [num(r.id), r.identifier!]));
  const evolutions: MoveData["evolutions"] = {};
  // 이 게임에 없는 조건(미모·애정·타입 기술·비 오는 날·뒤집기)과 장소 조건은 그 경로를 뺀다. 장소 조건(자포코일·글레이시아 등)은 돌 진화 줄이 따로 있다.
  const blocked = ["location_id", "known_move_type_id", "minimum_beauty", "minimum_affection", "party_type_id", "needs_overworld_rain", "turn_upside_down"];
  // 9세대에서 교환 진화를 대신하는 물건·지역 폼 전용 진화 물건은 쓰지 않는다(교환 진화는 trade 로 직접 한다).
  const skipItems = new Set(["linking-cord", "galarica-cuff", "galarica-wreath", "ice-stone"]);
  // 지역 폼(히스이) 줄이 섞여 들어오는 진화는 뺀다: 찌리리공→붐볼은 레벨 진화뿐이다.
  const excluded = (from: number, to: number, item: string | null) => from === 100 && to === 101 && item === "leaf-stone";
  const fromOf = new Map<number, number>();
  for (const r of rows(csv.pokemon_species)) if (r.evolves_from_species_id) fromOf.set(num(r.id), num(r.evolves_from_species_id));
  const add = (from: number, info: EvolutionInfo) => {
    const list = (evolutions[String(from)] ??= []);
    if (!list.some((e) => e.to === info.to && e.kind === info.kind && e.item === info.item)) list.push(info);
  };
  for (const r of rows(csv.pokemon_evolution)) {
    const to = num(r.evolved_species_id);
    const from = fromOf.get(to);
    if (from === undefined || to > maxSpeciesId || blocked.some((k) => r[k] !== undefined && r[k] !== "" && r[k] !== "0")) continue;
    const trigger = num(r.evolution_trigger_id);
    const held = r.held_item_id ? (itemName.get(num(r.held_item_id)) ?? null) : null;
    let info: EvolutionInfo | null = null;
    if (trigger === 1) {
      if (held) {
        // 밤·낮에 물건을 지니고 레벨업(포푸니라·글라이온·럭키): 낮밤이 없는 이 게임에서는 그 물건을 가방에서 쓰는 진화로 바꾼다.
        if (!skipItems.has(held)) info = { to, kind: "item", minLevel: null, item: held };
      } else if (r.minimum_level) {
        // 밤에만 오르는 지역 폼 줄(알로라 레트라 등)은 같은 레벨의 기본 줄과 겹치므로 뺀다. 성별 조건(도롱마담·나메일·비퀸)은 성별이 없어 그대로 레벨로 둔다.
        if (!r.time_of_day) info = { to, kind: "level", minLevel: num(r.minimum_level), item: null };
      } else if (r.minimum_happiness) {
        // 친밀도(+낮밤) 진화는 Lv.20(친밀도 진화 규칙). 이브이는 에브이·블래키를 같은 레벨에서 고른다.
        info = { to, kind: "level", minLevel: 20, item: null };
      } else if (r.known_move_id) {
        // 기술을 알고 있을 때 진화(마임맨·꼬지모·에이팜…): 그 기술을 레벨업으로 배우는 레벨에 진화한다.
        const learned = best.get(from)?.get(num(r.known_move_id));
        info = { to, kind: "level", minLevel: learned !== undefined && learned > 1 ? learned : KNOWN_MOVE_FALLBACK_LEVEL, item: null };
      } else if (r.party_species_id) {
        info = { to, kind: "level", minLevel: PARTY_SPECIES_LEVEL, item: null }; // 타만타(파티에 총어 필요): 레벨 진화로 바꾼다
      }
    } else if (trigger === 2) {
      // 교환 진화: 지닌 물건이 있으면 그 물건을 가방에서 쓰는 진화(item), 없으면 교환 없이 직접 진화(trade)
      info = held ? (skipItems.has(held) ? null : { to, kind: "item", minLevel: null, item: held }) : { to, kind: "trade", minLevel: null, item: null };
    } else if (trigger === 4) {
      info = { to, kind: "level", minLevel: 20, item: null }; // 토중몬이 아이스크로 진화할 때 같이 생기는 껍질몬: 빈 파티 칸 규칙이 없어 같은 레벨(20)에 고를 수 있게 한다
    } else if (trigger === 3 && r.trigger_item_id) {
      const it = itemName.get(num(r.trigger_item_id));
      if (it && !skipItems.has(it)) info = { to, kind: "item", minLevel: null, item: it };
    }
    if (!info || excluded(from, to, info.item)) continue;
    add(from, info);
  }
  // 장소로 진화하는 이브이(글레이시아)는 얼음의돌로 바꾼다(리피아는 PokéAPI 에 리프의돌 줄이 있다).
  add(133, { to: 471, kind: "item", minLevel: null, item: "ice-stone" });
  return { moves, learnsets, typeChart, baseExp, captureRate, evolutions, hmLearners, cdMoveIds, cdLearners };
}
