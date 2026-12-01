import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { LoadedGameData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { getDex } from "../src/dex.js";
import { SHINY_ONE_IN, insertCreature, rollShiny, toCreature } from "../src/starter.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const base = { generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const, evolutionChainId: 1, types: [1], abilities: { normal: [1], hidden: null } };
const stats = { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 };
const species = [{ ...base, id: 1, nameKo: "하나", nameEn: "a", evolvesFromId: null, baseStats: stats, dex: { genus: "씨앗포켓몬", heightDm: 7, weightHg: 69, flavor: "설명" } }];
const data = {
  species, experience: FAKE_EXPERIENCE, types: [{ id: 1, identifier: "t", nameKo: "노말" }], abilities: [{ id: 1, identifier: "a", nameKo: "특성" }],
  natures: [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), natureById: new Map([[1, { id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }]]),
} as unknown as LoadedGameData;

// 이로치 추첨만 바꾸는 가짜 난수: 100 칸짜리 추첨에서 shinyDraw 를 돌려주고, 나머지는 0.
const rngWith = (shinyDraw: number) => (n: number) => (n === SHINY_ONE_IN ? shinyDraw : 0);

let db: ReturnType<typeof openDb>;
let acc: string;
beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});
const row = (id: string) => db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as never;

describe("이로치 (3%, 획득 순간 서버가 한 번 추첨)", () => {
  it("확률은 100 칸 중 0 이 나올 때만", () => {
    expect(rollShiny(rngWith(0))).toBe(true);
    expect(rollShiny(rngWith(2))).toBe(true);
    expect(rollShiny(rngWith(3))).toBe(false);
    expect(rollShiny(rngWith(99))).toBe(false);
  });
  it("새 개체에 저장되고 도감에는 일반과 별도 칸으로 기록된다", () => {
    const id = insertCreature(db, data, acc, 1, "box", rngWith(0), 10, 5);
    expect(toCreature(data, row(id)).shiny).toBe(true);
    const dex = getDex(db, data, acc);
    expect(dex.shinyCaught).toBe(1);
    expect(dex.entries[0]!.shinyCaught).toBe(true);
    expect(dex.entries[0]!.status).toBe("caught");
  });
  it("일반 개체는 이로치가 아니고 도감 이로치 칸은 비어 있다. 이미 가진 종이어도 다음 이로치가 나오면 칸이 채워진다", () => {
    const a = insertCreature(db, data, acc, 1, "box", rngWith(5), 10, 5);
    expect(toCreature(data, row(a)).shiny).toBeUndefined();
    expect(getDex(db, data, acc).shinyCaught).toBe(0);
    const b = insertCreature(db, data, acc, 1, "wild", rngWith(0), 20, 5);
    expect(toCreature(data, row(b)).shiny).toBe(true);
    expect(getDex(db, data, acc).shinyCaught).toBe(1);
    insertCreature(db, data, acc, 1, "box", rngWith(5), 30, 5); // 일반을 더 잡아도 이로치 칸은 유지
    expect(getDex(db, data, acc).shinyCaught).toBe(1);
  });
  it("포획은 야생 상대의 이로치 값을 그대로 넘긴다(다시 추첨하지 않는다)", () => {
    const s = insertCreature(db, data, acc, 1, "wild", rngWith(0), 10, 5, true);
    const n = insertCreature(db, data, acc, 1, "wild", rngWith(0), 11, 5, false);
    expect(toCreature(data, row(s)).shiny).toBe(true);
    expect(toCreature(data, row(n)).shiny).toBeUndefined();
  });
  it("이전에 얻은 개체(마이그레이션 29 이전 행)는 일반이다", () => {
    const id = insertCreature(db, data, acc, 1, "box", rngWith(5), 10, 5);
    expect((db.prepare(`SELECT shiny FROM creatures WHERE id = ?`).get(id) as { shiny: number }).shiny).toBe(0);
  });
});

describe("이로치 그림 경로 /sprites/shiny/*", () => {
  it("이로치 파일이 있으면 그것을, 없으면 기본 그림을 보내고, 이상한 경로는 404", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-shiny-"));
    for (const sub of ["shiny", "shiny/animated", "animated", "back"]) fs.mkdirSync(path.join(dir, sub), { recursive: true });
    fs.writeFileSync(path.join(dir, "1.png"), "normal1");
    fs.writeFileSync(path.join(dir, "shiny", "1.png"), "shiny1");
    fs.writeFileSync(path.join(dir, "back", "1.png"), "normalback1");
    fs.writeFileSync(path.join(dir, "animated", "1.gif"), "normalgif1");
    const app = buildApp(db, { gameData: data, spritesDir: dir });
    const get = (u: string) => app.inject({ method: "GET", url: u });
    expect((await get("/sprites/shiny/1.png")).body).toBe("shiny1");
    expect((await get("/sprites/shiny/back/1.png")).body).toBe("normalback1"); // 이로치 뒷모습이 없으면 기본 뒷모습
    expect((await get("/sprites/shiny/animated/1.gif")).body).toBe("normalgif1");
    expect((await get("/sprites/shiny/animated/1.png")).statusCode).toBe(404);
    expect((await get("/sprites/shiny/%2e%2e%2f1.png")).statusCode).toBe(404);
    expect((await get("/sprites/shiny/2000.png")).statusCode).toBe(404);
  });
});
