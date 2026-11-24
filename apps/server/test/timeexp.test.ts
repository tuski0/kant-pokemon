import { beforeEach, describe, expect, it } from "vitest";
import type { WebSocket } from "@fastify/websocket";
import type { LoadedGameData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { BoxTimer, type Clock } from "../src/box.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { grantTimeExp } from "../src/timeexp.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const species = [{ id: 1, nameKo: "종", nameEn: "s", generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const, evolvesFromId: null, evolutionChainId: 1, types: [1], baseStats: { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 }, abilities: { normal: [1], hidden: null } }];
const data = {
  species, experience: FAKE_EXPERIENCE, types: [{ id: 1, identifier: "t", nameKo: "노말" }], abilities: [{ id: 1, identifier: "a", nameKo: "특성" }],
  natures: [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), natureById: new Map([[1, { id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }]]),
} as unknown as LoadedGameData;

let db: ReturnType<typeof openDb>;
let acc: string;
const add = (id: string, level: number, where: { party?: number; box?: number }, hp: number | null = null) =>
  db.prepare(`INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, box_no, box_slot, cur_hp) VALUES (?, ?, 1, ?, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, ?, ?, ?, ?)`).run(id, acc, level, level ** 3, where.party ?? null, where.box ?? null, where.box !== undefined ? 0 : null, hp);
const get = (id: string) => db.prepare(`SELECT level, exp, cur_hp FROM creatures WHERE id = ?`).get(id) as { level: number; exp: number; cur_hp: number | null };

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});

describe("시간 경험치", () => {
  it("파티는 분당 19, 박스는 분당 3", () => {
    add("p", 5, { party: 0 });
    add("b", 5, { box: 1 });
    grantTimeExp(db, data, acc, 60_000);
    expect(get("p").exp).toBe(125 + 19);
    expect(get("b").exp).toBe(125 + 3);
  });
  it("60분이면 파티 Lv.5 는 19×60, 박스 Lv.5 는 3×60 만큼 오른다", () => {
    add("p", 5, { party: 0 });
    add("b", 5, { box: 1 });
    grantTimeExp(db, data, acc, 60 * 60_000);
    expect(get("p").exp).toBe(125 + 19 * 60);
    expect(get("b").exp).toBe(125 + 3 * 60);
  });
  it("레벨 구간마다 분당 경험치가 다르다(20 이상 12/2, 40 이상 8/1, 60 이상 5/1)", () => {
    add("p20", 20, { party: 0 });
    add("b40", 40, { box: 1 });
    add("p60", 60, { party: 1 });
    grantTimeExp(db, data, acc, 60_000);
    expect(get("p20").exp).toBe(20 ** 3 + 12);
    expect(get("b40").exp).toBe(40 ** 3 + 1);
    expect(get("p60").exp).toBe(60 ** 3 + 5);
  });
  it("한 번에 구간을 넘으면 넘은 뒤 남은 시간은 새 구간 속도로 센다", () => {
    add("x", 19, { party: 0 });
    // Lv.19→20 에 1,141 필요 = 19/분으로 60.053분. 남은 9.947분은 12/분 → 119.
    grantTimeExp(db, data, acc, 70 * 60_000);
    expect(get("x")).toMatchObject({ level: 20, exp: 20 ** 3 + 119 });
  });
  it("레벨이 오르면 올라간 수를 돌려주고 체력도 함께 늘어난다. 쓰러진 포켓몬은 0 그대로", () => {
    add("p", 5, { party: 0 }, 10);
    add("f", 5, { party: 1 }, 0);
    expect(grantTimeExp(db, data, acc, 5 * 60_000).map((u) => u.id).sort()).toEqual(["f", "p"]);
    expect(get("p").level).toBeGreaterThan(5);
    expect(get("p").cur_hp).toBeGreaterThan(10);
    expect(get("f").cur_hp).toBe(0);
  });
  it("박스 포켓몬은 레벨만 오르고 알림 목록에는 넣지 않는다", () => {
    add("p", 5, { party: 0 });
    add("b", 5, { box: 1 });
    expect(grantTimeExp(db, data, acc, 60 * 60_000).map((u) => u.id)).toEqual(["p"]);
    expect(get("b").level).toBeGreaterThan(5);
  });
  it("최대 레벨에서는 더 오르지 않는다", () => {
    add("m", 99, { party: 0 });
    grantTimeExp(db, data, acc, 60_000);
    expect(get("m")).toMatchObject({ level: 99, exp: 99 ** 3 });
  });
});

class Clk implements Clock {
  t = 1_000_000;
  now() { return this.t; }
  setTimeout() { return 1; }
  clearTimeout() {}
  setInterval() { return 2; }
  clearInterval() {}
}

describe("켜 둔 시간 정산", () => {
  it("일시정지·연결 종료 때 켜 둔 시간만큼 넘기고, 멈춰 있던 시간은 세지 않는다", () => {
    add("x", 5, { party: 0 });
    db.prepare(`INSERT INTO starter_offers (account_id, candidates, rerolls_used, created_at_ms, updated_at_ms, chosen_creature_id) VALUES (?, '[]', 0, 0, 0, 'x')`).run(acc);
    const got: number[] = [];
    const clk = new Clk();
    const timer = new BoxTimer(db, () => {}, clk, 20 * 60_000, (_id, ms) => got.push(ms));
    const ws = {} as WebSocket;
    timer.attach(acc, ws);
    clk.t += 3 * 60_000;
    timer.setPaused(acc, ws, true);
    clk.t += 10 * 60_000; // 멈춘 동안
    timer.setPaused(acc, ws, false);
    clk.t += 2 * 60_000;
    timer.detach(acc, ws);
    expect(got).toEqual([3 * 60_000, 2 * 60_000]);
  });
});
