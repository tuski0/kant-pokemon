import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LoginResponse } from "@kant/shared";
import type { LoadedGameData, SpeciesData } from "@kant/gamedata";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

function fakeData(): LoadedGameData {
  const species: SpeciesData[] = Array.from({ length: 27 }, (_, i) => ({
    id: i + 1,
    nameKo: `가짜종${i + 1}`,
    nameEn: `fake${i + 1}`,
    generation: Math.floor(i / 3) + 1,
    isLegendary: false,
    isMythical: false,
    evolvesFromId: null,
    evolutionChainId: i + 1,
    types: [1],
    baseStats: { hp: 1, atk: 1, def: 1, spa: 1, spd: 1, spe: 1 },
    abilities: { normal: [1], hidden: null },
    growth: "medium-fast" as const,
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
    experience: FAKE_EXPERIENCE,
    species,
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
const apps: BuiltApp[] = [];
const rng = (n: number) => (n === 100 ? 50 : 0);
const auth = (t: string) => ({ authorization: `Bearer ${t}` });

beforeEach(() => {
  db = openDb(":memory:");
  runMigrations(db);
});
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close().catch(() => {});
});

let app: BuiltApp;
async function setup() {
  app = buildApp(db, { gameData: fakeData(), rng, wsAuthTimeoutMs: 60_000, wsPingIntervalMs: 600_000 });
  apps.push(app);
  return app;
}
async function player(name: string, role: "player" | "admin" = "player") {
  const created = await createAccount(db, name, "password123", role);
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer, trainer_name, trainer_name_key) SELECT id, 0, 0, 'lucas', login_id, lower(login_id) FROM accounts WHERE login_id = ? ON CONFLICT(id) DO UPDATE SET trainer = 'lucas', trainer_name = excluded.trainer_name, trainer_name_key = excluded.trainer_name_key`).run(name);
  const id = created.ok ? created.account.id : "";
  const token = (
    (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: name, password: "password123" } })).json() as LoginResponse
  ).token;
  if (role === "player") {
    const offer = (await app.inject({ method: "GET", url: "/starter", headers: auth(token) })).json() as { candidates: { speciesId: number }[] };
    await app.inject({ method: "POST", url: "/starter/choose", headers: auth(token), payload: { speciesId: offer.candidates[0]!.speciesId } });
  }
  return { token, id };
}
const act = (token: string, body: unknown) => app.inject({ method: "POST", url: "/actions", headers: auth(token), payload: body as object });
const state = async (token: string) =>
  ((await app.inject({ method: "GET", url: "/actions/state", headers: auth(token) })).json() as { lastSeq: number }).lastSeq;
const balanceOf = (id: string) => (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(id) as { b: number }).b;
const creatures = (id: string) => (db.prepare(`SELECT COUNT(*) AS c FROM creatures WHERE account_id = ?`).get(id) as { c: number }).c;
const giveBox = (id: string, balance = 1000) =>
  db.prepare(`UPDATE players SET has_box = 1, progress_ms = 0, input_balance = ? WHERE id = ?`).run(balance, id);

describe("액션 시퀀스 큐", () => {
  it("state 는 처음 0", async () => {
    await setup();
    const { token } = await player("alice");
    expect(await state(token)).toBe(0);
  });

  it("seq 1 input.sync 처리, lastSeq 1", async () => {
    await setup();
    const { token, id } = await player("alice");
    const r = await act(token, { seq: 1, kind: "input.sync", payload: { delta: 50 } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ seq: 1, ok: true, result: { accepted: 50, duplicate: false } });
    expect(await state(token)).toBe(1);
    expect(balanceOf(id)).toBe(50);
  });

  it("같은 seq 재전송은 같은 응답, 잔액은 한 번만", async () => {
    await setup();
    const { token, id } = await player("alice");
    const a = await act(token, { seq: 1, kind: "input.sync", payload: { delta: 50 } });
    const b = await act(token, { seq: 1, kind: "input.sync", payload: { delta: 50 } });
    expect(b.statusCode).toBe(200);
    expect(b.json()).toEqual(a.json());
    expect(balanceOf(id)).toBe(50);
    expect(await state(token)).toBe(1);
  });

  it("seq 건너뜀은 409 seq_gap + expected, 처리·저장 안 함", async () => {
    await setup();
    const { token, id } = await player("alice");
    const r = await act(token, { seq: 3, kind: "input.sync", payload: { delta: 50 } });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: "seq_gap", expected: 1 });
    expect(await state(token)).toBe(0);
    expect(balanceOf(id)).toBe(0);
    expect((db.prepare(`SELECT COUNT(*) AS c FROM actions`).get() as { c: number }).c).toBe(0);
  });

  it("같은 seq 다른 kind 는 409 seq_conflict", async () => {
    await setup();
    const { token } = await player("alice");
    await act(token, { seq: 1, kind: "input.sync", payload: { delta: 5 } });
    const r = await act(token, { seq: 1, kind: "box.open", payload: {} });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: "seq_conflict" });
  });

  it("box.open 성공: 차감·지급·번호 소비", async () => {
    await setup();
    const { token, id } = await player("alice");
    giveBox(id, 1250);
    const before = creatures(id);
    const r = await act(token, { seq: 1, kind: "box.open", payload: {} });
    expect(r.json()).toMatchObject({ seq: 1, ok: true, result: { inputBalance: 250, reward: { kind: "creature" } } });
    expect(creatures(id)).toBe(before + 1);
    expect(await state(token)).toBe(1);
  });

  it("box.open 실패(no_box)도 번호 소비, 재전송하면 같은 실패", async () => {
    await setup();
    const { token, id } = await player("alice");
    db.prepare(`UPDATE players SET has_box = 0 WHERE id = ?`).run(id);
    const a = await act(token, { seq: 1, kind: "box.open", payload: {} });
    expect(a.statusCode).toBe(200);
    expect(a.json()).toEqual({ seq: 1, ok: false, error: "no_box" });
    expect(await state(token)).toBe(1);
    giveBox(id, 5000); // 이후 상자가 생겨도 같은 번호는 같은 실패
    const b = await act(token, { seq: 1, kind: "box.open", payload: {} });
    expect(b.json()).toEqual(a.json());
    expect(balanceOf(id)).toBe(5000);
  });

  it("box.open 잔액 부족은 detail.inputBalance", async () => {
    await setup();
    const { token, id } = await player("alice");
    giveBox(id, 10);
    const r = await act(token, { seq: 1, kind: "box.open", payload: {} });
    expect(r.json()).toEqual({ seq: 1, ok: false, error: "not_enough_input", detail: { inputBalance: 10 } });
    expect(await state(token)).toBe(1);
    expect(balanceOf(id)).toBe(10);
  });

  it("input.sync 후 box.open 이 순서대로 잔액을 반영", async () => {
    await setup();
    const { token, id } = await player("alice");
    giveBox(id, 900);
    await act(token, { seq: 1, kind: "input.sync", payload: { delta: 150 } });
    const r = await act(token, { seq: 2, kind: "box.open", payload: {} });
    expect(r.json()).toMatchObject({ seq: 2, ok: true, result: { inputBalance: 50 } });
    expect(balanceOf(id)).toBe(50);
    expect(await state(token)).toBe(2);
  });

  it("계정 간 seq 는 독립", async () => {
    await setup();
    const a = await player("alice");
    const b = await player("bob");
    await act(a.token, { seq: 1, kind: "input.sync", payload: { delta: 10 } });
    await act(a.token, { seq: 2, kind: "input.sync", payload: { delta: 10 } });
    expect(await state(a.token)).toBe(2);
    expect(await state(b.token)).toBe(0);
    const r = await act(b.token, { seq: 1, kind: "input.sync", payload: { delta: 10 } });
    expect(r.statusCode).toBe(200);
    expect(balanceOf(b.id)).toBe(10);
  });

  it("모르는 kind·형식 오류는 400, 번호 소비 안 함", async () => {
    await setup();
    const { token } = await player("alice");
    expect((await act(token, { seq: 1, kind: "nope", payload: {} })).json()).toEqual({ error: "unknown_kind" });
    expect((await act(token, { seq: 1, kind: "input.sync", payload: { delta: -1 } })).statusCode).toBe(400);
    expect((await act(token, { seq: 0, kind: "input.sync", payload: { delta: 1 } })).statusCode).toBe(400);
    expect((await act(token, { seq: 1.5, kind: "input.sync", payload: { delta: 1 } })).statusCode).toBe(400);
    expect((await act(token, { seq: 1, kind: "input.sync" })).statusCode).toBe(400);
    expect((await act(token, {})).statusCode).toBe(400);
    expect(await state(token)).toBe(0);
    expect((await act(token, { seq: 1, kind: "input.sync", payload: { delta: 1 } })).statusCode).toBe(200);
  });

  it("기존 /box/open requestId 경로와 함께 써도 중복 지급 없음", async () => {
    await setup();
    const { token, id } = await player("alice");
    giveBox(id, 1000);
    const before = creatures(id);
    const legacy = await app.inject({ method: "POST", url: "/box/open", headers: auth(token), payload: { requestId: "r1" } });
    expect(legacy.statusCode).toBe(200);
    const r = await act(token, { seq: 1, kind: "box.open", payload: {} });
    expect(r.json()).toMatchObject({ ok: false, error: "no_box" });
    await app.inject({ method: "POST", url: "/box/open", headers: auth(token), payload: { requestId: "r1" } });
    expect(creatures(id)).toBe(before + 1);
    expect(balanceOf(id)).toBe(0);
  });

  it("401 / 403", async () => {
    await setup();
    expect((await app.inject({ method: "POST", url: "/actions", payload: { seq: 1, kind: "input.sync", payload: { delta: 1 } } })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/actions/state" })).statusCode).toBe(401);
    const admin = await player("boss", "admin");
    expect((await act(admin.token, { seq: 1, kind: "input.sync", payload: { delta: 1 } })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: "/actions/state", headers: auth(admin.token) })).statusCode).toBe(403);
  });
});
