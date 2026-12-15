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
import { ROCK_ENCOUNTER } from "../src/rockSmash.js";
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

describe("바위깨기·줍기 라우트", () => {
  it("줍기: 가까이서 한 번만, 바위깨기: 약 30% 로 꼬마돌이 튀어나오고 표 없이는 시작할 수 없다", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-rock-"));
    fs.writeFileSync(
      path.join(dir, "world.json"),
      JSON.stringify({ collision: ["......", "######"], maps: [], doors: [], pickups: [{ id: "alph-potion", item: "potion", qty: 1, x: 4, y: 0 }] }),
    );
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
    const call = (method: "GET" | "POST", url: string, payload?: object) => app.inject({ method, url, headers: { authorization: `Bearer ${lr.token}` }, ...(payload ? { payload } : {}) });
    const pos = async (x: number) => {
      ws.send(JSON.stringify({ type: "pos", x, y: 0, dir: "right", mode: "walk", ms: 0 }));
      await new Promise((r) => setTimeout(r, 40));
    };
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0) ON CONFLICT(id) DO NOTHING`).run(acc);
    db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'zephyr', 0)`).run(acc);
    db.prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
       VALUES ('c1', ?, 7, 50, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, 0, ?)`,
    ).run(acc, FAKE_EXPERIENCE["medium-fast"][49], JSON.stringify([{ moveId: FIELD_MOVE_IDS.rock, pp: 15, maxPp: 15 }, { moveId: 1, pp: 35, maxPp: 35 }]));

    // 줍기
    await pos(0);
    expect((await call("GET", "/pickups")).json()).toEqual({ taken: [] });
    expect((await call("POST", "/pickup/take", { id: "alph-potion" })).json()).toEqual({ error: "too_far" });
    await pos(1);
    await pos(2);
    await pos(3);
    expect((await call("POST", "/pickup/take", { id: "alph-potion" })).json()).toEqual({ ok: true, item: "potion", nameKo: "상처약", qty: 1 });
    expect((await call("POST", "/pickup/take", { id: "alph-potion" })).json()).toEqual({ error: "already_taken" });
    expect((await call("GET", "/pickups")).json()).toEqual({ taken: ["alph-potion"] });
    expect((await call("POST", "/pickup/take", { id: "nope" })).json()).toEqual({ error: "not_found" });

    // 바위깨기: 표 없이 전투를 시작할 수 없다
    expect((await call("POST", "/wild/start", { section: 9, rock: true })).json()).toEqual({ error: "no_rock_encounter" });
    let hit = false;
    for (let i = 0; i < 200 && !hit; i++) {
      const r = await call("POST", "/field-move", { move: "rock" });
      expect(r.statusCode).toBe(200);
      const j = r.json() as { ok: true; byNameKo: string; encounter?: boolean };
      expect(j.byNameKo).toBe("종7");
      expect(typeof j.encounter).toBe("boolean");
      hit = j.encounter === true;
    }
    expect(hit).toBe(true);
    const r = await call("POST", "/wild/start", { section: 9, rock: true });
    expect(r.statusCode).toBe(200);
    const enemy = (r.json() as { battle: { enemy: { speciesId: number; level: number } } }).battle.enemy;
    expect(enemy.speciesId).toBe(ROCK_ENCOUNTER.id);
    expect(enemy.level).toBeGreaterThanOrEqual(ROCK_ENCOUNTER.min);
    expect(enemy.level).toBeLessThanOrEqual(ROCK_ENCOUNTER.max);
    // 표는 한 번만(전투가 끝나도 새로 부수어 굴려야 한다)
    db.prepare(`DELETE FROM wild_battles WHERE account_id = ?`).run(acc);
    expect((await call("POST", "/wild/start", { section: 9, rock: true })).json()).toEqual({ error: "no_rock_encounter" });
    ws.close();
  });
});
