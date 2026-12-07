import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FAKE_EXPERIENCE } from "./fake-experience.js";
import type { WebSocket } from "@fastify/websocket";
import type { BoxOpenResponse, Creature, LoginResponse, WsServerMessage } from "@kant/shared";
import type { LoadedGameData, SpeciesData } from "@kant/gamedata";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import type { Clock } from "../src/box.js";

const MIN = 60_000;
const INTERVAL = 20 * MIN;

/** 가짜 시계: advance 가 시각을 옮기며 만기가 된 타이머를 순서대로 실행한다. */
class FakeClock implements Clock {
  t = 1_000_000;
  private seq = 0;
  private timers = new Map<number, { at: number; fn: () => void; every?: number }>();
  now() {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number) {
    const id = ++this.seq;
    this.timers.set(id, { at: this.t + ms, fn });
    return id;
  }
  clearTimeout(h: unknown) {
    this.timers.delete(h as number);
  }
  setInterval(fn: () => void, ms: number) {
    const id = ++this.seq;
    this.timers.set(id, { at: this.t + ms, fn, every: ms });
    return id;
  }
  clearInterval(h: unknown) {
    this.timers.delete(h as number);
  }
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      let nextId = -1;
      let nextAt = Infinity;
      for (const [id, x] of this.timers) if (x.at <= end && x.at < nextAt) [nextId, nextAt] = [id, x.at];
      if (nextId < 0) break;
      const x = this.timers.get(nextId)!;
      this.t = nextAt;
      if (x.every) x.at += x.every;
      else this.timers.delete(nextId);
      x.fn();
    }
    this.t = end;
  }
}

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
    types: [1],
    baseStats: { hp: 1, atk: 1, def: 1, spa: 1, spd: 1, spe: 1 },
    abilities: { normal: [1], hidden: null },
  }));
  const types = [{ id: 1, identifier: "t1", nameKo: "가짜타입" }];
  const abilities = [{ id: 1, identifier: "a1", nameKo: "가짜특성" }];
  const natures = Array.from({ length: 25 }, (_, i) => ({
    id: i + 1,
    identifier: `n${i + 1}`,
    nameKo: `가짜성격${i + 1}`,
    increasedStat: null,
    decreasedStat: null,
  }));
  return {
    source: { repo: "fake", ref: "fake", generatedAt: "2026-01-01" },
    species,

    experience: FAKE_EXPERIENCE,

    types,
    abilities,
    natures,
    starters: Array.from({ length: 9 }, (_, g) => [g * 3 + 1, g * 3 + 2, g * 3 + 3] as [number, number, number]),
    towns: Array.from({ length: 9 }, (_, g) => ({ generation: g + 1, identifier: `town${g + 1}`, nameKo: `가짜마을${g + 1}` })),
    townCandidates: { "1": [1, 4, 5], "2": [7, 8] } as Record<string, number[]>,
    eggCandidates: [],
    review: [],
    speciesById: new Map(species.map((s) => [s.id, s])),
    typeById: new Map(types.map((x) => [x.id, x])),
    abilityById: new Map(abilities.map((x) => [x.id, x])),
    natureById: new Map(natures.map((x) => [x.id, x])),
  };
}


let db: ReturnType<typeof openDb>;
let app: BuiltApp;
let clock: FakeClock;
let egg = false;
let pick = 0;
const apps: BuiltApp[] = [];
/** 난수 주입: 알 판정(100)은 egg 로, 나머지는 pick(후보 위치)으로 고정한다. */
const rng = (n: number) => (n === 100 ? (egg ? 0 : 50) : Math.min(pick, n - 1));
const auth = (t: string) => ({ authorization: `Bearer ${t}` });

beforeEach(() => {
  db = openDb(":memory:");
  runMigrations(db);
  clock = new FakeClock();
  egg = false;
  pick = 0;
});
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close().catch(() => {});
});

async function setup(opts: { role?: "player" | "admin"; balance?: number; hasBox?: boolean } = {}) {
  const { role = "player", balance = 1250, hasBox = true } = opts;
  app = buildApp(db, { gameData: fakeData(), clock, rng, boxIntervalMs: INTERVAL, wsAuthTimeoutMs: 60_000, wsPingIntervalMs: 600_000 });
  apps.push(app);
  const created = await createAccount(db, "alice", "password123", role);
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer, trainer_name, trainer_name_key) SELECT id, 0, 0, 'lucas', login_id, lower(login_id) FROM accounts WHERE login_id = ? ON CONFLICT(id) DO UPDATE SET trainer = 'lucas', trainer_name = excluded.trainer_name, trainer_name_key = excluded.trainer_name_key`).run("alice");
  const id = created.ok ? created.account.id : "";
  const token = (
    (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse
  ).token;
  if (role === "player") {
    const offer = (await app.inject({ method: "GET", url: "/starter", headers: auth(token) })).json() as { candidates: { speciesId: number }[] };
    await app.inject({ method: "POST", url: "/starter/choose", headers: auth(token), payload: { speciesId: offer.candidates[0]!.speciesId } });
    db.prepare(`UPDATE players SET input_balance = ?, has_box = ? WHERE id = ?`).run(balance, hasBox ? 1 : 0, id);
  }
  return { token, id };
}
const open = (token: string, requestId: string | null = "r1") =>
  app.inject({ method: "POST", url: "/box/open", headers: auth(token), payload: requestId === null ? {} : { requestId } });
const giveBox = (id: string, balance = 1000) =>
  db.prepare(`UPDATE players SET has_box = 1, progress_ms = 0, input_balance = ? WHERE id = ?`).run(balance, id);
const count = (id: string) => (db.prepare(`SELECT COUNT(*) AS c FROM creatures WHERE account_id = ?`).get(id) as { c: number }).c;
const balanceOf = (id: string) => (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(id) as { b: number }).b;

describe("POST /box/open", () => {
  it("잔액 1,250 개봉 -> 250, 상자 소모, 개체 지급(acquiredVia box)", async () => {
    const { token, id } = await setup();
    const r = await open(token);
    expect(r.statusCode).toBe(200);
    const b = r.json() as BoxOpenResponse;
    expect(b.inputBalance).toBe(250);
    expect(b.eggs).toBe(0);
    expect(b.reward.kind).toBe("creature");
    const c = (b.reward as { creature: Creature }).creature;
    expect(c).toMatchObject({ level: 2, exp: 8, levelBaseExp: 8, expToNext: 27, acquiredVia: "box" });
    expect(count(id)).toBe(2);
    expect(balanceOf(id)).toBe(250);
    expect(db.prepare(`SELECT has_box AS h, progress_ms AS p FROM players WHERE id = ?`).get(id)).toEqual({ h: 0, p: 0 });
  });

  it("상자 개체 레벨은 2~5 균등(난수 0~3), exp 는 그 레벨의 곡선 값", async () => {
    for (const [p, lv] of [[0, 2], [1, 3], [2, 4], [3, 5]] as const) {
      pick = p;
      db = openDb(":memory:");
      runMigrations(db);
      const { token } = await setup();
      const c = ((await open(token, "lv" + p)).json() as BoxOpenResponse).reward as { creature: Creature };
      expect(c.creature.level).toBe(lv);
      expect(c.creature.exp).toBe(lv ** 3);
      expect(c.creature.expToNext).toBe((lv + 1) ** 3);
    }
  });

  it("같은 requestId 재요청은 같은 레벨", async () => {
    pick = 2;
    const { token } = await setup();
    const a = ((await open(token, "same-lv")).json() as BoxOpenResponse).reward as { creature: Creature };
    const b = ((await open(token, "same-lv")).json() as BoxOpenResponse).reward as { creature: Creature };
    expect(a.creature.level).toBe(4);
    expect(b.creature.level).toBe(4);
  });

  it("잔액 999 면 400 not_enough_input, 아무것도 바뀌지 않는다", async () => {
    const { token, id } = await setup({ balance: 999 });
    const r = await open(token);
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: "not_enough_input", inputBalance: 999 });
    expect(balanceOf(id)).toBe(999);
    expect(count(id)).toBe(1);
    expect(db.prepare(`SELECT has_box AS h FROM players WHERE id = ?`).get(id)).toEqual({ h: 1 });
  });

  it("상자가 없으면 409 no_box", async () => {
    const { token } = await setup({ hasBox: false });
    const r = await open(token);
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: "no_box" });
  });

  it("같은 requestId 재요청: 같은 결과, 한 번만 차감, 개체 1마리", async () => {
    const { token, id } = await setup();
    const a = await open(token, "same");
    const b = await open(token, "same");
    expect(b.statusCode).toBe(200);
    expect(b.json()).toEqual(a.json());
    expect(balanceOf(id)).toBe(250);
    expect(count(id)).toBe(2);
  });

  it("다른 requestId 로 두 번째 개봉은 409 no_box", async () => {
    const { token, id } = await setup({ balance: 5000 });
    expect((await open(token, "a")).statusCode).toBe(200);
    const r = await open(token, "b");
    expect(r.statusCode).toBe(409);
    expect(balanceOf(id)).toBe(4000);
  });

  it("다른 계정의 requestId 와 섞이지 않는다", async () => {
    const { token, id } = await setup();
    const a = (await open(token, "shared-id")).json();
    // 두 번째 계정
    await createAccount(db, "bob", "password123", "player");
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer, trainer_name, trainer_name_key) SELECT id, 0, 0, 'lucas', login_id, lower(login_id) FROM accounts WHERE login_id = ? ON CONFLICT(id) DO UPDATE SET trainer = 'lucas', trainer_name = excluded.trainer_name, trainer_name_key = excluded.trainer_name_key`).run("bob");
    const t2 = ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "bob", password: "password123" } })).json() as LoginResponse).token;
    const offer = (await app.inject({ method: "GET", url: "/starter", headers: auth(t2) })).json() as { candidates: { speciesId: number }[] };
    await app.inject({ method: "POST", url: "/starter/choose", headers: auth(t2), payload: { speciesId: offer.candidates[0]!.speciesId } });
    expect((await open(t2, "shared-id")).statusCode).toBe(409); // bob 은 상자 없음. alice 결과가 새지 않는다.
    expect(balanceOf(id)).toBe(250);
    expect(a).toBeTruthy();
  });

  it("본문 오류는 400 invalid_request", async () => {
    const { token } = await setup();
    expect((await open(token, null)).statusCode).toBe(400);
    expect((await open(token, "")).statusCode).toBe(400);
    expect((await open(token, "x".repeat(65))).statusCode).toBe(400);
  });

  it("알 경로(rng<5): eggs +1, 개체는 늘지 않는다", async () => {
    const { token, id } = await setup();
    egg = true;
    const b = (await open(token)).json() as BoxOpenResponse;
    expect(b.reward).toEqual({ kind: "egg" });
    expect(b.eggs).toBe(1);
    expect(b.inputBalance).toBe(250);
    expect(count(id)).toBe(1);
    expect(((await app.inject({ method: "GET", url: "/inventory", headers: auth(token) })).json() as { eggs: number }).eggs).toBe(1);
  });

  it("후보는 1~5세대 전체(마을 세대 구분 없음): 미보유 우선, 전부 보유하면 전체", async () => {
    const { token, id } = await setup({ balance: 20_000 });
    // 스타팅은 종 1. 후보 전체 [1,4,5,7,8](1세대 [1,4,5] + 2세대 [7,8]) 에서 미보유만 뽑는다.
    const open1 = async (rid: string) => ((await open(token, rid)).json() as { reward: { creature: Creature } }).reward.creature.speciesId;
    expect(await open1("o1")).toBe(4); // 미보유 [4,5,7,8] 의 0번
    giveBox(id, 1000);
    pick = 1;
    expect(await open1("o2")).toBe(7); // 미보유 [5,7,8] 의 1번(2세대 쪽 종도 나온다)
    giveBox(id, 1000);
    pick = 0;
    expect(await open1("o3")).toBe(5);
    giveBox(id, 1000);
    expect(await open1("o4")).toBe(8);
    giveBox(id, 1000);
    expect(await open1("o5")).toBe(1); // 전부 보유: 전체에서 추첨
  });

  it("선택 마을(세대)을 바꿔도 상자 후보는 달라지지 않는다(전체 후보)", async () => {
    const { token } = await setup();
    const put = await app.inject({ method: "PUT", url: "/town", headers: auth(token), payload: { generation: 2 } });
    expect(put.statusCode).toBe(200);
    pick = 3;
    const c = ((await open(token)).json() as { reward: { creature: Creature } }).reward.creature;
    expect(c.speciesId).toBe(8); // 미보유 [4,5,7,8] 의 3번: 1세대 종이 후보에서 빠지지 않는다
  });

  it("60,000 에서 개봉하면 59,000", async () => {
    const { token } = await setup({ balance: 60_000 });
    expect(((await open(token)).json() as BoxOpenResponse).inputBalance).toBe(59_000);
  });

  it("운영자 403, 토큰 없음 401", async () => {
    const { token } = await setup({ role: "admin" });
    expect((await open(token)).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/box/open", payload: { requestId: "x" } })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/inventory" })).statusCode).toBe(401);
  });

  it("GET /inventory 는 처음에 eggs 0", async () => {
    const { token } = await setup();
    expect((await app.inject({ method: "GET", url: "/inventory", headers: auth(token) })).json()).toEqual({ eggs: 0 });
  });
});

describe("개봉과 상자 타이머", () => {
  it("개봉 후 box 메시지(hasBox false, progress 0)를 보내고 다음 간격 뒤 다시 상자", async () => {
    const { token } = await setup({ hasBox: false, balance: 2000 });
    await app.ready();
    const ws = (await app.injectWS("/ws")) as WebSocket;
    const msgs: WsServerMessage[] = [];
    ws.on("message", (d: Buffer) => msgs.push(JSON.parse(d.toString())));
    ws.send(JSON.stringify({ type: "auth", token }));
    const boxes = () => msgs.filter((m): m is Extract<WsServerMessage, { type: "box" }> => m.type === "box");
    const waitFor = async (cond: () => boolean) => {
      for (let i = 0; i < 400 && !cond(); i++) await new Promise((r) => setTimeout(r, 5));
      expect(cond()).toBe(true);
    };
    await waitFor(() => boxes().length >= 1);
    clock.advance(INTERVAL);
    await waitFor(() => boxes().at(-1)?.hasBox === true);

    const n = boxes().length;
    expect((await open(token)).statusCode).toBe(200);
    await waitFor(() => boxes().length > n);
    expect(boxes().at(-1)).toEqual({ type: "box", hasBox: false, progressMs: 0, intervalMs: INTERVAL, running: true });

    clock.advance(INTERVAL - 1000);
    expect(boxes().at(-1)?.hasBox).toBe(false);
    clock.advance(1000);
    await waitFor(() => boxes().at(-1)?.hasBox === true);
    ws.terminate();
  });
});
