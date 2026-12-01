// 알프의 유적 슬라이드 퍼즐 기록. 퍼즐은 앱에서 풀고 서버는 계정별로 푼 퍼즐만 기록한다(같은 퍼즐을 다시 보내도 한 번).
// 푼 퍼즐에 따라 지하 홀에 나오는 안농 글자가 정해진다(원작 HGSS: 투구 A~J).

import { unownRange, type UnownForm } from "./forms.js";

export const ALPH_PUZZLES = ["kabuto"] as const;
export type AlphPuzzleId = (typeof ALPH_PUZZLES)[number];
export const isAlphPuzzleId = (v: unknown): v is AlphPuzzleId => typeof v === "string" && (ALPH_PUZZLES as readonly string[]).includes(v);

/** 퍼즐마다 지하 홀에 새로 나오는 안농 글자 */
export const ALPH_PUZZLE_FORMS: Record<AlphPuzzleId, UnownForm[]> = {
  kabuto: unownRange("a", "j"),
};

export const ALPH_PUZZLES_PATH = "/alph/puzzles";
export const ALPH_PUZZLE_SOLVE_PATH = "/alph/puzzle/solve";

export interface AlphPuzzlesResponse {
  solved: AlphPuzzleId[];
}
