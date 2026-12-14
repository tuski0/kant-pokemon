import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import { TREASURE_CLUES, TREASURE_SPOTS, TREASURE_STEPS } from "@kant/shared";
import { FAKE_EXPERIENCE } from "./fake-experience.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { getTreasure, searchTreasure } from "../src/treasure.js";

let db: ReturnType<typeof openDb>;
let alice: string;
// 칸마다 월드 좌표를 (i*10, 0) 으로 가정한 시험용 목록
const sp = { id: 151, nameKo: "뮤", nameEn: "mew", generation: 1, isLegendary: false, isMythical: true, growth: "medium-fast" as const, evolvesFromId: null, evolutionChainId: 151, types: [1], baseStats: { hp: 1, atk: 1, def: 1, spa: 1, spd: 1, spe: 1 }, abilities: { normal: [1], hidden: null } };
const data = {
  species: [sp],
  experience: FAKE_EXPERIENCE,
  natures: Array.from({ length: 25 }, (_, i) => ({ id: i + 1, identifier: `n${i}`, nameKo: `성격${i}`, increasedStat: null, decreasedStat: null })),
  speciesById: new Map([[151, sp]]),
} as unknown as LoadedGameData;
let shinyRoll = false;
/** 이로치 판정(100)만 shinyRoll 로, 나머지는 0 */
const rng = (n: number) => (n === 100 ? (shinyRoll ? 0 : 50) : 0);
const cells = TREASURE_SPOTS.map((_, i) => ({ x: i * 10, y: 0 }));
const at = (i: number) => ({ x: i * 10 + 1, y: 0 });
const search = (spot: unknown, pos: { x: number; y: number } | null, acc = alice, now = 5) => searchTreasure(db, data, rng, cells, acc, spot, pos, now);
const player = (id: string) => db.prepare(`SELECT input_balance AS b, eggs AS e, shiny_eggs AS s FROM players WHERE id = ?`).get(id) as { b: number; e: number; s: number };

beforeEach(async () => {
  shinyRoll = false;
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  alice = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 100, 0)`).run(alice);
});

describe("이스터에그 ④ 보물찾기", () => {
  it("지도·문장 수가 맞고 광장에서 시작해 광장에서 끝난다", () => {
    expect(TREASURE_STEPS).toBe(7);
    expect(TREASURE_CLUES).toHaveLength(TREASURE_STEPS);
    expect(TREASURE_SPOTS[0]!.map).toBe("plaza");
    expect(TREASURE_SPOTS[TREASURE_STEPS - 1]!.map).toBe("plaza");
  });

  it("순서대로만 진행: 차례가 아닌 칸은 nothing(기록 없음), 차례인 칸은 found 로 한 칸씩", () => {
    expect(getTreasure(db, alice).progress).toBe(0);
    expect(search(3, at(3))).toMatchObject({ status: "nothing", progress: 0 });
    expect(getTreasure(db, alice).progress).toBe(0);
    for (let i = 0; i < TREASURE_STEPS - 1; i++) {
      expect(search(i + 1, at(i + 1))).toMatchObject({ status: "nothing" }); // 건너뛰기 안 됨
      expect(search(i, at(i))).toMatchObject({ status: "found", spot: i, progress: i + 1 });
    }
    expect(getTreasure(db, alice).progress).toBe(6);
    expect(player(alice)).toEqual({ b: 100, e: 0, s: 0 }); // 마지막 전에는 보상 없음
  });

  it("이미 찾은 칸은 again(문장만 다시, 진행·보상 그대로)", () => {
    search(0, at(0));
    expect(search(0, at(0))).toMatchObject({ status: "again", spot: 0, progress: 1 });
    expect(getTreasure(db, alice).progress).toBe(1);
  });

  it("위치 확인: 멀거나 위치를 모르면 too_far(400)이고 진행이 안 오른다", () => {
    expect(() => search(0, { x: 50, y: 50 })).toThrowError(expect.objectContaining({ status: 400, message: "too_far" }));
    expect(() => search(0, null)).toThrowError(expect.objectContaining({ status: 400, message: "too_far" }));
    expect(getTreasure(db, alice).progress).toBe(0);
    // 월드 좌표를 모르는 칸(world.json 없음)은 위치 확인을 건너뛴다
    expect(searchTreasure(db, data, rng, TREASURE_SPOTS.map(() => null), alice, 0, null, 1)).toMatchObject({ status: "found" });
  });

  it("잘못된 칸 번호는 invalid_spot, 전투 중에는 battle_active(진행 안 오름)", () => {
    for (const bad of [-1, 7, 1.5, "0", null]) expect(() => search(bad, at(0))).toThrowError(expect.objectContaining({ status: 400, message: "invalid_spot" }));
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(alice);
    expect(() => search(0, at(0))).toThrowError(expect.objectContaining({ status: 409, message: "battle_active" }));
    expect(getTreasure(db, alice).progress).toBe(0);
  });

  it("마지막 칸: 뮤 Lv.5(파티·도감 기록) + 알 1 + 이로치 확정 알 1 을 한 번만, 다시 조사해도 again", () => {
    for (let i = 0; i < TREASURE_STEPS - 1; i++) search(i, at(i));
    const r = search(6, at(6));
    expect(r).toMatchObject({ status: "found", progress: 7, reward: { mew: { speciesId: 151, level: 5, shiny: false }, shinyEgg: true } });
    expect(player(alice)).toEqual({ b: 100, e: 1, s: 1 });
    const mew = db.prepare(`SELECT level, shiny, party_slot FROM creatures WHERE account_id = ? AND species_id = 151`).all(alice) as { level: number; shiny: number; party_slot: number | null }[];
    expect(mew).toHaveLength(1);
    expect(mew[0]).toMatchObject({ level: 5, shiny: 0 });
    expect(db.prepare(`SELECT caught_at_ms IS NOT NULL AS c FROM pokedex WHERE account_id = ? AND species_id = 151`).get(alice)).toEqual({ c: 1 });
    expect(search(6, at(6))).toMatchObject({ status: "again", progress: 7 });
    expect(search(6, at(6)).reward).toBeUndefined();
    expect(player(alice)).toEqual({ b: 100, e: 1, s: 1 });
    expect((db.prepare(`SELECT COUNT(*) AS n FROM creatures WHERE account_id = ?`).get(alice) as { n: number }).n).toBe(1);
  });

  it("뮤의 이로치는 일반 추첨(3%)을 따른다", () => {
    shinyRoll = true;
    for (let i = 0; i < TREASURE_STEPS - 1; i++) search(i, at(i));
    expect(search(6, at(6)).reward?.mew.shiny).toBe(true);
  });

  it("계정마다 따로 진행한다", async () => {
    await createAccount(db, "bob", "password123", "player", 0);
    const bob = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'bob'`).get() as { id: string }).id;
    search(0, at(0));
    expect(getTreasure(db, bob).progress).toBe(0);
    expect(search(0, at(0), bob)).toMatchObject({ status: "found" });
  });
});
