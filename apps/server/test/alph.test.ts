import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { AlphError, hiddenRoomOpened, openHiddenRoom, solvePuzzle, solvedPuzzles, unlockedUnownForms } from "../src/alph.js";
import { alphHiddenSpots, takenPickups, takePickup } from "../src/pickups.js";
import { WildError } from "../src/wild.js";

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
    expect(() => solvePuzzle(db, acc, "ditto", 1)).toThrow(AlphError);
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

describe("알프 숨은 아이템 방 열기(마이그레이션 37)", () => {
  const bag = (item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty ?? 0;
  const giveRope = (n: number) => db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'escape-rope', ?)`).run(acc, n);
  const err = (f: () => unknown) => {
    try {
      f();
    } catch (e) {
      if (e instanceof AlphError) return `${e.status} ${e.code}`;
      throw e;
    }
    return "ok";
  };
  /** 플래시(148)를 아는 포켓몬 한 마리(partySlot 이 null 이면 박스) */
  const addMon = (id: string, partySlot: number | null) =>
    db
      .prepare(
        `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
         VALUES (?, ?, 25, 10, 0, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, ?, ?)`,
      )
      .run(id, acc, partySlot, JSON.stringify([{ moveId: 148, pp: 20 }]));
  /** 파티에 플래시(148)를 아는 포켓몬 한 마리 */
  const giveFlashMon = () => {
    addMon("f1", 0);
  };
  const open = (puzzle: unknown, now = 100) => openHiddenRoom(db, null, acc, puzzle, now);

  it("처음에는 연 방이 없다(응답에 opened 도 온다)", () => {
    expect(solvedPuzzles(db, acc)).toEqual({ solved: [], opened: [] });
    expect(hiddenRoomOpened(db, acc, "kabuto")).toBe(false);
  });
  it("모르는 퍼즐은 400, 안 푼 퍼즐은 403 not_solved 이고 로프도 그대로", () => {
    giveRope(1);
    expect(err(() => open("ditto"))).toBe("400 invalid_puzzle");
    expect(err(() => open("kabuto"))).toBe("403 not_solved");
    expect(bag("escape-rope")).toBe(1);
    expect(hiddenRoomOpened(db, acc, "kabuto")).toBe(false);
  });
  it("투구 방: 로프가 없으면 400 no_rope, 있으면 1개 쓰고 열린다(같은 트랜잭션)", () => {
    solvePuzzle(db, acc, "kabuto", 1);
    expect(err(() => open("kabuto"))).toBe("400 no_rope");
    expect(hiddenRoomOpened(db, acc, "kabuto")).toBe(false);
    giveRope(2);
    const r = open("kabuto", 50);
    expect(r).toEqual({ solved: ["kabuto"], opened: ["kabuto"], used: "escape-rope" });
    expect(bag("escape-rope")).toBe(1);
    expect(hiddenRoomOpened(db, acc, "kabuto")).toBe(true);
    expect((db.prepare(`SELECT opened_at_ms AS t FROM alph_hidden_rooms WHERE account_id = ?`).get(acc) as { t: number }).t).toBe(50);
  });
  it("같은 요청을 다시 보내도 로프를 또 쓰지 않는다(used: null)", () => {
    solvePuzzle(db, acc, "kabuto", 1);
    giveRope(2);
    open("kabuto");
    const again = open("kabuto", 999);
    expect(again).toEqual({ solved: ["kabuto"], opened: ["kabuto"], used: null });
    expect(bag("escape-rope")).toBe(1);
    expect((db.prepare(`SELECT COUNT(*) AS n FROM alph_hidden_rooms`).get() as { n: number }).n).toBe(1);
  });
  it("투구 방은 플래시 포켓몬이 있어도 로프가 필요하다", () => {
    solvePuzzle(db, acc, "kabuto", 1);
    giveFlashMon();
    expect(err(() => open("kabuto"))).toBe("400 no_rope");
  });
  it("프테라 방: 파티에 플래시를 아는 포켓몬이 없으면 403, 있으면 소모 없이 열린다", () => {
    solvePuzzle(db, acc, "aerodactyl", 1);
    giveRope(3); // 로프는 프테라 방에 필요 없다
    expect(err(() => open("aerodactyl"))).toBe("403 no_flash_pokemon");
    expect(hiddenRoomOpened(db, acc, "aerodactyl")).toBe(false);
    giveFlashMon();
    const r = open("aerodactyl");
    expect(r).toMatchObject({ opened: ["aerodactyl"], used: "flash" });
    expect(bag("escape-rope")).toBe(3);
    expect(open("aerodactyl").used).toBeNull();
  });
  it("칠색조 방: 파티에 칠색조(250)가 있어야 열리고(박스는 안 됨) 소모는 없다", () => {
    solvePuzzle(db, acc, "hooh", 1);
    expect(err(() => open("hooh"))).toBe("403 no_hooh_pokemon");
    db.prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
       VALUES ('h1', ?, 250, 10, 0, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, NULL, '[]')`,
    ).run(acc);
    expect(err(() => open("hooh"))).toBe("403 no_hooh_pokemon");
    db.prepare(`UPDATE creatures SET party_slot = 0 WHERE id = 'h1'`).run();
    expect(open("hooh")).toMatchObject({ opened: ["hooh"], used: "hooh-party" });
    expect(open("hooh").used).toBeNull();
  });
  it("암나이트 방: 물의돌이 있어야 열리고 1개도 줄지 않는다", () => {
    solvePuzzle(db, acc, "omanyte", 1);
    expect(err(() => open("omanyte"))).toBe("400 no_water_stone");
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'water-stone', 1)`).run(acc);
    expect(open("omanyte")).toMatchObject({ opened: ["omanyte"], used: "water-stone" });
    expect(bag("water-stone")).toBe(1);
  });
  it("네 퍼즐을 모두 풀고 숨은 방도 모두 열면 ! ? 가 안농 글자에 더해진다", () => {
    const four = ["kabuto", "aerodactyl", "hooh", "omanyte"] as const;
    expect(unlockedUnownForms([...four], ["kabuto", "aerodactyl", "hooh"])).toHaveLength(10 + 5 + 4 + 7);
    const all = unlockedUnownForms([...four], [...four]);
    expect(all).toHaveLength(26 + 2);
    expect(all).toContain("exclamation");
    expect(all).toContain("question");
  });
  it("박스에 있는 포켓몬의 플래시는 쳐 주지 않는다(파티만)", () => {
    solvePuzzle(db, acc, "aerodactyl", 1);
    addMon("f2", null);
    expect(err(() => open("aerodactyl"))).toBe("403 no_flash_pokemon");
  });
  it("전투 중에는 409 이고 아무것도 바뀌지 않는다", () => {
    solvePuzzle(db, acc, "kabuto", 1);
    giveRope(1);
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(err(() => open("kabuto"))).toBe("409 battle_active");
    expect(bag("escape-rope")).toBe(1);
    expect(hiddenRoomOpened(db, acc, "kabuto")).toBe(false);
  });
  it("계정마다 따로 기록한다", async () => {
    await createAccount(db, "bob", "password123", "player", 0);
    const bob = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'bob'`).get() as { id: string }).id;
    solvePuzzle(db, acc, "kabuto", 1);
    giveRope(1);
    open("kabuto");
    expect(solvedPuzzles(db, bob).opened).toEqual([]);
  });
});

describe("알프 숨은 방 몬스터볼 줍기(고정 위치 줍기 재사용)", () => {
  const spots = alphHiddenSpots();
  const bag = (item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty ?? 0;
  const code = (f: () => unknown) => {
    try {
      f();
    } catch (e) {
      return e instanceof WildError ? `${e.status} ${e.code}` : String(e);
    }
    return "ok";
  };
  const open = (puzzle: "kabuto" | "aerodactyl") => {
    solvePuzzle(db, acc, puzzle, 1);
    db.prepare(`INSERT INTO alph_hidden_rooms (account_id, puzzle_id, opened_at_ms) VALUES (?, ?, 1)`).run(acc, puzzle);
  };

  it("네 방에 4개씩 16곳이고 id 가 모두 다르다", () => {
    expect(spots).toHaveLength(16);
    expect(new Set(spots.map((s) => s.id)).size).toBe(16);
    expect(spots.filter((s) => s.room === "kabuto").map((s) => s.item)).toEqual(["potion", "paralyze-heal", "super-potion", "revive"]);
    expect(spots.filter((s) => s.room === "aerodactyl").map((s) => s.item)).toEqual(["potion", "revive", "moon-stone", "super-potion"]);
  });
  it("방을 열지 않았으면 403 not_opened 이고 아무것도 주지 않는다", () => {
    solvePuzzle(db, acc, "kabuto", 1);
    expect(code(() => takePickup(db, spots, acc, "alph-kabuto-hidden-1", null, 5))).toBe("403 not_opened");
    expect(bag("potion")).toBe(0);
    expect(takenPickups(db, acc).taken).toEqual([]);
  });
  it("열린 방에서는 위치 보고 없이 줍고, 한 번만 줍는다", () => {
    open("kabuto");
    expect(takePickup(db, spots, acc, "alph-kabuto-hidden-4", null, 5)).toMatchObject({ ok: true, item: "revive", qty: 1 });
    expect(bag("revive")).toBe(1);
    expect(code(() => takePickup(db, spots, acc, "alph-kabuto-hidden-4", null, 6))).toBe("409 already_taken");
    expect(bag("revive")).toBe(1);
    expect(takenPickups(db, acc).taken).toEqual(["alph-kabuto-hidden-4"]);
  });
  it("투구 방을 열었다고 프테라 방 볼을 주울 수는 없다", () => {
    open("kabuto");
    expect(code(() => takePickup(db, spots, acc, "alph-aerodactyl-hidden-3", null, 5))).toBe("403 not_opened");
    open("aerodactyl");
    expect(takePickup(db, spots, acc, "alph-aerodactyl-hidden-3", null, 5)).toMatchObject({ item: "moon-stone" });
  });
});
