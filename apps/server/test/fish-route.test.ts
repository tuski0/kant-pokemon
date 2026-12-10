import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LoadedGameData, LoadedMoveData, MoveInfo, SpeciesData } from "@kant/gamedata";
import type { LoginResponse } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { FIELD_MOVE_IDS } from "../src/fieldMove.js";
import { fishingTable } from "../src/wild.js";

// 낚시 표는 실제 시각의 시간대(아침·밤)에 따라 종이 더해진다. 시험이 언제 돌든 맞도록 세 시간대 표를 합쳐 본다.
const anyPeriod = (section: string) => (["morning", "day", "night"] as const).flatMap((p) => fishingTable(section, p) ?? []);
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
let dir: string;
afterEach(async () => {
  await app.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("낚시 라우트: POST /wild/fish", () => {
  it("낚싯대가 있고 물가에서 물 칸을 바라볼 때만 시작하고, 구간별 낚시 표의 종이 나온다", async () => {
    // 한 줄: 땅 2칸(x0,1) 뒤 물 4칸(x2~5)
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-fish-"));
    fs.writeFileSync(path.join(dir, "world.json"), JSON.stringify({ collision: ["..~~~~", "######"], maps: [], doors: [] }));
    const db = openDb(":memory:");
    runMigrations(db);
    app = buildApp(db, { wsAuthTimeoutMs: 1000, wsPingIntervalMs: 60_000, gameData: data, moveData: moves, fieldDir: dir });
    await createAccount(db, "alice", "password123", "player", 0);
    await app.ready();
    const lr = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse;
    const acc = lr.account.id;
    const ws = await app.injectWS("/ws");
    const got: { type: string }[] = [];
    ws.on("message", (d: Buffer) => got.push(JSON.parse(d.toString())));
    ws.send(JSON.stringify({ type: "auth", token: lr.token }));
    for (let i = 0; i < 300 && !got.some((m) => m.type === "ready"); i++) await new Promise((r) => setTimeout(r, 10));
    const call = (url: string, payload: object) => app.inject({ method: "POST", url, headers: { authorization: `Bearer ${lr.token}` }, payload });
    const pos = async (x: number) => {
      ws.send(JSON.stringify({ type: "pos", x, y: 0, dir: "right", mode: "walk", ms: 0 }));
      await new Promise((r) => setTimeout(r, 40));
    };
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 5000, 0) ON CONFLICT(id) DO NOTHING`).run(acc);
    db.prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
       VALUES ('c1', ?, 7, 50, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, 0, ?)`,
    ).run(acc, FAKE_EXPERIENCE["medium-fast"][49], JSON.stringify([{ moveId: 1, pp: 35, maxPp: 35 }]));
    await pos(1);

    // 낚싯대가 없으면 못 한다
    expect((await call("/wild/fish", { section: "none", x: 2, y: 0 })).json()).toEqual({ error: "no_rod" });
    // 상점에서 산다(입력 2,000회)
    expect((await call("/shop/buy", { item: "fishing-rod" })).statusCode).toBe(200);
    expect((db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(acc) as { b: number }).b).toBe(3000);
    // 물이 아닌 칸·너무 먼 칸·잘못된 대상
    expect((await call("/wild/fish", { section: "none", x: 1, y: 0 })).json()).toEqual({ error: "not_water" });
    expect((await call("/wild/fish", { section: "none", x: 5, y: 0 })).json()).toEqual({ error: "too_far" });
    expect((await call("/wild/fish", { section: "none" })).json()).toEqual({ error: "invalid_target" });
    // 낚시 표가 없는 구간(풀숲만 있는 ①)
    expect((await call("/wild/fish", { section: "1", x: 2, y: 0 })).json()).toEqual({ error: "nothing_here" });
    // 정상: 광장·마을 표
    const r = await call("/wild/fish", { section: "none", x: 2, y: 0 });
    expect(r.statusCode).toBe(200);
    const enemy = (r.json() as { battle: { enemy: { speciesId: number; level: number } } }).battle.enemy;
    expect(anyPeriod("none").some((e) => e.id === enemy.speciesId && enemy.level >= e.min && enemy.level <= e.max)).toBe(true);
    // 전투 중에는 다시 못 건다
    expect((await call("/wild/fish", { section: "none", x: 2, y: 0 })).json()).toMatchObject({ error: "battle_active" });
    // ④ 는 바다 표를 그대로 쓴다
    db.prepare(`DELETE FROM wild_battles WHERE account_id = ?`).run(acc);
    await new Promise((r2) => setTimeout(r2, 3100)); // 만남 간격
    const r4 = await call("/wild/fish", { section: "4", x: 2, y: 0 });
    expect(r4.statusCode).toBe(200);
    const e4 = (r4.json() as { battle: { enemy: { speciesId: number } } }).battle.enemy;
    expect(anyPeriod("4").some((e) => e.id === e4.speciesId)).toBe(true);
    ws.close();
  }, 15_000);
});
