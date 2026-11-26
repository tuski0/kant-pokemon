import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import { openDb, runMigrations } from "../src/db/index.js";
import { backfillDexPrevos, backfillDexPrevosGen2, markCaught, markSeen } from "../src/dex.js";

// 1 → 2 → 3 (3단 진화), 4 는 진화 전이 없음
const sp = (id: number, from: number | null) => ({ id, evolvesFromId: from });
const data = { speciesById: new Map([sp(1, null), sp(2, 1), sp(3, 2), sp(4, null)].map((s) => [s.id, s])) } as unknown as LoadedGameData;

let db: ReturnType<typeof openDb>;
const rows = (acc: string) =>
  db.prepare(`SELECT species_id, seen_at_ms, caught_at_ms FROM pokedex WHERE account_id = ? ORDER BY species_id`).all(acc) as { species_id: number; seen_at_ms: number; caught_at_ms: number | null }[];

beforeEach(() => {
  db = openDb(":memory:");
  runMigrations(db);
  const ins = db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES (?, ?, 'x', 'player', 0)`);
  ins.run("a1", "a1");
  ins.run("a2", "a2");
  ins.run("a3", "a3");
});

let n = 0;
const own = (acc: string, species: number, box = false) => {
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms)
     VALUES (?, ?, ?, 5, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 100)`,
  ).run(`c${++n}`, acc, species);
  if (box) db.prepare(`UPDATE creatures SET party_slot = NULL WHERE id = ?`).run(`c${n}`);
};

describe("도감 진화 전 보정", () => {
  it("체인 끝까지 올라가 진화 전 종을 잡음으로 채운다, 진화 전이 없는 종은 그대로", () => {
    own("a1", 3);
    own("a2", 4);
    expect(backfillDexPrevos(db, data, 5000)).toBe(true);
    expect(rows("a1")).toEqual([
      { species_id: 1, seen_at_ms: 5000, caught_at_ms: 5000 },
      { species_id: 2, seen_at_ms: 5000, caught_at_ms: 5000 },
    ]);
    expect(rows("a2")).toEqual([]);
  });

  it("이미 있는 기록의 시각은 바꾸지 않고, 봄뿐인 칸은 잡은 시각만 채운다", () => {
    own("a1", 3);
    markCaught(db, "a1", 3, 100);
    markCaught(db, "a1", 2, 200);
    markSeen(db, "a1", 1, 300);
    backfillDexPrevos(db, data, 5000);
    expect(rows("a1")).toEqual([
      { species_id: 1, seen_at_ms: 300, caught_at_ms: 5000 },
      { species_id: 2, seen_at_ms: 200, caught_at_ms: 200 },
      { species_id: 3, seen_at_ms: 100, caught_at_ms: 100 },
    ]);
  });

  it("한 번만 돌고 두 번째는 아무것도 하지 않는다(그 사이 새 포켓몬은 건드리지 않음)", () => {
    own("a1", 2);
    expect(backfillDexPrevos(db, data, 5000)).toBe(true);
    const before = rows("a1");
    own("a1", 3);
    expect(backfillDexPrevos(db, data, 9000)).toBe(false);
    expect(rows("a1")).toEqual(before);
  });

  it("계정마다 따로 채우고, 박스 포켓몬도 포함한다", () => {
    own("a1", 2);
    own("a2", 3, true);
    backfillDexPrevos(db, data, 5000);
    expect(rows("a1").map((r) => r.species_id)).toEqual([1]);
    expect(rows("a2").map((r) => r.species_id)).toEqual([1, 2]);
    expect(rows("a3")).toEqual([]);
  });

  it("게임 데이터가 없으면 아무것도 하지 않고 표시도 남기지 않는다", () => {
    own("a1", 3);
    expect(backfillDexPrevos(db, null)).toBe(false);
    expect(db.prepare(`SELECT COUNT(*) c FROM data_fixes`).get()).toEqual({ c: 0 });
    expect(backfillDexPrevos(db, data, 5000)).toBe(true);
  });
});

describe("도감 진화 전 보정 — 2세대 열기", () => {
  // 1(2세대 아기) → 2(1세대, 피카츄류) → 3(1세대), 5(1세대 베이스)
  const g = (id: number, generation: number, from: number | null) => ({ id, generation, evolvesFromId: from });
  const data2 = { speciesById: new Map([g(1, 2, null), g(2, 1, 1), g(3, 1, 2), g(5, 1, null)].map((s) => [s.id, s])) } as unknown as LoadedGameData;
  it("가진 포켓몬의 진화 전 중 2세대 종만 잡음으로 채우고, 한 번만 돈다", () => {
    own("a1", 3); // 3 ← 2(1세대) ← 1(2세대)
    expect(backfillDexPrevosGen2(db, data2, 5000)).toBe(true);
    expect(rows("a1")).toEqual([{ species_id: 1, seen_at_ms: 5000, caught_at_ms: 5000 }]);
    own("a1", 5);
    expect(backfillDexPrevosGen2(db, data2, 9000)).toBe(false);
  });
  it("1세대 보정과 따로 표시된다(둘 다 돌 수 있다)", () => {
    own("a1", 3);
    expect(backfillDexPrevos(db, data2, 5000)).toBe(true);
    expect(backfillDexPrevosGen2(db, data2, 6000)).toBe(true);
    expect(db.prepare(`SELECT COUNT(*) c FROM data_fixes`).get()).toEqual({ c: 2 });
  });
});
