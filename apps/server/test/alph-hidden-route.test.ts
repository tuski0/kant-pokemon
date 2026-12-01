import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LoadedGameData, LoadedMoveData, MoveInfo, SpeciesData } from "@kant/gamedata";
import type { LoginResponse } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const species: SpeciesData[] = Array.from({ length: 151 }, (_, i) => ({
  id: i + 1, nameKo: `종${i + 1}`, nameEn: `s${i + 1}`, generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const,
  evolvesFromId: null, evolutionChainId: i + 1, types: [1], baseStats: { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 }, abilities: { normal: [1], hidden: null },
}));
const natures = [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }];
const data = {
  source: { repo: "f", ref: "f", generatedAt: "t" }, species, experience: FAKE_EXPERIENCE, types: [{ id: 1, identifier: "t", nameKo: "노말" }],
  abilities: [{ id: 1, identifier: "a", nameKo: "특성" }], natures, starters: [], towns: [], townCandidates: {}, eggCandidates: [], review: [],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), natureById: new Map(natures.map((n) => [n.id, n])),
} as unknown as LoadedGameData;
const tackle: MoveInfo = {
  id: 1, identifier: "tackle", nameKo: "몸통박치기", typeId: 1, power: 40, pp: 35, accuracy: 100, priority: 0, damageClass: "physical", target: 10, metaCategory: 0,
  ailment: 0, ailmentChance: 0, flinchChance: 0, statChance: 0, drain: 0, healing: 0, critRate: 0, minHits: null, maxHits: null, statChanges: [],
};
const moves = {
  moves: [tackle],
  learnsets: Object.fromEntries(species.map((s) => [String(s.id), [[1, 1]]])),
  typeChart: {},
  baseExp: Object.fromEntries(species.map((s) => [String(s.id), 64])),
  moveById: new Map([[1, tackle]]),
} as unknown as LoadedMoveData;

let app: BuiltApp;
let dir: string;
afterEach(async () => {
  await app.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("알프 숨은 방 라우트(POST /alph/hidden/open, 줍기 재사용)", () => {
  it("퍼즐을 풀고 로프를 쓰면 열리고(한 번만 차감), 열린 방의 몬스터볼을 위치 보고 없이 한 번만 줍는다", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-hidden-"));
    fs.writeFileSync(path.join(dir, "world.json"), JSON.stringify({ collision: ["...."], maps: [], doors: [], pickups: [] }));
    const db = openDb(":memory:");
    runMigrations(db);
    app = buildApp(db, { wsAuthTimeoutMs: 1000, wsPingIntervalMs: 60_000, gameData: data, moveData: moves, fieldDir: dir });
    await createAccount(db, "alice", "password123", "player", 0);
    await app.ready();
    const lr = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse;
    const acc = lr.account.id;
    const call = (method: "GET" | "POST", url: string, payload?: object) => app.inject({ method, url, headers: { authorization: `Bearer ${lr.token}` }, ...(payload ? { payload } : {}) });
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0) ON CONFLICT(id) DO NOTHING`).run(acc);
    const rope = () => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = 'escape-rope'`).get(acc) as { qty: number } | undefined)?.qty ?? 0;

    expect((await call("GET", "/alph/puzzles")).json()).toEqual({ solved: [], opened: [] });
    expect((await call("POST", "/alph/hidden/open", { puzzle: "kabuto" })).json()).toEqual({ error: "not_solved" });
    expect((await call("POST", "/alph/hidden/open", { puzzle: "omanyte" })).statusCode).toBe(400);
    await call("POST", "/alph/puzzle/solve", { puzzle: "kabuto" });
    expect((await call("POST", "/alph/hidden/open", { puzzle: "kabuto" })).json()).toEqual({ error: "no_rope" });
    // 방을 열기 전에는 볼을 못 줍는다
    expect((await call("POST", "/pickup/take", { id: "alph-kabuto-hidden-1" })).json()).toEqual({ error: "not_opened" });
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'escape-rope', 2)`).run(acc);
    expect((await call("POST", "/alph/hidden/open", { puzzle: "kabuto" })).json()).toEqual({ solved: ["kabuto"], opened: ["kabuto"], used: "escape-rope" });
    expect(rope()).toBe(1);
    expect((await call("POST", "/alph/hidden/open", { puzzle: "kabuto" })).json()).toEqual({ solved: ["kabuto"], opened: ["kabuto"], used: null });
    expect(rope()).toBe(1); // 다시 보내도 로프를 또 쓰지 않는다
    expect((await call("GET", "/alph/puzzles")).json()).toEqual({ solved: ["kabuto"], opened: ["kabuto"] });
    // 줍기
    expect((await call("POST", "/pickup/take", { id: "alph-kabuto-hidden-4" })).json()).toEqual({ ok: true, item: "revive", nameKo: "기력의조각", qty: 1 });
    expect((await call("POST", "/pickup/take", { id: "alph-kabuto-hidden-4" })).json()).toEqual({ error: "already_taken" });
    expect((await call("GET", "/pickups")).json()).toEqual({ taken: ["alph-kabuto-hidden-4"] });
    expect((await call("POST", "/pickup/take", { id: "alph-aerodactyl-hidden-3" })).json()).toEqual({ error: "not_opened" });
  });
  it("동굴탈출로프를 상점에서 1,100회에 산다", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-hidden-"));
    const db = openDb(":memory:");
    runMigrations(db);
    app = buildApp(db, { wsAuthTimeoutMs: 1000, wsPingIntervalMs: 60_000, gameData: data, moveData: moves });
    await createAccount(db, "alice", "password123", "player", 0);
    await app.ready();
    const lr = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse;
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 3000, 0) ON CONFLICT(id) DO UPDATE SET input_balance = 3000`).run(lr.account.id);
    const buy = await app.inject({ method: "POST", url: "/shop/buy", headers: { authorization: `Bearer ${lr.token}` }, payload: { item: "escape-rope", qty: 2, requestId: "r1" } });
    expect(buy.statusCode).toBe(200);
    const shop = buy.json() as { balance: number; items: { id: string; count: number; cat: string }[] };
    expect(shop.balance).toBe(800);
    expect(shop.items.find((i) => i.id === "escape-rope")).toMatchObject({ count: 2, cat: "tool" });
  });
});
