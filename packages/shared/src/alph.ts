// 알프의 유적 슬라이드 퍼즐 기록. 퍼즐은 앱에서 풀고 서버는 계정별로 푼 퍼즐만 기록한다(같은 퍼즐을 다시 보내도 한 번).
// 푼 퍼즐에 따라 지하 홀에 나오는 안농 글자가 정해진다(원작 HGSS: 투구 A~J, 프테라 R~V).

import { unownRange, type UnownForm } from "./forms.js";

export const ALPH_PUZZLES = ["kabuto", "aerodactyl"] as const;
export type AlphPuzzleId = (typeof ALPH_PUZZLES)[number];
export const isAlphPuzzleId = (v: unknown): v is AlphPuzzleId => typeof v === "string" && (ALPH_PUZZLES as readonly string[]).includes(v);

/** 퍼즐마다 지하 홀에 새로 나오는 안농 글자 */
export const ALPH_PUZZLE_FORMS: Record<AlphPuzzleId, UnownForm[]> = {
  kabuto: unownRange("a", "j"),
  aerodactyl: unownRange("r", "v"),
};

/** 퍼즐 방마다 돌판에 새겨지는 포켓몬(5세대 그림 번호)과 이름 */
export const ALPH_PUZZLE_ART: Record<AlphPuzzleId, { speciesId: number; nameKo: string }> = {
  kabuto: { speciesId: 140, nameKo: "투구" },
  aerodactyl: { speciesId: 142, nameKo: "프테라" },
};

/** 지도의 퍼즐 방 문 실내 id(예: jh-3-puzzle-kabuto)에서 퍼즐 id 를 읽는다. 퍼즐 방 문이 아니면 null. */
export function alphPuzzleOfDoor(interiorId: string): AlphPuzzleId | null {
  const m = /^jh-3-puzzle-([a-z]+)$/.exec(interiorId);
  return m && isAlphPuzzleId(m[1]) ? m[1] : null;
}

export const ALPH_PUZZLES_PATH = "/alph/puzzles";
export const ALPH_PUZZLE_SOLVE_PATH = "/alph/puzzle/solve";

export interface AlphPuzzlesResponse {
  solved: AlphPuzzleId[];
}
