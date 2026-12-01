import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { LoadedGameData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { insertCreature, toCreature } from "../src/starter.js";
import { formLabel, isValidForm, spriteKey, unownRange } from "@kant/shared";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const base = { generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const, evolutionChainId: 1, types: [1], abilities: { normal: [1], hidden: null } };
const stats = { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 };
const species = [{ ...base, id: 201, nameKo: "안농", nameEn: "unown", evolvesFromId: null, baseStats: stats, dex: { genus: "심볼포켓몬", heightDm: 5, weightHg: 50, flavor: "설명" } }, { ...base, id: 1, nameKo: "하나", nameEn: "a", evolvesFromId: null, baseStats: stats, dex: { genus: "씨앗포켓몬", heightDm: 7, weightHg: 69, flavor: "설명" } }];
const data = {
  species, experience: FAKE_EXPERIENCE, types: [{ id: 1, identifier: "t", nameKo: "노말" }], abilities: [{ id: 1, identifier: "a", nameKo: "특성" }],
  natures: [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), natureById: new Map([[1, { id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }]]),
} as unknown as LoadedGameData;

const rng = () => 0; // 이로치 여부는 인자로 false 를 넘긴다

let db: ReturnType<typeof openDb>;
let acc: string;
beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});
const row = (id: string) => db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as never;


describe("모양(안농 글자) 공용 규칙", () => {
  it("안농만 a~z·exclamation·question 모양을 가진다", () => {
    expect(isValidForm(201, "b")).toBe(true);
    expect(isValidForm(201, "question")).toBe(true);
    expect(isValidForm(201, "B")).toBe(false);
    expect(isValidForm(201, "zz")).toBe(false);
    expect(isValidForm(1, "b")).toBe(false);
  });
  it("그림 이름과 화면 글자", () => {
    expect(spriteKey(201, "k")).toBe("201-k");
    expect(spriteKey(201, null)).toBe("201");
    expect(spriteKey(1, "k")).toBe("1"); // 다른 종의 모양은 무시
    expect(formLabel("k")).toBe("K");
    expect(formLabel("exclamation")).toBe("!");
    expect(formLabel("question")).toBe("?");
    expect(unownRange("a", "j")).toEqual([..."abcdefghij"]);
  });
});

describe("모양 저장(마이그레이션 35)", () => {
  it("안농은 정한 모양이 저장되어 개체에 실린다", () => {
    const id = insertCreature(db, data, acc, 201, "wild", rng, 10, 5, false, "k");
    expect(toCreature(data, row(id)).form).toBe("k");
  });
  it("다른 종이나 틀린 모양은 저장하지 않는다(기본 모양)", () => {
    const a = insertCreature(db, data, acc, 1, "wild", rng, 10, 5, false, "k");
    const b = insertCreature(db, data, acc, 201, "wild", rng, 10, 5, false, "nope");
    const c = insertCreature(db, data, acc, 201, "wild", rng, 10, 5);
    expect(toCreature(data, row(a)).form).toBeUndefined();
    expect(toCreature(data, row(b)).form).toBeUndefined();
    expect(toCreature(data, row(c)).form).toBeUndefined();
  });
});

describe("모양 그림 경로", () => {
  it("201-k 그림이 있으면 그것을, 없으면 같은 종 기본 그림을 보낸다. 이로치는 글자 모양을 색보다 먼저 맞춘다", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-form-"));
    const icons = fs.mkdtempSync(path.join(os.tmpdir(), "kant-form-icons-"));
    for (const sub of ["shiny", "animated", "animated/back", "back"]) fs.mkdirSync(path.join(dir, sub), { recursive: true });
    fs.writeFileSync(path.join(dir, "201.png"), "a");
    fs.writeFileSync(path.join(dir, "201-k.png"), "k");
    fs.writeFileSync(path.join(dir, "shiny", "201.png"), "shinyA");
    fs.writeFileSync(path.join(dir, "back", "201-k.png"), "backK");
    fs.writeFileSync(path.join(dir, "animated", "201-k.gif"), "gifK");
    fs.writeFileSync(path.join(dir, "animated", "back", "201.gif"), "gifBackA");
    fs.writeFileSync(path.join(icons, "201-k.png"), "iconK");
    const app = buildApp(db, { gameData: data, spritesDir: dir, iconsDir: icons });
    const get = (u: string) => app.inject({ method: "GET", url: u });
    expect((await get("/sprites/201-k.png")).body).toBe("k");
    expect((await get("/sprites/201-b.png")).body).toBe("a"); // 없는 글자 그림은 기본 그림
    expect((await get("/sprites/back/201-k.png")).body).toBe("backK");
    expect((await get("/sprites/animated/201-k.gif")).body).toBe("gifK");
    expect((await get("/sprites/animated/back/201-k.gif")).body).toBe("gifBackA");
    expect((await get("/sprites/icons/201-k.png")).body).toBe("iconK");
    expect((await get("/sprites/shiny/201-k.png")).body).toBe("k"); // 이로치 K 가 없으면 일반 K(이로치 A 보다 먼저)
    expect((await get("/sprites/shiny/201.png")).body).toBe("shinyA");
    expect((await get("/sprites/1-k.png")).statusCode).toBe(404); // 모양 없는 종
    expect((await get("/sprites/201-zz.png")).statusCode).toBe(404);
  });
});
