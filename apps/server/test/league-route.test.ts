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

const species: SpeciesData[] = Array.from({ length: 649 }, (_, i) => ({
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
afterEach(async () => {
  await app.close();
});

describe("포켓몬리그 라우트: POST /trainer/start, GET /trainers, 필드 위치 메시지로 이탈", () => {
  it("순서를 어기면 409 order_required, 일목을 시작하면 도전 중, 필드 위치(리그 밖)를 보내면 도전이 끝난다", async () => {
    const db = openDb(":memory:");
    runMigrations(db);
    app = buildApp(db, { wsAuthTimeoutMs: 1000, wsPingIntervalMs: 60_000, gameData: data, moveData: moves });
    await createAccount(db, "alice", "password123", "player", 0);
    await app.ready();
    const lr = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse;
    const acc = lr.account.id;
    const ws = await app.injectWS("/ws");
    const got: { type: string }[] = [];
    ws.on("message", (d: Buffer) => got.push(JSON.parse(d.toString())));
    ws.send(JSON.stringify({ type: "auth", token: lr.token }));
    for (let i = 0; i < 300 && !got.some((m) => m.type === "ready"); i++) await new Promise((r) => setTimeout(r, 10));
    const call = (method: "POST" | "GET", url: string, payload?: object) => app.inject({ method, url, headers: { authorization: `Bearer ${lr.token}` }, ...(payload ? { payload } : {}) });
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0) ON CONFLICT(id) DO NOTHING`).run(acc);
    db.prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
       VALUES ('c1', ?, 7, 50, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, 0)`,
    ).run(acc, FAKE_EXPERIENCE["medium-fast"][49]);
    const step = () => (db.prepare(`SELECT step FROM league_runs WHERE account_id = ?`).get(acc) as { step: number } | undefined)?.step ?? null;

    const skip = await call("POST", "/trainer/start", { trainerId: "league-koga" });
    expect([skip.statusCode, skip.json()]).toEqual([409, { error: "order_required", needs: "league-will" }]);
    expect(step()).toBeNull();
    const ok = await call("POST", "/trainer/start", { trainerId: "league-will" });
    expect(ok.statusCode).toBe(200);
    expect(step()).toBe(0);
    expect((ok.json() as { battle: { trainer: { id: string; total: number } } }).battle.trainer).toMatchObject({ id: "league-will", total: 5 });
    expect((await call("GET", "/trainers")).json()).toMatchObject({ defeated: [] });
    // 건물 안(실내)에서는 위치 메시지가 없다. 밖(필드)으로 나가 위치가 오면 연전이 끝난다.
    db.prepare(`DELETE FROM wild_battles WHERE account_id = ?`).run(acc);
    ws.send(JSON.stringify({ type: "pos", x: 5, y: 5, dir: "down", mode: "walk", ms: 0 }));
    for (let i = 0; i < 100 && step() !== null; i++) await new Promise((r) => setTimeout(r, 10));
    expect(step()).toBeNull();
    ws.close();
  });
});

describe("명예의 전당 라우트: GET /hall, POST /hall/finish", () => {
  it("로그인 전엔 401, 다른 계정이 만든 기록도 읽을 수 있고(보상은 본인만), finish 는 우승한 도전만 끝낸다", async () => {
    const db = openDb(":memory:");
    runMigrations(db);
    app = buildApp(db, { wsAuthTimeoutMs: 1000, wsPingIntervalMs: 60_000, gameData: data, moveData: moves });
    await createAccount(db, "alice", "password123", "player", 0);
    await createAccount(db, "bob", "password123", "player", 0);
    await app.ready();
    const login = async (loginId: string) => (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId, password: "password123" } })).json() as LoginResponse;
    const a = await login("alice");
    const b = await login("bob");
    const call = (t: LoginResponse, method: "POST" | "GET", url: string) => app.inject({ method, url, headers: { authorization: `Bearer ${t.token}` } });
    expect((await app.inject({ method: "GET", url: "/hall" })).statusCode).toBe(401);
    expect((await call(b, "GET", "/hall")).json()).toEqual({ entries: [] });
    // alice 의 우승 한 줄(규칙 자체는 league.test.ts 가 시험한다)
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0) ON CONFLICT(id) DO NOTHING`).run(a.account.id);
    db.prepare(`INSERT INTO league_runs (account_id, step, started_at_ms) VALUES (?, 5, 0)`).run(a.account.id);
    db.prepare(`INSERT INTO league_clears (account_id, cleared_at_ms, party_json, reward_input, reward_item) VALUES (?, 5000, ?, 20000, 'master-ball')`).run(a.account.id, JSON.stringify([{ speciesId: 7, level: 90 }]));
    const seen = (await call(b, "GET", "/hall")).json() as { entries: { name: string; mine: boolean; party: { nameKo: string; level: number }[]; reward?: unknown }[] };
    expect(seen.entries).toHaveLength(1);
    expect(seen.entries[0]).toMatchObject({ name: "alice", mine: false, party: [{ nameKo: "종7", level: 90 }] });
    expect(seen.entries[0]!.reward).toBeUndefined();
    expect(((await call(a, "GET", "/hall")).json() as { entries: { reward?: unknown }[] }).entries[0]!.reward).toBeDefined();
    // finish: 챔피언까지 이긴 도전(step 5)만 끝난다
    expect((await call(b, "POST", "/hall/finish")).statusCode).toBe(200);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM league_runs`).get()).toEqual({ n: 1 });
    expect((await call(a, "POST", "/hall/finish")).statusCode).toBe(200);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM league_runs`).get()).toEqual({ n: 0 });
  });
});

