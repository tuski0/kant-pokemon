import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LoadedGameData, LoadedMoveData, MoveInfo, SpeciesData } from "@kant/gamedata";
import type { LoginResponse } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { buildRoster } from "../src/roster.js";
import { redWin } from "../src/red.js";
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

describe("이스터에그 ② 레드", () => {
  it("우승 전엔 안 보이고 시작도 거절(403), 우승 뒤엔 보이고 시작되며 팀은 6마리 고정·이겨도 시작 가능, 기록은 횟수만 늘고 보상 없음, 칭호가 /hall·roster 에 실린다", async () => {
    const db = openDb(":memory:");
    runMigrations(db);
    app = buildApp(db, { wsAuthTimeoutMs: 1000, wsPingIntervalMs: 60_000, gameData: data, moveData: moves });
    await createAccount(db, "alice", "password123", "player", 0);
    await createAccount(db, "bob", "password123", "player", 0);
    await app.ready();
    const login = async (loginId: string) => (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId, password: "password123" } })).json() as LoginResponse;
    const a = await login("alice");
    const b = await login("bob");
    const call = (t: LoginResponse, method: "POST" | "GET", url: string, payload?: object) => app.inject({ method, url, headers: { authorization: `Bearer ${t.token}` }, ...(payload ? { payload } : {}) });
    for (const t of [a, b]) {
      db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0) ON CONFLICT(id) DO NOTHING`).run(t.account.id);
      db.prepare(
        `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
         VALUES (?, ?, 7, 50, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, 0)`,
      ).run(`c-${t.account.id}`, t.account.id, FAKE_EXPERIENCE["medium-fast"][49]);
    }
    // 우승 전: 안 보이고(redOpen false), 시작은 403
    expect(((await call(a, "GET", "/trainers")).json() as { redOpen: boolean }).redOpen).toBe(false);
    const no = await call(a, "POST", "/trainer/start", { trainerId: "red" });
    expect([no.statusCode, no.json()]).toEqual([403, { error: "not_unlocked" }]);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM wild_battles`).get()).toEqual({ n: 0 });
    // alice 우승 한 줄
    db.prepare(`INSERT INTO league_clears (account_id, cleared_at_ms, party_json, reward_input, reward_item) VALUES (?, 5000, '[]', 0, NULL)`).run(a.account.id);
    expect(((await call(a, "GET", "/trainers")).json() as { redOpen: boolean }).redOpen).toBe(true);
    expect(((await call(b, "GET", "/trainers")).json() as { redOpen: boolean }).redOpen).toBe(false);
    const ok = await call(a, "POST", "/trainer/start", { trainerId: "red" });
    expect(ok.statusCode).toBe(200);
    expect((ok.json() as { battle: { trainer: { id: string; total: number } } }).battle.trainer).toMatchObject({ id: "red", total: 6 });
    // 리그 도전 기록은 건드리지 않는다
    expect(db.prepare(`SELECT COUNT(*) AS n FROM league_runs`).get()).toEqual({ n: 0 });
    // 승리 기록: 처음 시각·횟수, 보상 없음(입력·가방 그대로), 몇 번이든 기록
    const inputBefore = db.prepare(`SELECT input_balance AS n FROM players WHERE id = ?`).get(a.account.id);
    redWin(db, a.account.id, 100);
    redWin(db, a.account.id, 200);
    expect(db.prepare(`SELECT first_at_ms, last_at_ms, wins FROM red_defeats WHERE account_id = ?`).get(a.account.id)).toEqual({ first_at_ms: 100, last_at_ms: 200, wins: 2 });
    expect(db.prepare(`SELECT input_balance AS n FROM players WHERE id = ?`).get(a.account.id)).toEqual(inputBefore);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM player_bag WHERE account_id = ?`).get(a.account.id)).toEqual({ n: 0 });
    // 이겨도 trainer_defeats 에 없다 → 다시 싸울 수 있다(진행 중 전투만 치우고 재시작)
    expect(db.prepare(`SELECT COUNT(*) AS n FROM trainer_defeats`).get()).toEqual({ n: 0 });
    db.prepare(`DELETE FROM wild_battles`).run();
    expect((await call(a, "POST", "/trainer/start", { trainerId: "red" })).statusCode).toBe(200);
    // 칭호: /hall 과 roster
    const hall = (await call(b, "GET", "/hall")).json() as { entries: { name: string; redBeaten?: boolean }[] };
    expect(hall.entries[0]).toMatchObject({ name: "alice", redBeaten: true });
    for (const t of [a, b]) db.prepare(`UPDATE players SET representative_creature_id = ? WHERE id = ?`).run(`c-${t.account.id}`, t.account.id);
    expect(buildRoster(db, [a.account.id, b.account.id]).map((p) => [p.name, p.redBeaten ?? false])).toEqual([["alice", true], ["bob", false]]);
  });
});

