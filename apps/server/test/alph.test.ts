import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { AlphError, solvePuzzle, solvedPuzzles, unlockedUnownForms } from "../src/alph.js";

let db: ReturnType<typeof openDb>;
let acc: string;
beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});

describe("알프의 유적 퍼즐 기록(마이그레이션 36)", () => {
  it("처음에는 푼 퍼즐이 없고, 풀면 기록된다. 다시 보내도 한 번만", () => {
    expect(solvedPuzzles(db, acc).solved).toEqual([]);
    expect(solvePuzzle(db, acc, "kabuto", 10).solved).toEqual(["kabuto"]);
    expect(solvePuzzle(db, acc, "kabuto", 20).solved).toEqual(["kabuto"]);
    const rows = db.prepare(`SELECT solved_at_ms FROM alph_puzzles WHERE account_id = ?`).all(acc) as { solved_at_ms: number }[];
    expect(rows).toEqual([{ solved_at_ms: 10 }]); // 처음 푼 시각이 남는다
  });
  it("모르는 퍼즐은 400 invalid_puzzle", () => {
    expect(() => solvePuzzle(db, acc, "omanyte", 1)).toThrow(AlphError);
    expect(() => solvePuzzle(db, acc, 3, 1)).toThrow(AlphError);
    expect(solvedPuzzles(db, acc).solved).toEqual([]);
  });
  it("투구 퍼즐을 풀면 안농 A~J 가 열린다", () => {
    expect(unlockedUnownForms([])).toEqual([]);
    expect(unlockedUnownForms(["kabuto"])).toEqual([..."abcdefghij"]);
  });
  it("프테라 퍼즐도 기록되고 안농 R~V 가 더해진다(투구와 합집합)", () => {
    expect(solvePuzzle(db, acc, "aerodactyl", 10).solved).toEqual(["aerodactyl"]);
    expect(solvePuzzle(db, acc, "aerodactyl", 20).solved).toEqual(["aerodactyl"]);
    expect(solvePuzzle(db, acc, "kabuto", 30).solved).toEqual(["kabuto", "aerodactyl"]); // 목록은 ALPH_PUZZLES 순서
    expect(unlockedUnownForms(["aerodactyl"])).toEqual([..."rstuv"]);
    expect(unlockedUnownForms(["kabuto", "aerodactyl"])).toEqual([..."abcdefghijrstuv"]);
  });
});
