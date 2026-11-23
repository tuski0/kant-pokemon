import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FAKE_EXPERIENCE } from "./fake-experience.js";
import type { WebSocket } from "@fastify/websocket";
import type { BoxState, LoginResponse, TownsResponse, WsServerMessage } from "@kant/shared";
import type { LoadedGameData, SpeciesData } from "@kant/gamedata";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import type { Clock } from "../src/box.js";
import { BOX_CHECKPOINT_MS } from "../src/box.js";
import { effectiveTown } from "../src/box-open.js";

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
let app: BuiltApp;
let clock: FakeClock;
const apps: BuiltApp[] = [];

beforeEach(() => {
  db = openDb(":memory:");
  runMigrations(db);
  clock = new FakeClock();
});
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close().catch(() => {});
});

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

async function setup(opts: { starter?: boolean; role?: "player" | "admin" } = {}) {
  const { starter = true, role = "player" } = opts;
  app = buildApp(db, { gameData: fakeData(), clock, boxIntervalMs: INTERVAL, wsAuthTimeoutMs: 60_000, wsPingIntervalMs: 600_000 });
  apps.push(app);
  const created = await createAccount(db, "alice", "password123", role);
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer, trainer_name, trainer_name_key) SELECT id, 0, 0, 'lucas', login_id, lower(login_id) FROM accounts WHERE login_id = ? ON CONFLICT(id) DO UPDATE SET trainer = 'lucas', trainer_name = excluded.trainer_name, trainer_name_key = excluded.trainer_name_key`).run("alice");
  const token = await relogin();
  if (starter) {
    const offer = (await app.inject({ method: "GET", url: "/starter", headers: auth(token) })).json() as {
      candidates: { speciesId: number }[];
    };
    const r = await app.inject({
      method: "POST",
      url: "/starter/choose",
      headers: auth(token),
      payload: { speciesId: offer.candidates[0]!.speciesId },
    });
    expect(r.statusCode).toBe(200);
  }
  return { token, id: created.ok ? created.account.id : "" };
}
const relogin = async () =>
  ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse)
    .token;

interface Conn {
  ws: WebSocket;
  msgs: WsServerMessage[];
}
async function connect(token: string): Promise<Conn> {
  await app.ready();
  const ws = (await app.injectWS("/ws")) as WebSocket;
  const msgs: WsServerMessage[] = [];
  ws.on("message", (d: Buffer) => msgs.push(JSON.parse(d.toString())));
  ws.send(JSON.stringify({ type: "auth", token }));
  await waitFor(() => msgs.some((m) => m.type === "box"));
  return { ws, msgs };
}
async function waitFor(cond: () => boolean) {
  for (let i = 0; i < 400 && !cond(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(cond()).toBe(true);
}
const boxes = (c: Conn) => c.msgs.filter((m): m is Extract<WsServerMessage, { type: "box" }> => m.type === "box");
/** 클라이언트 메시지를 보내고 그에 대한 box 응답을 기다린다. */
async function sendAndBox(c: Conn, type: "pause" | "resume") {
  const n = boxes(c).length;
  c.ws.send(JSON.stringify({ type }));
  await waitFor(() => boxes(c).length > n);
  return boxes(c).at(-1)!;
}
const dbRow = (id: string) =>
  db.prepare(`SELECT progress_ms AS p, has_box AS b FROM players WHERE id = ?`).get(id) as { p: number; b: number };
async function closeConn(c: Conn, id: string) {
  c.ws.terminate();
  await waitFor(() => !app.wsRegistry.connectedAccountIds().includes(id));
}
const getBox = async (token: string) => (await app.inject({ method: "GET", url: "/box", headers: auth(token) })).json() as BoxState;

describe("box timer", () => {
  it("ready 직후 box(running) 를 보내고, 연결된 동안 시간이 쌓인다", async () => {
    const { token } = await setup();
    const c = await connect(token);
    expect(boxes(c)[0]).toEqual({ type: "box", hasBox: false, progressMs: 0, intervalMs: INTERVAL, running: true });
    clock.advance(5 * MIN);
    expect(await getBox(token)).toEqual({ hasBox: false, progressMs: 5 * MIN, intervalMs: INTERVAL, running: true });
  });

  it("pause 중에는 멈추고 resume 후 이어진다", async () => {
    const { token, id } = await setup();
    const c = await connect(token);
    clock.advance(3 * MIN);
    const p = await sendAndBox(c, "pause");
    expect(p).toMatchObject({ running: false, progressMs: 3 * MIN });
    expect(dbRow(id).p).toBe(3 * MIN);
    clock.advance(30 * MIN);
    expect((await getBox(token)).progressMs).toBe(3 * MIN);
    const r = await sendAndBox(c, "resume");
    expect(r).toMatchObject({ running: true, progressMs: 3 * MIN });
    clock.advance(2 * MIN);
    expect((await getBox(token)).progressMs).toBe(5 * MIN);
  });

  it("연결을 끊었다 다시 붙으면 이어진다 (10분 + 10분 = 상자)", async () => {
    const { token, id } = await setup();
    const a = await connect(token);
    clock.advance(10 * MIN);
    await closeConn(a, id);
    expect(dbRow(id)).toEqual({ p: 10 * MIN, b: 0 });
    clock.advance(60 * MIN); // 꺼져 있는 동안은 쌓이지 않는다.
    const b = await connect(token);
    expect(boxes(b)[0]).toMatchObject({ hasBox: false, progressMs: 10 * MIN, running: true });
    clock.advance(10 * MIN);
    await waitFor(() => boxes(b).some((m) => m.hasBox));
    const last = boxes(b).at(-1)!;
    expect(last).toEqual({ type: "box", hasBox: true, progressMs: 0, intervalMs: INTERVAL, running: false });
    expect(dbRow(id)).toEqual({ p: 0, b: 1 });
  });

  it("상자 보유 중에는 40분이 지나도 1개이고 progress 는 0", async () => {
    const { token, id } = await setup();
    const c = await connect(token);
    clock.advance(INTERVAL); // 지급
    await waitFor(() => boxes(c).some((m) => m.hasBox));
    clock.advance(40 * MIN);
    await new Promise((r) => setTimeout(r, 30));
    expect(boxes(c).filter((m) => m.hasBox)).toHaveLength(1);
    expect(await getBox(token)).toEqual({ hasBox: true, progressMs: 0, intervalMs: INTERVAL, running: false });
    expect(dbRow(id)).toEqual({ p: 0, b: 1 });
    await closeConn(c, id);
    expect(dbRow(id)).toEqual({ p: 0, b: 1 });
  });

  it("지급 순간(정확히 간격 시점)에 box 메시지를 보낸다", async () => {
    const { token } = await setup();
    const c = await connect(token);
    clock.advance(INTERVAL - 1);
    await new Promise((r) => setTimeout(r, 30));
    expect(boxes(c).some((m) => m.hasBox)).toBe(false);
    clock.advance(1);
    await waitFor(() => boxes(c).some((m) => m.hasBox));
  });

  it("스타팅을 고르기 전에는 시간이 흐르지 않고, 고르면 흐르기 시작한다", async () => {
    const { token } = await setup({ starter: false });
    const c = await connect(token);
    expect(boxes(c)[0]).toMatchObject({ running: false, progressMs: 0 });
    clock.advance(30 * MIN);
    expect(await getBox(token)).toMatchObject({ hasBox: false, progressMs: 0, running: false });
    const n = boxes(c).length;
    const offer = (await app.inject({ method: "GET", url: "/starter", headers: auth(token) })).json() as {
      candidates: { speciesId: number }[];
    };
    await app.inject({ method: "POST", url: "/starter/choose", headers: auth(token), payload: { speciesId: offer.candidates[0]!.speciesId } });
    expect(boxes(c).length).toBe(n + 1);
    expect(boxes(c).at(-1)).toMatchObject({ running: true, progressMs: 0 });
    clock.advance(4 * MIN);
    expect((await getBox(token)).progressMs).toBe(4 * MIN);
  });

  it("교체 연결에서 시간이 이중으로 쌓이지 않는다", async () => {
    const { token, id } = await setup();
    const a = await connect(token);
    clock.advance(5 * MIN);
    const b = await connect(token); // a 는 교체되어 닫힌다.
    await waitFor(() => a.msgs.some((m) => m.type === "session_replaced"));
    expect(boxes(b)[0]).toMatchObject({ progressMs: 5 * MIN, running: true });
    clock.advance(5 * MIN);
    expect((await getBox(token)).progressMs).toBe(10 * MIN);
    await closeConn(b, id);
    expect(dbRow(id).p).toBe(10 * MIN);
  });

  it("1분마다 체크포인트를 저장하고, 서버 종료 시에도 저장한다", async () => {
    const { token, id } = await setup();
    await connect(token);
    expect(dbRow(id).p).toBe(0);
    clock.advance(BOX_CHECKPOINT_MS);
    expect(dbRow(id).p).toBe(BOX_CHECKPOINT_MS);
    clock.advance(BOX_CHECKPOINT_MS * 2 + 30_000);
    expect(dbRow(id).p).toBe(BOX_CHECKPOINT_MS * 3);
    await app.close();
    expect(dbRow(id).p).toBe(BOX_CHECKPOINT_MS * 3 + 30_000);
  });

  it("pause 한 채로 연결해도(pause 먼저 도착) 시간이 흐르지 않는다", async () => {
    const { token } = await setup();
    const c = await connect(token);
    await sendAndBox(c, "pause");
    clock.advance(25 * MIN);
    expect(await getBox(token)).toMatchObject({ hasBox: false, progressMs: 0, running: false });
  });
});

describe("towns", () => {
  it("목록과 기본 선택(1), 선택 변경", async () => {
    const { token } = await setup();
    const r = (await app.inject({ method: "GET", url: "/towns", headers: auth(token) })).json() as TownsResponse;
    expect(r.towns).toHaveLength(9);
    expect(r.towns[0]).toEqual({ generation: 1, nameKo: "가짜마을1" });
    expect(r.selected).toBe(1);
    const put = await app.inject({ method: "PUT", url: "/town", headers: auth(token), payload: { generation: 5 } });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toEqual({ selected: 5 });
    expect(((await app.inject({ method: "GET", url: "/towns", headers: auth(token) })).json() as TownsResponse).selected).toBe(5);
  });

  it("없어진 마을(수록 범위 밖) 저장값은 첫 마을로 보정", async () => {
    const { token } = await setup();
    await app.inject({ method: "PUT", url: "/town", headers: auth(token), payload: { generation: 7 } });
    expect(effectiveTown({ towns: [1, 2, 3, 4, 5].map((g) => ({ generation: g, identifier: "x", nameKo: "x" })) }, 7)).toBe(1);
    expect(effectiveTown({ towns: [1, 2, 3, 4, 5].map((g) => ({ generation: g, identifier: "x", nameKo: "x" })) }, 5)).toBe(5);
  });

  it("범위 밖·잘못된 값은 400", async () => {
    const { token } = await setup();
    for (const generation of [0, 10, 1.5, "3", null]) {
      const r = await app.inject({ method: "PUT", url: "/town", headers: auth(token), payload: { generation } });
      expect(r.statusCode).toBe(400);
      expect(r.json()).toEqual({ error: "invalid_request" });
    }
  });

  it("스타팅 전에는 409 starter_required", async () => {
    const { token } = await setup({ starter: false });
    const r = await app.inject({ method: "PUT", url: "/town", headers: auth(token), payload: { generation: 2 } });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: "starter_required" });
  });

  it("운영자는 403, 토큰이 없으면 401", async () => {
    const { token } = await setup({ role: "admin", starter: false });
    for (const [method, url] of [["GET", "/towns"], ["PUT", "/town"], ["GET", "/box"]] as const) {
      const r = await app.inject({ method, url, headers: auth(token), payload: method === "PUT" ? { generation: 1 } : undefined });
      expect(r.statusCode).toBe(403);
    }
    expect((await app.inject({ method: "GET", url: "/box" })).statusCode).toBe(401);
  });
});

describe("친구 목록(roster)", () => {
  it("대표 포켓몬이 바뀌는 요청 뒤에는 60초를 기다리지 않고 곧 친구에게 새 목록을 보낸다", async () => {
    const { token: aliceToken, id: aliceId } = await setup();
    await createAccount(db, "bob", "password123", "player");
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer, trainer_name, trainer_name_key) SELECT id, 0, 0, 'dawn', login_id, lower(login_id) FROM accounts WHERE login_id = 'bob'`).run();
    const bobToken = ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "bob", password: "password123" } })).json() as LoginResponse).token;
    const bob = await connect(bobToken);
    await connect(aliceToken);
    const rosters = () => bob.msgs.filter((m): m is Extract<WsServerMessage, { type: "roster" }> => m.type === "roster");
    await waitFor(() => rosters().some((r) => r.players.some((p) => p.id === aliceId)));
    const lead = db.prepare(`SELECT representative_creature_id AS c FROM players WHERE id = ?`).get(aliceId) as { c: string };

    // 진화처럼 대표의 종이 바뀌고, 이어서 바꾸는 요청(대표 지정)이 성공한다.
    db.prepare(`UPDATE creatures SET species_id = 27 WHERE id = ?`).run(lead.c);
    const r = await app.inject({ method: "PUT", url: "/creatures/representative", headers: auth(aliceToken), payload: { creatureId: lead.c } });
    expect(r.statusCode).toBe(200);
    clock.advance(300);
    await waitFor(() => rosters().at(-1)!.players.some((p) => p.id === aliceId && p.speciesId === 27));
  });
  it("친구가 친 입력 횟수는 다른 접속자에게만 넘어가고(자기 자신 제외), 횟수는 상한으로 잘린다", async () => {
    const { token: aliceToken, id: aliceId } = await setup();
    await createAccount(db, "bob", "password123", "player");
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer, trainer_name, trainer_name_key) SELECT id, 0, 0, 'dawn', login_id, lower(login_id) FROM accounts WHERE login_id = 'bob'`).run();
    const bobToken = ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "bob", password: "password123" } })).json() as LoginResponse).token;
    const bob = await connect(bobToken);
    const alice = await connect(aliceToken);
    const rosters = () => bob.msgs.filter((m) => m.type === "roster");
    await waitFor(() => rosters().length > 0); // 앨리스가 roster 에 들어간 뒤여야 넘어간다
    const keys = (c: Conn) => c.msgs.filter((m) => (m as { type: string }).type === "keys");

    alice.ws.send(JSON.stringify({ type: "keys", n: 500, content: "a" }));
    await waitFor(() => keys(bob).length === 1);
    expect(keys(bob)[0]).toEqual({ type: "keys", id: aliceId, n: 20 });
    expect(keys(alice)).toEqual([]);

    // bob 은 대표 포켓몬이 없어 roster 에 없다: 보내도 앨리스에게 가지 않는다.
    bob.ws.send(JSON.stringify({ type: "keys", n: 3 }));
    await new Promise((r) => setTimeout(r, 50));
    expect(keys(alice)).toEqual([]);
  });
});
