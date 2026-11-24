import { MAX_STARTER_REROLLS } from "@kant/shared";
import fs from "node:fs";
import { FAKE_EXPERIENCE } from "./fake-experience.js";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, SpeciesData } from "@kant/gamedata";
import type { Candidate, Creature, CreaturesResponse, LoginResponse, StarterResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { chooseStarter, rollAbility } from "../src/starter.js";

// 가짜 데이터: 종 27개(스타팅)와 성격 25개. 실제 이름·데이터는 쓰지 않는다.
function fakeData(): LoadedGameData {
  const species: SpeciesData[] = Array.from({ length: 27 }, (_, i) => ({
    id: i + 1,
    nameKo: `가짜종${i + 1}`,
    nameEn: `fake${i + 1}`,
    generation: Math.floor(i / 3) + 1,
    isLegendary: false,
    isMythical: false,

    growth: "medium-fast" as const,
    evolvesFromId: null,
    evolutionChainId: i + 1,
    types: [1 + (i % 2)],
    baseStats: { hp: 1, atk: 1, def: 1, spa: 1, spd: 1, spe: 1 },
    abilities: { normal: [1, 2], hidden: i % 3 === 0 ? 3 : null },
  }));
  const types = [1, 2].map((id) => ({ id, identifier: `t${id}`, nameKo: `가짜타입${id}` }));
  const abilities = [1, 2, 3].map((id) => ({ id, identifier: `a${id}`, nameKo: `가짜특성${id}` }));
  const natures = Array.from({ length: 25 }, (_, i) => ({
    id: i + 1,
    identifier: `n${i + 1}`,
    nameKo: `가짜성격${i + 1}`,
    increasedStat: null,
    decreasedStat: null,
  }));
  const starters = Array.from({ length: 9 }, (_, g) => [g * 3 + 1, g * 3 + 2, g * 3 + 3] as [number, number, number]);
  return {
    source: { repo: "fake", ref: "fake", generatedAt: "2026-01-01" },
    species,

    experience: FAKE_EXPERIENCE,

    types,
    abilities,
    natures,
    starters,
    towns: Array.from({ length: 9 }, (_, g) => ({ generation: g + 1, identifier: `town${g + 1}`, nameKo: `가짜마을${g + 1}` })),
    townCandidates: {},
    eggCandidates: [],
    review: [],
    speciesById: new Map(species.map((s) => [s.id, s])),
    typeById: new Map(types.map((x) => [x.id, x])),
    abilityById: new Map(abilities.map((x) => [x.id, x])),
    natureById: new Map(natures.map((x) => [x.id, x])),
  };
}

let db: ReturnType<typeof openDb>;
let data: LoadedGameData;
let spritesDir: string;
const auth = (t: string) => ({ authorization: `Bearer ${t}` });

beforeEach(() => {
  db = openDb(":memory:");
  runMigrations(db);
  data = fakeData();
  spritesDir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-sprites-"));
  fs.writeFileSync(path.join(spritesDir, "1.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
});

const setup = async (opts: Parameters<typeof buildApp>[1] = {}, role: "player" | "admin" = "player", loginId = "alice") => {
  const app = buildApp(db, { gameData: data, spritesDir, ...opts });
  await createAccount(db, loginId, "password123", role);
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer, trainer_name, trainer_name_key) SELECT id, 0, 0, 'lucas', login_id, lower(login_id) FROM accounts WHERE login_id = ? ON CONFLICT(id) DO UPDATE SET trainer = 'lucas', trainer_name = excluded.trainer_name, trainer_name_key = excluded.trainer_name_key`).run(loginId);
  const res = await app.inject({ method: "POST", url: "/auth/login", payload: { loginId, password: "password123" } });
  return { app, token: (res.json() as LoginResponse).token };
};
type App = Awaited<ReturnType<typeof setup>>["app"];
const get = (app: App, url: string, t: string) => app.inject({ method: "GET", url, headers: auth(t) });
const post = (app: App, url: string, t: string, payload?: object) =>
  app.inject({ method: "POST", url, headers: auth(t), payload });
const ids = (c: Candidate[]) => c.map((x) => x.speciesId);

describe("starter offer", () => {
  it("offers 3 distinct starters from the 27 and keeps them across requests", async () => {
    const { app, token } = await setup();
    const a = (await get(app, "/starter", token)).json() as Extract<StarterResponse, { status: "choosing" }>;
    expect(a.status).toBe("choosing");
    expect(a.rerollsLeft).toBe(MAX_STARTER_REROLLS);
    expect(new Set(ids(a.candidates)).size).toBe(3);
    expect(ids(a.candidates).every((i) => i >= 1 && i <= 27)).toBe(true);
    expect(a.candidates[0]!.types[0]!.nameKo).toMatch(/^가짜타입/);
    const b = (await get(app, "/starter", token)).json();
    expect(b).toEqual(a);
  });

  it("allows exactly MAX_STARTER_REROLLS rerolls then returns 400 (첫 버전은 0번)", async () => {
    const { app, token } = await setup();
    await get(app, "/starter", token);
    let last: unknown = (await get(app, "/starter", token)).json();
    for (let i = 1; i <= MAX_STARTER_REROLLS; i++) {
      const r = await post(app, "/starter/reroll", token);
      expect(r.statusCode).toBe(200);
      const body = r.json() as Extract<StarterResponse, { status: "choosing" }>;
      expect(body.rerollsLeft).toBe(MAX_STARTER_REROLLS - i);
      expect(new Set(ids(body.candidates)).size).toBe(3);
      last = body;
    }
    const over = await post(app, "/starter/reroll", token);
    expect(over.statusCode).toBe(400);
    expect(over.json()).toEqual({ error: "no_rerolls_left" });
    // 리롤 결과도 저장된다.
    expect((await get(app, "/starter", token)).json()).toEqual(last);
  });

  it("트레이너를 고르기 전에는 스타팅을 못 고른다(409 trainer_required)", async () => {
    const { app, token } = await setup();
    db.prepare(`UPDATE players SET trainer = NULL`).run();
    const a = (await get(app, "/starter", token)).json() as { candidates: Candidate[] };
    const res = await post(app, "/starter/choose", token, { speciesId: a.candidates[0]!.speciesId });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: "trainer_required" });
  });

  it("이름을 정하기 전에는 스타팅을 못 고른다(409 name_required)", async () => {
    const { app, token } = await setup();
    db.prepare(`UPDATE players SET trainer_name = NULL, trainer_name_key = NULL`).run();
    const a = (await get(app, "/starter", token)).json() as { candidates: Candidate[] };
    const res = await post(app, "/starter/choose", token, { speciesId: a.candidates[0]!.speciesId });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: "name_required" });
  });

  it("rejects a species that is not offered", async () => {
    const { app, token } = await setup();
    const a = (await get(app, "/starter", token)).json() as { candidates: Candidate[] };
    const outside = [...Array(27).keys()].map((i) => i + 1).find((i) => !ids(a.candidates).includes(i))!;
    const res = await post(app, "/starter/choose", token, { speciesId: outside });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: "not_in_offer" });
    expect((await post(app, "/starter/choose", token, { speciesId: "x" })).statusCode).toBe(400);
  });

  it("choose saves a level 5 creature, sets it as representative, and is retry safe", async () => {
    const { app, token } = await setup();
    const a = (await get(app, "/starter", token)).json() as { candidates: Candidate[] };
    const pick = a.candidates[1]!.speciesId;
    const res = await post(app, "/starter/choose", token, { speciesId: pick });
    expect(res.statusCode).toBe(200);
    const c = (res.json() as { creature: Creature }).creature;
    expect(c.speciesId).toBe(pick);
    expect(c.level).toBe(5);
    expect(c.exp).toBe(125); // 시험용 곡선 n^3
    expect(c.levelBaseExp).toBe(125);
    expect(c.expToNext).toBe(216);
    // 능력치는 Lv.5 로 계산된다(종족값 HP 1 인 가짜 종이라 HP 1, 나머지는 core 0 + 5)
    expect(c.stats.hp).toBe(1);
    expect(c.stats.atk).toBe(Math.floor(((2 + c.ivs.atk) * 5) / 100) + 5);
    expect(c.acquiredVia).toBe("starter");
    expect(c.evs).toEqual({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 });
    expect(Object.values(c.ivs).every((v) => Number.isInteger(v) && v >= 0 && v <= 31)).toBe(true);
    expect(c.nature.id).toBeGreaterThanOrEqual(1);
    expect(c.nature.id).toBeLessThanOrEqual(25);

    expect((await get(app, "/starter", token)).json()).toEqual({ status: "done" });
    const list = (await get(app, "/creatures", token)).json() as CreaturesResponse;
    expect(list.creatures).toHaveLength(1);
    expect(list.representativeId).toBe(c.id);

    const again = await post(app, "/starter/choose", token, { speciesId: pick });
    expect(again.statusCode).toBe(200);
    expect((again.json() as { creature: Creature }).creature).toEqual(c);
    const other = a.candidates[0]!.speciesId;
    const conflict = await post(app, "/starter/choose", token, { speciesId: other });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toEqual({ error: "already_chosen" });
    expect((await post(app, "/starter/reroll", token)).statusCode).toBe(409);
    expect(((await get(app, "/creatures", token)).json() as CreaturesResponse).creatures).toHaveLength(1);
  });

  it("concurrent chooses leave exactly one creature", async () => {
    const { app, token } = await setup();
    const a = (await get(app, "/starter", token)).json() as { candidates: Candidate[] };
    const [x, y] = [a.candidates[0]!.speciesId, a.candidates[1]!.speciesId];
    const results = await Promise.all([
      post(app, "/starter/choose", token, { speciesId: x }),
      post(app, "/starter/choose", token, { speciesId: y }),
      post(app, "/starter/choose", token, { speciesId: x }),
    ]);
    expect(results.filter((r) => r.statusCode === 200).length).toBeGreaterThanOrEqual(1);
    expect(results.every((r) => [200, 409].includes(r.statusCode))).toBe(true);
    expect((db.prepare(`SELECT COUNT(*) AS n FROM creatures`).get() as { n: number }).n).toBe(1);
  });

  it("uses injected randomness for nature, ivs and ability", () => {
    db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES ('a1','a1','x','player',0)`).run();
    // 후보 추첨: 항상 0번째 → 1, 2, 3. 이후 성격 7(→id 8), 숨겨진 롤 4(→숨겨진), 능력치 6개.
    const seq = [0, 0, 0];
    const draws = [...seq, 7, 4, 31, 0, 15, 1, 2, 3];
    let i = 0;
    const rng = (n: number) => {
      const v = draws[i++] ?? 0;
      expect(v).toBeLessThan(n);
      return v;
    };
    // 1번 종은 숨겨진 특성이 있다(i % 3 === 0).
    const c = chooseStarter(db, data, "a1", 1, rng, 1000);
    expect(c.nature.id).toBe(8);
    expect(c.ivs).toEqual({ hp: 31, atk: 0, def: 15, spa: 1, spd: 2, spe: 3 });
    expect(c.ability).toEqual({ id: 3, nameKo: "가짜특성3", hidden: true });
  });
  it("스타팅을 처음 고르면 몬스터볼 10개를 받고, 다시 요청해도 늘지 않는다", () => {
    const db = openDb(":memory:");
    runMigrations(db);
    db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES ('a2','a2','x','player',0)`).run();
    const balls = () => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = 'a2' AND item = 'poke-ball'`).get() as { qty: number } | undefined)?.qty;
    const first = chooseStarter(db, data, "a2", 1, () => 0, 1000);
    expect(balls()).toBe(10);
    expect(chooseStarter(db, data, "a2", 1, () => 0, 2000).id).toBe(first.id);
    expect(balls()).toBe(10);
  });
});

describe("rollAbility", () => {
  const sp = (hidden: number | null, normal = [10, 20]) =>
    ({ abilities: { normal, hidden } }) as unknown as SpeciesData;
  it("hidden only below 5 of 100", () => {
    expect(rollAbility(sp(30), (n) => (n === 100 ? 4 : 0))).toEqual({ id: 30, hidden: true });
    expect(rollAbility(sp(30), (n) => (n === 100 ? 5 : 0))).toEqual({ id: 10, hidden: false });
  });
  it("picks evenly among normals and never rolls hidden when absent", () => {
    expect(rollAbility(sp(null), () => 1)).toEqual({ id: 20, hidden: false });
    let calls = 0;
    rollAbility(sp(null), (n) => {
      calls++;
      expect(n).toBe(2);
      return 0;
    });
    expect(calls).toBe(1);
  });
});

describe("access control", () => {
  it("401 without a token, 403 for admin", async () => {
    const { app, token } = await setup({}, "admin", "boss1");
    for (const [m, u] of [["GET", "/starter"], ["POST", "/starter/reroll"], ["POST", "/starter/choose"], ["GET", "/creatures"]] as const) {
      expect((await app.inject({ method: m, url: u })).statusCode).toBe(401);
      const r = await app.inject({ method: m, url: u, headers: auth(token), payload: m === "POST" ? {} : undefined });
      expect(r.statusCode).toBe(403);
      expect(r.json()).toEqual({ error: "forbidden" });
    }
  });

  it("503 gamedata_missing when no game data", async () => {
    const { app, token } = await setup({ gameData: null });
    for (const [m, u] of [["GET", "/starter"], ["POST", "/starter/reroll"], ["POST", "/starter/choose"], ["GET", "/creatures"]] as const) {
      const r = await app.inject({ method: m, url: u, headers: auth(token), payload: m === "POST" ? {} : undefined });
      expect(r.statusCode).toBe(503);
      expect(r.json()).toEqual({ error: "gamedata_missing" });
    }
  });
});

describe("sprites", () => {
  it("serves png without auth with cache header", async () => {
    const { app } = await setup();
    const r = await app.inject({ method: "GET", url: "/sprites/1.png" });
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
    expect(r.headers["cache-control"]).toBe("public, max-age=86400");
    expect(r.rawPayload.length).toBe(4);
  });
  it("opens CORS for species sprites (app webview measures transparent margins)", async () => {
    const { app } = await setup();
    const r = await app.inject({ method: "GET", url: "/sprites/1.png" });
    expect(r.headers["access-control-allow-origin"]).toBe("*");
  });
  it("404 for missing, out of range, or malformed ids", async () => {
    const { app } = await setup();
    fs.writeFileSync(path.join(spritesDir, "1026.png"), "x");
    for (const u of ["/sprites/2.png", "/sprites/0.png", "/sprites/1026.png", "/sprites/abc.png", "/sprites/1.jpg", "/sprites/01.png.x"]) {
      expect((await app.inject({ method: "GET", url: u })).statusCode).toBe(404);
    }
  });
  it("serves item sprites from allowlist only", async () => {
    const { app } = await setup();
    fs.mkdirSync(path.join(spritesDir, "items"), { recursive: true });
    fs.writeFileSync(path.join(spritesDir, "items", "poke-ball.png"), Buffer.from([1, 2, 3]));
    fs.writeFileSync(path.join(spritesDir, "items", "other.png"), "x");
    const r = await app.inject({ method: "GET", url: "/sprites/items/poke-ball.png" });
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
    expect(r.headers["cache-control"]).toBe("public, max-age=86400");
    expect(r.rawPayload.length).toBe(3);
    for (const u of ["/sprites/items/other.png", "/sprites/items/master-ball.png", "/sprites/items/..%2F1.png", "/sprites/items/poke-ball.jpg"]) {
      expect((await app.inject({ method: "GET", url: u })).statusCode).toBe(404);
    }
  });
  it("serves menu icons and rejects bad names", async () => {
    const iconsDir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-icons-"));
    fs.writeFileSync(path.join(iconsDir, "5.png"), Buffer.from([1, 2, 3]));
    fs.writeFileSync(path.join(iconsDir, "1026.png"), "x");
    const { app } = await setup({ iconsDir });
    const r = await app.inject({ method: "GET", url: "/sprites/icons/5.png" });
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
    expect(r.rawPayload.length).toBe(3);
    for (const u of ["/sprites/icons/6.png", "/sprites/icons/0.png", "/sprites/icons/1026.png", "/sprites/icons/abc.png", "/sprites/icons/5.jpg", "/sprites/icons/..%2F5.png"]) {
      expect((await app.inject({ method: "GET", url: u })).statusCode).toBe(404);
    }
  });
  it("serves follow sprites (1~493) with CORS, 404 outside the range", async () => {
    const followDir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-follow-"));
    for (const n of [25, 493, 494]) fs.writeFileSync(path.join(followDir, `${n}.png`), Buffer.from([1, 2, 3]));
    const { app } = await setup({ followDir });
    for (const n of [25, 493]) {
      const r = await app.inject({ method: "GET", url: `/sprites/follow/${n}.png` });
      expect(r.statusCode).toBe(200);
      expect(r.headers["content-type"]).toBe("image/png");
      expect(r.headers["access-control-allow-origin"]).toBe("*");
    }
    for (const u of ["/sprites/follow/494.png", "/sprites/follow/0.png", "/sprites/follow/abc.png", "/sprites/follow/25.jpg", "/sprites/follow/..%2F25.png", "/sprites/follow/26.png"]) {
      expect((await app.inject({ method: "GET", url: u })).statusCode).toBe(404);
    }
  });
  it("serves trainer portraits only for allowed ids", async () => {
    const trainersDir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-trainers-"));
    for (const n of ["lucas", "professor", "secret"]) fs.writeFileSync(path.join(trainersDir, `${n}.png`), Buffer.from([1, 2, 3, 4]));
    const { app } = await setup({ trainersDir });
    for (const n of ["lucas", "professor"]) {
      const r = await app.inject({ method: "GET", url: `/sprites/trainers/${n}.png` });
      expect(r.statusCode).toBe(200);
      expect(r.headers["content-type"]).toBe("image/png");
    }
    for (const u of ["secret", "ethan", "..%2Flucas", "lucas.jpg"]) {
      const url = u.endsWith(".jpg") ? `/sprites/trainers/${u}` : `/sprites/trainers/${u}${u.includes("%") ? "" : ".png"}`;
      expect((await app.inject({ method: "GET", url })).statusCode).toBe(404);
    }
  });
});
