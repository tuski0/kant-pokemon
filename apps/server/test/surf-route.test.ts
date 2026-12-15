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
import { seaTable } from "../src/wild.js";

// 바다 표는 실제 시각의 시간대(아침·밤)에 따라 종이 더해진다. 시험이 언제 돌든 맞도록 세 시간대 표를 합쳐 본다.
const anyPeriodSea = (section: number) => (["morning", "day", "night"] as const).flatMap((p) => seaTable(section, p) ?? []);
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

describe("파도타기 라우트: POST /field-move surf, POST /wild/start sea", () => {
  it("올라타기 전·내린 뒤에는 바다 야생을 못 만나고, 올라탄 뒤 물 칸에서는 ④ 바다 표의 종을 만난다", async () => {
    // 한 줄: 땅 2칸(x0,1) 뒤 물 4칸(x2~5)
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-surf-"));
    fs.writeFileSync(path.join(dir, "world.json"), JSON.stringify({ collision: ["..~~~~", "######"], maps: [], doors: [] }));
    const db = openDb(":memory:");
    runMigrations(db);
    app = buildApp(db, { wsAuthTimeoutMs: 1000, wsPingIntervalMs: 60_000, gameData: data, moveData: moves, fieldDir: dir });
    await createAccount(db, "alice", "password123", "player", 0);
    await app.ready();
    const lr = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse;
    const acc = lr.account.id;
    const connect = async () => {
      const socket = await app.injectWS("/ws");
      const got: { type: string }[] = [];
      socket.on("message", (d: Buffer) => got.push(JSON.parse(d.toString())));
      socket.send(JSON.stringify({ type: "auth", token: lr.token }));
      for (let i = 0; i < 300 && !got.some((m) => m.type === "ready"); i++) await new Promise((r) => setTimeout(r, 10));
      expect(app.wsRegistry.isConnected(acc)).toBe(true);
      return socket;
    };
    let ws = await connect();
    const call = (method: "POST", url: string, payload: object) => app.inject({ method, url, headers: { authorization: `Bearer ${lr.token}` }, payload });
    const pos = async (x: number, dir = "right", mode = "surf", ms = 223) => {
      ws.send(JSON.stringify({ type: "pos", x, y: 0, dir, mode, ms }));
      await new Promise((r) => setTimeout(r, 40));
    };
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0) ON CONFLICT(id) DO NOTHING`).run(acc);
    db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'boulder', 0)`).run(acc);
    db.prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
       VALUES ('c1', ?, 7, 50, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, 0, ?)`,
    ).run(acc, FAKE_EXPERIENCE["medium-fast"][49], JSON.stringify([{ moveId: FIELD_MOVE_IDS.surf, pp: 15, maxPp: 15 }, { moveId: 1, pp: 35, maxPp: 35 }]));

    await pos(1, "right", "walk", 0); // 땅 끝
    expect((await call("POST", "/wild/start", { section: 4, sea: true })).json()).toEqual({ error: "not_surfing" });
    expect((await call("POST", "/field-move", { move: "surf", x: 1, y: 0 })).json()).toEqual({ error: "not_water" });
    expect((await call("POST", "/field-move", { move: "surf", x: 5, y: 0 })).json()).toEqual({ error: "too_far" });
    expect((await call("POST", "/field-move", { move: "surf", x: 2, y: 0 })).json()).toEqual({ ok: true, byNameKo: "종7" });
    // 물 위로 나가기 전(아직 땅 칸 위치)에는 바다 만남이 안 된다
    expect((await call("POST", "/wild/start", { section: 4, sea: true })).json()).toEqual({ error: "not_surfing" });
    await pos(2);
    // 실제 연결이 갑자기 끊기는 경우를 재현한다. 주입 소켓의 정상 종료 핸드셰이크에는 의존하지 않는다.
    ws.terminate();
    for (let i = 0; i < 300 && app.wsRegistry.isConnected(acc); i++) await new Promise((r) => setTimeout(r, 10));
    expect(app.wsRegistry.isConnected(acc)).toBe(false);
    ws = await connect();
    await pos(2, "right", "surf", 0); // 기존 소켓의 마지막 위치 자동 재전송
    await pos(3);
    const r = await call("POST", "/wild/start", { section: 4, sea: true });
    expect(r.statusCode).toBe(200);
    const enemy = (r.json() as { battle: { enemy: { speciesId: number; level: number } } }).battle.enemy;
    expect(anyPeriodSea(4).some((e) => e.id === enemy.speciesId && enemy.level >= e.min && enemy.level <= e.max)).toBe(true);
    // 땅을 밟으면 내린다
    db.prepare(`DELETE FROM wild_battles WHERE account_id = ?`).run(acc);
    await pos(2, "left");
    await pos(1, "left");
    expect((await call("POST", "/wild/start", { section: 4, sea: true })).json()).toEqual({ error: "not_surfing" });
    ws.close();
  });
});
