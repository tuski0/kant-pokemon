// 알프의 유적 슬라이드 퍼즐 기록. 퍼즐은 앱에서 풀고 서버는 계정별로 푼 퍼즐만 기록한다(같은 퍼즐을 다시 보내도 한 번).
// 푼 퍼즐에 따라 지하 홀에 나오는 안농 글자가 정해진다(원작 HGSS: 투구 A~J, 암나이트 K~Q, 프테라 R~V, 칠색조 W~Z). 네 방을 다 풀고 숨은 방도 다 열면 ! ? 도 나온다.

import { unownRange, type UnownForm } from "./forms.js";

export const ALPH_PUZZLES = ["kabuto", "aerodactyl", "hooh", "omanyte"] as const;
export type AlphPuzzleId = (typeof ALPH_PUZZLES)[number];
export const isAlphPuzzleId = (v: unknown): v is AlphPuzzleId => typeof v === "string" && (ALPH_PUZZLES as readonly string[]).includes(v);

/** 퍼즐마다 지하 홀에 새로 나오는 안농 글자 */
export const ALPH_PUZZLE_FORMS: Record<AlphPuzzleId, UnownForm[]> = {
  kabuto: unownRange("a", "j"),
  aerodactyl: unownRange("r", "v"),
  hooh: unownRange("w", "z"),
  omanyte: unownRange("k", "q"),
};

/** 네 퍼즐을 모두 풀고 숨은 방을 모두 열었을 때 더해지는 글자(원작 HGSS) */
export const ALPH_BONUS_FORMS: UnownForm[] = ["exclamation", "question"];

/** 퍼즐 방마다 돌판에 새겨지는 포켓몬(5세대 그림 번호)과 이름 */
export const ALPH_PUZZLE_ART: Record<AlphPuzzleId, { speciesId: number; nameKo: string }> = {
  kabuto: { speciesId: 140, nameKo: "투구" },
  aerodactyl: { speciesId: 142, nameKo: "프테라" },
  hooh: { speciesId: 250, nameKo: "칠색조" },
  omanyte: { speciesId: 138, nameKo: "암나이트" },
};

/** 지도의 퍼즐 방 문 실내 id(예: jh-3-puzzle-kabuto)에서 퍼즐 id 를 읽는다. 퍼즐 방 문이 아니면 null. */
export function alphPuzzleOfDoor(interiorId: string): AlphPuzzleId | null {
  const m = /^jh-3-puzzle-([a-z]+)$/.exec(interiorId);
  return m && isAlphPuzzleId(m[1]) ? m[1] : null;
}

export const ALPH_PUZZLES_PATH = "/alph/puzzles";
export const ALPH_PUZZLE_SOLVE_PATH = "/alph/puzzle/solve";
export const ALPH_HIDDEN_OPEN_PATH = "/alph/hidden/open";

export interface AlphPuzzlesResponse {
  solved: AlphPuzzleId[];
  /** 숨은 아이템 방을 연 퍼즐(옛 서버는 보내지 않는다) */
  opened?: AlphPuzzleId[];
}

/** 숨은 방을 열 때 쓰는 것: 동굴탈출로프(1개 소모)·파티 포켓몬의 플래시·파티의 칠색조·가방의 물의돌(셋은 소모 없음) */
export type AlphHiddenUse = "escape-rope" | "flash" | "hooh-party" | "water-stone";
/** 칠색조 방 숨은 문: 파티에 칠색조(종 번호 250)가 있으면 열린다(소모 없음). 암나이트 방: 가방의 물의돌(`water-stone`)을 쓴다(소모 없음). */
export const HOOH_SPECIES_ID = 250;
export const WATER_STONE_ITEM = "water-stone";
/** 플래시(기술 번호). 이 게임에서는 기술머신 CD(`tm-148`)로 배운다. */
export const FLASH_MOVE_ID = 148;
/** 퍼즐 방 맨 안쪽 벽 글씨 판 칸(바라보고 A) — 열리면 이 칸이 숨은 방 입구가 된다. */
export const ALPH_WALL_CELL = { x: 5, y: 2 } as const;
/** 숨은 방에 들어온 자리(위 구멍 바로 아래) / 퍼즐 방으로 돌아온 자리(벽 구멍 바로 아래) */
export const ALPH_HIDDEN_ARRIVE = { x: 5, y: 4 } as const;
export const ALPH_PUZZLE_ARRIVE = { x: 5, y: 3 } as const;

export interface AlphHiddenRoomDef {
  /** 벽 글씨 힌트(원작 HGSS) */
  hint: string;
  use: AlphHiddenUse;
  /** 벽 글씨 판을 읽은 뒤 묻는 말 */
  question: string;
  /** 몬스터볼 네 개(실내 칸 순서: 왼쪽 위, 오른쪽 위, 왼쪽 아래, 오른쪽 아래). 아이템은 이 게임에 있는 것으로 대체했다. */
  pickups: { id: string; item: string; qty: number }[];
}

/**
 * 알프 숨은 아이템 방(원작 HGSS 퍼즐 방 맨 안쪽 벽 글씨가 힌트). 원작 아이템 중 이 게임에 없는 것(열매·가루·뿌리)은 비슷한 효과의 기존 물건으로 바꿨다.
 * 투구 방: 오랭열매→상처약, 버치열매→마비치료제, 회복가루→좋은상처약, 원기가루→기력의조각.
 * 프테라 방: 오렌열매→상처약, 원기의뿌리→기력의조각, 문스톤→달의돌(원작 그대로), 시트러스열매→좋은상처약.
 * 칠색조 방(원작: 부활초·숯·생명의구슬·리프열매): 부활초→기력의조각, 숯→만병통치제, 생명의구슬→좋은상처약, 리프열매→고급상처약(이 게임에 없는 장비는 입력 경제를 해치지 않는 회복약으로).
 * 암나이트 방(원작: 별모래·별조각·신비의물방울·리프열매): 별모래→상처약, 별조각→기력의조각, 신비의물방울→좋은상처약, 리프열매→만병통치제.
 */
export const ALPH_HIDDEN: Record<AlphPuzzleId, AlphHiddenRoomDef> = {
  kabuto: {
    hint: "ESCAPE",
    use: "escape-rope",
    question: "동굴탈출로프를 사용할까?",
    pickups: [
      { id: "alph-kabuto-hidden-1", item: "potion", qty: 1 },
      { id: "alph-kabuto-hidden-2", item: "paralyze-heal", qty: 1 },
      { id: "alph-kabuto-hidden-3", item: "super-potion", qty: 1 },
      { id: "alph-kabuto-hidden-4", item: "revive", qty: 1 },
    ],
  },
  aerodactyl: {
    hint: "LIGHT",
    use: "flash",
    question: "플래시를 사용할까?",
    pickups: [
      { id: "alph-aerodactyl-hidden-1", item: "potion", qty: 1 },
      { id: "alph-aerodactyl-hidden-2", item: "revive", qty: 1 },
      { id: "alph-aerodactyl-hidden-3", item: "moon-stone", qty: 1 },
      { id: "alph-aerodactyl-hidden-4", item: "super-potion", qty: 1 },
    ],
  },
  hooh: {
    hint: "HO-OH",
    use: "hooh-party",
    question: "파티의 칠색조를 불러낼까?",
    pickups: [
      { id: "alph-hooh-hidden-1", item: "revive", qty: 1 },
      { id: "alph-hooh-hidden-2", item: "full-heal", qty: 1 },
      { id: "alph-hooh-hidden-3", item: "super-potion", qty: 1 },
      { id: "alph-hooh-hidden-4", item: "hyper-potion", qty: 1 },
    ],
  },
  omanyte: {
    hint: "WATER",
    use: "water-stone",
    question: "물의돌을 사용할까?",
    pickups: [
      { id: "alph-omanyte-hidden-1", item: "potion", qty: 1 },
      { id: "alph-omanyte-hidden-2", item: "revive", qty: 1 },
      { id: "alph-omanyte-hidden-3", item: "super-potion", qty: 1 },
      { id: "alph-omanyte-hidden-4", item: "full-heal", qty: 1 },
    ],
  },
};

/** POST /alph/hidden/open 응답. used 는 이번에 처음 열면서 쓴 것(이미 열려 있으면 null). */
export interface AlphHiddenOpenResponse extends AlphPuzzlesResponse {
  opened: AlphPuzzleId[];
  used: AlphHiddenUse | null;
  /** 플래시를 쓴 포켓몬 이름 */
  byNameKo?: string;
}
