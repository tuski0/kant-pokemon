import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LoginResponse, TimeResponse } from "@kant/shared";
import { EVENT_GIFTS, EVENT_NPC_LOCAL, EVENT_RANGE } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { claimEventGift } from "../src/events.js";
import { WildError } from "../src/wild.js";

const kst = (y: number, mo: number, d: number, h = 12) => Date.UTC(y, mo - 1, d, h - 9, 0, 0);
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
  it("크리스마스: 입력과 이상한사탕을 주고, 같은 해에 다시 말 걸면 인사만(재전송해도 한 번)", () => {
    const r = claimEventGift(db, acc, null, null, kst(2026, 12, 24));
    expect(r).toMatchObject({ ok: true, event: "christmas", already: false, input: EVENT_GIFTS.christmas.input, item: "rare-candy", qty: 3, nameKo: "이상한사탕" });
    expect(input()).toBe(100 + EVENT_GIFTS.christmas.input);
    expect(bag("rare-candy")).toBe(3);
    // 같은 날 재전송, 다음 날(25일)도 같은 해라 인사만
    expect(claimEventGift(db, acc, null, null, kst(2026, 12, 24, 13))).toEqual({ ok: true, event: "christmas", already: true });
    expect(claimEventGift(db, acc, null, null, kst(2026, 12, 25, 23))).toMatchObject({ already: true });
    expect(input()).toBe(100 + EVENT_GIFTS.christmas.input);
    expect(bag("rare-candy")).toBe(3);
  });
  it("새해: 몬스터볼 10개(입력은 안 준다)", () => {
    const r = claimEventGift(db, acc, null, null, kst(2027, 1, 1));
    expect(r).toMatchObject({ event: "newyear", already: false, item: "poke-ball", qty: 10, nameKo: "몬스터볼" });
    expect(bag("poke-ball")).toBe(10);
    expect(input()).toBe(100);
    expect(claimEventGift(db, acc, null, null, kst(2027, 1, 1, 20)).already).toBe(true);
    expect(bag("poke-ball")).toBe(10);
  });
  it("해가 바뀌면 다시 받는다, 크리스마스와 새해는 따로 받는다", () => {
    claimEventGift(db, acc, null, null, kst(2026, 12, 24));
    expect(claimEventGift(db, acc, null, null, kst(2027, 1, 1)).already).toBe(false); // 이벤트가 다름
    expect(claimEventGift(db, acc, null, null, kst(2027, 12, 24)).already).toBe(false); // 다음 해
    expect(bag("rare-candy")).toBe(6);
    expect(bag("poke-ball")).toBe(10);
  });
  it("기간 밖에는 409 no_event(경계: 12/23 23:59, 12/26 00:00, 1/2 00:00)", () => {
    expect(code(() => claimEventGift(db, acc, null, null, kst(2026, 12, 23, 23) + 59 * 60_000 + 59_000))).toBe("409 no_event");
    expect(code(() => claimEventGift(db, acc, null, null, kst(2026, 12, 26, 0)))).toBe("409 no_event");
    expect(code(() => claimEventGift(db, acc, null, null, kst(2027, 1, 2, 0)))).toBe("409 no_event");
    expect(bag("rare-candy")).toBe(0);
  });
  it("시험용 고정(forced)은 기간 밖이어도 열린다", () => {
    expect(claimEventGift(db, acc, null, null, kst(2026, 7, 1), "christmas").event).toBe("christmas");
  });
  it("NPC 에서 멀면 400 too_far, 가까우면 된다(위치 모르면 too_far)", () => {
    const npc = { x: 80, y: 68 };
    const t = kst(2026, 12, 24);
    expect(code(() => claimEventGift(db, acc, { x: 80 + EVENT_RANGE + 1, y: 68 }, npc, t))).toBe("400 too_far");
    expect(code(() => claimEventGift(db, acc, null, npc, t))).toBe("400 too_far");
    expect(bag("rare-candy")).toBe(0);
    expect(code(() => claimEventGift(db, acc, { x: 80, y: 68 + EVENT_RANGE }, npc, t))).toBe("ok");
  });
  it("야생 전투 중이면 409 이고 기록도 남지 않는다", () => {
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(code(() => claimEventGift(db, acc, null, null, kst(2026, 12, 24)))).toBe("409 battle_active");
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
