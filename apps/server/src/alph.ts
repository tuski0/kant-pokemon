import type Database from "better-sqlite3";
import type { LoadedGameData } from "@kant/gamedata";
import { ALPH_HIDDEN, ALPH_PUZZLES, ALPH_PUZZLE_FORMS, FLASH_MOVE_ID, UNOWN_SPECIES_ID, isAlphPuzzleId, type AlphHiddenOpenResponse, type AlphPuzzleId, type AlphPuzzlesResponse, type UnownForm } from "@kant/shared";
import { partyMoveUserSpecies } from "./fly.js";
import { useBagItem } from "./shop.js";

export class AlphError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

/** 푼 퍼즐과 연 숨은 방 목록 */
export function solvedPuzzles(db: Database.Database, accountId: string): AlphPuzzlesResponse & { opened: AlphPuzzleId[] } {
  const rows = db.prepare(`SELECT puzzle_id FROM alph_puzzles WHERE account_id = ?`).all(accountId) as { puzzle_id: string }[];
  const have = new Set(rows.map((r) => r.puzzle_id));
  const oRows = db.prepare(`SELECT puzzle_id FROM alph_hidden_rooms WHERE account_id = ?`).all(accountId) as { puzzle_id: string }[];
  const opened = new Set(oRows.map((r) => r.puzzle_id));
  return { solved: ALPH_PUZZLES.filter((p) => have.has(p)), opened: ALPH_PUZZLES.filter((p) => opened.has(p)) };
}

/** 이 계정이 그 숨은 방을 열었는지(숨은 방 아이템 줍기가 확인한다) */
export const hiddenRoomOpened = (db: Database.Database, accountId: string, puzzle: AlphPuzzleId): boolean =>
  !!db.prepare(`SELECT 1 FROM alph_hidden_rooms WHERE account_id = ? AND puzzle_id = ?`).get(accountId, puzzle);

/**
 * 퍼즐 방 벽 글씨 힌트대로 숨은 방을 연다. 투구 = 동굴탈출로프 1개 소모, 프테라 = 파티에 플래시를 아는 포켓몬(소모 없음).
 * 검증·소모·열림 기록은 한 트랜잭션이다. 이미 열었으면 아무것도 쓰지 않고 현재 상태만 돌려준다(used: null).
 * 오류: invalid_puzzle 400, battle_active 409, not_solved 403(그 퍼즐을 안 풀었다), no_rope 400, no_flash_pokemon 403.
 */
export function openHiddenRoom(db: Database.Database, data: LoadedGameData | null, accountId: string, puzzle: unknown, nowMs: number): AlphHiddenOpenResponse {
  if (!isAlphPuzzleId(puzzle)) throw new AlphError(400, "invalid_puzzle");
  return db.transaction((): AlphHiddenOpenResponse => {
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new AlphError(409, "battle_active");
    if (!db.prepare(`SELECT 1 FROM alph_puzzles WHERE account_id = ? AND puzzle_id = ?`).get(accountId, puzzle)) throw new AlphError(403, "not_solved");
    if (hiddenRoomOpened(db, accountId, puzzle)) return { ...solvedPuzzles(db, accountId), used: null };
    const use = ALPH_HIDDEN[puzzle].use;
    let byNameKo: string | undefined;
    if (use === "escape-rope") {
      if (!useBagItem(db, accountId, "escape-rope")) throw new AlphError(400, "no_rope");
    } else {
      const species = partyMoveUserSpecies(db, accountId, FLASH_MOVE_ID);
      if (species === null) throw new AlphError(403, "no_flash_pokemon");
      byNameKo = data?.speciesById.get(species)?.nameKo ?? "?";
    }
    db.prepare(`INSERT INTO alph_hidden_rooms (account_id, puzzle_id, opened_at_ms) VALUES (?, ?, ?)`).run(accountId, puzzle, nowMs);
    return { ...solvedPuzzles(db, accountId), used: use, ...(byNameKo ? { byNameKo } : {}) };
  })();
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
