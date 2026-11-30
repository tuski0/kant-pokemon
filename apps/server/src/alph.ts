import type Database from "better-sqlite3";
import { ALPH_PUZZLES, ALPH_PUZZLE_FORMS, UNOWN_SPECIES_ID, isAlphPuzzleId, type AlphPuzzleId, type AlphPuzzlesResponse, type UnownForm } from "@kant/shared";

export class AlphError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export function solvedPuzzles(db: Database.Database, accountId: string): AlphPuzzlesResponse {
  const rows = db.prepare(`SELECT puzzle_id FROM alph_puzzles WHERE account_id = ?`).all(accountId) as { puzzle_id: string }[];
  const have = new Set(rows.map((r) => r.puzzle_id));
  return { solved: ALPH_PUZZLES.filter((p) => have.has(p)) };
}

/** 퍼즐을 푼 것으로 기록한다. 이미 풀었으면 그대로(두 번 기록하지 않는다). 모르는 퍼즐은 400. */
export function solvePuzzle(db: Database.Database, accountId: string, puzzle: unknown, nowMs: number): AlphPuzzlesResponse {
  if (!isAlphPuzzleId(puzzle)) throw new AlphError(400, "invalid_puzzle");
  db.prepare(`INSERT OR IGNORE INTO alph_puzzles (account_id, puzzle_id, solved_at_ms) VALUES (?, ?, ?)`).run(accountId, puzzle, nowMs);
  return solvedPuzzles(db, accountId);
}

/** 지하 홀에 나올 수 있는 안농 글자(푼 퍼즐들의 글자를 합친 것). 하나도 안 풀었으면 빈 목록. */
export function unlockedUnownForms(solved: readonly AlphPuzzleId[]): UnownForm[] {
  return solved.flatMap((p) => ALPH_PUZZLE_FORMS[p]);
}

/** 지하 홀 야생 안농(원작 HGSS: Lv.5 고정, 100%). 글자는 푼 퍼즐들의 글자 중 하나. */
export const ALPH_HALL_LEVEL = 5;
export function pickHallUnown(db: Database.Database, accountId: string, rand: (n: number) => number): { id: number; level: number; form: UnownForm } {
  const forms = unlockedUnownForms(solvedPuzzles(db, accountId).solved);
  if (forms.length === 0) throw new AlphError(400, "no_puzzle_solved");
  return { id: UNOWN_SPECIES_ID, level: ALPH_HALL_LEVEL, form: forms[rand(forms.length)]! };
}
