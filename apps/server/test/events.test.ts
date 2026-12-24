import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import type { LoginResponse, TimeResponse } from "@kant/shared";
import { FAKE_EXPERIENCE } from "./fake-experience.js";
import { EVENT_GIFTS, EVENT_NPC_LOCAL, EVENT_RANGE } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { claimEventGift } from "../src/events.js";
import { WildError } from "../src/wild.js";

const kst = (y: number, mo: number, d: number, h = 12) => Date.UTC(y, mo - 1, d, h - 9, 0, 0);
const LEGENDS = [[150, "뮤츠"], [249, "루기아"], [250, "칠색조"]] as const;
const species = LEGENDS.map(([id, nameKo]) => ({ id, nameKo, nameEn: nameKo, generation: 1, isLegendary: true, isMythical: false, growth: "medium-fast" as const, evolvesFromId: null, evolutionChainId: id, types: [1], baseStats: { hp: 1, atk: 1, def: 1, spa: 1, spd: 1, spe: 1 }, abilities: { normal: [1], hidden: null } }));
const data = {
  species,
  experience: FAKE_EXPERIENCE,
  natures: Array.from({ length: 25 }, (_, i) => ({ id: i + 1, identifier: `n${i}`, nameKo: `성격${i}`, increasedStat: null, decreasedStat: null })),
  speciesById: new Map(species.map((s) => [s.id, s])),
  eggCandidates: LEGENDS.map(([id]) => id),
} as unknown as LoadedGameData;
const rng = (n: number) => (n === 100 ? 50 : 0);
const claim = (pos: { x: number; y: number } | null, npc: { x: number; y: number } | null, now: number, forced?: "christmas" | "newyear") => claimEventGift(db, data, rng, acc, pos, npc, now, forced);
const owned = () => db.prepare(`SELECT species_id, level, shiny FROM creatures WHERE account_id = ? ORDER BY species_id`).all(acc) as { species_id: number; level: number; shiny: number }[];
const eggs = () => db.prepare(`SELECT eggs, any_eggs, shiny_eggs FROM players WHERE id = ?`).get(acc) as { eggs: number; any_eggs: number; shiny_eggs: number };

let db: ReturnType<typeof openDb>;
let acc: string;
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof WildError ? `${e.status} ${e.code}` : String(e);
  }
  return "ok";
};
const bag = (item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty ?? 0;
const input = () => (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(acc) as { b: number }).b;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 100, 0)`).run(acc);
});

describe("이벤트 선물", () => {
  it("크리스마스: 이로치 전설 2마리(서로 다른 종, Lv.5)와 전체 알 5개, 같은 해에 다시 말 걸면 인사만", () => {
    const r = claim(null, null, kst(2026, 12, 24));
    expect(r).toEqual({ ok: true, event: "christmas", already: false, nameKo: "이로치 뮤츠·이로치 루기아(Lv.5), 모든 포켓몬이 나오는 이로치 알", qty: 5 });
    expect(owned()).toEqual([{ species_id: 150, level: 5, shiny: 1 }, { species_id: 249, level: 5, shiny: 1 }]);
    expect(eggs()).toEqual({ eggs: 5, any_eggs: 5, shiny_eggs: 0 });
    expect(input()).toBe(100);
    expect(claim(null, null, kst(2026, 12, 24, 13))).toEqual({ ok: true, event: "christmas", already: true });
    expect(claim(null, null, kst(2026, 12, 25, 23))).toMatchObject({ already: true });
    expect(owned()).toHaveLength(2);
    expect(eggs()).toEqual({ eggs: 5, any_eggs: 5, shiny_eggs: 0 });
  });
  it("이전 선물(입력·사탕)을 받은 계정도 새 선물을 한 번 받는다", () => {
    db.prepare(`INSERT INTO event_gifts (account_id, event, year, claimed_at_ms) VALUES (?, 'christmas', 2026, 0)`).run(acc);
    expect(claim(null, null, kst(2026, 12, 24)).already).toBe(false);
    expect(claim(null, null, kst(2026, 12, 24)).already).toBe(true);
    expect(owned()).toHaveLength(2);
  });
  it("새해: 몬스터볼 10개(입력은 안 준다)", () => {
    const r = claim(null, null, kst(2027, 1, 1));
    expect(r).toMatchObject({ event: "newyear", already: false, item: "poke-ball", qty: 10, nameKo: "몬스터볼" });
    expect(bag("poke-ball")).toBe(10);
    expect(input()).toBe(100);
    expect(claim(null, null, kst(2027, 1, 1, 20)).already).toBe(true);
    expect(bag("poke-ball")).toBe(10);
  });
  it("해가 바뀌면 다시 받는다, 크리스마스와 새해는 따로 받는다", () => {
    claim(null, null, kst(2026, 12, 24));
    expect(claim(null, null, kst(2027, 1, 1)).already).toBe(false); // 이벤트가 다름
    expect(claim(null, null, kst(2027, 12, 24)).already).toBe(false); // 다음 해
    expect(eggs().eggs).toBe(10);
    expect(bag("poke-ball")).toBe(10);
  });
  it("기간 밖에는 409 no_event(경계: 12/23 23:59, 12/26 00:00, 1/2 00:00)", () => {
    expect(code(() => claim(null, null, kst(2026, 12, 23, 23) + 59 * 60_000 + 59_000))).toBe("409 no_event");
    expect(code(() => claim(null, null, kst(2026, 12, 26, 0)))).toBe("409 no_event");
    expect(code(() => claim(null, null, kst(2027, 1, 2, 0)))).toBe("409 no_event");
    expect(owned()).toHaveLength(0);
  });
  it("시험용 고정(forced)은 기간 밖이어도 열린다", () => {
    expect(claim(null, null, kst(2026, 7, 1), "christmas").event).toBe("christmas");
  });
  it("NPC 에서 멀면 400 too_far, 가까우면 된다(위치 모르면 too_far)", () => {
    const npc = { x: 80, y: 68 };
    const t = kst(2026, 12, 24);
    expect(code(() => claim({ x: 80 + EVENT_RANGE + 1, y: 68 }, npc, t))).toBe("400 too_far");
    expect(code(() => claim(null, npc, t))).toBe("400 too_far");
    expect(owned()).toHaveLength(0);
    expect(code(() => claim({ x: 80, y: 68 + EVENT_RANGE }, npc, t))).toBe("ok");
  });
  it("야생 전투 중이면 409 이고 기록도 남지 않는다", () => {
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(code(() => claim(null, null, kst(2026, 12, 24)))).toBe("409 battle_active");
    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_gifts`).get()).toEqual({ n: 0 });
  });
  it("NPC 칸은 광장 안쪽 좌표로 정해져 있다", () => {
    expect(EVENT_NPC_LOCAL).toEqual({ x: 12, y: 10 });
  });
});

describe("이벤트 라우트", () => {
  let app: BuiltApp;
  afterEach(async () => {
    await app.close();
  });
  it("GET /time 에 event 가 실리고, 고정하면 eventForced, POST /event/gift 는 로그인이 필요하다", async () => {
    const db2 = openDb(":memory:");
    runMigrations(db2);
    app = buildApp(db2, { eventOverride: "newyear" });
    await createAccount(db2, "bob", "password123", "player", 0);
    await app.ready();
    expect((await app.inject({ method: "GET", url: "/time" })).json() as TimeResponse).toMatchObject({ event: "newyear", eventForced: true });
    expect((await app.inject({ method: "POST", url: "/event/gift" })).statusCode).toBe(401);
    const lr = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "bob", password: "password123" } })).json() as LoginResponse;
    const call = () => app.inject({ method: "POST", url: "/event/gift", headers: { authorization: `Bearer ${lr.token}` } });
    const a = await call();
    expect([a.statusCode, a.json()]).toMatchObject([200, { ok: true, event: "newyear", already: false, qty: 10 }]);
    const b = await call();
    expect(b.json()).toEqual({ ok: true, event: "newyear", already: true });
  });
  it("기간이 아니면 event 가 null, 선물은 409 no_event", async () => {
    const db2 = openDb(":memory:");
    runMigrations(db2);
    const clock = { now: () => kst(2026, 7, 1), setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {} };
    app = buildApp(db2, { clock });
    await createAccount(db2, "bob", "password123", "player", 0);
    await app.ready();
    expect((await app.inject({ method: "GET", url: "/time" })).json()).toMatchObject({ event: null });
    const lr = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "bob", password: "password123" } })).json() as LoginResponse;
    const r = await app.inject({ method: "POST", url: "/event/gift", headers: { authorization: `Bearer ${lr.token}` } });
    expect([r.statusCode, r.json()]).toEqual([409, { error: "no_event" }]);
  });
});
