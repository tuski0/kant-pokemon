import { beforeEach, describe, expect, it } from "vitest";
import { FAKE_EXPERIENCE } from "./fake-experience.js";
import type { LoadedGameData, SpeciesData } from "@kant/gamedata";
import type { CreaturesResponse, LoginResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { migrations } from "../src/db/migrations.js";
import { insertCreature } from "../src/starter.js";
import { sortFaintedToBack } from "../src/party.js";

function fakeData(): LoadedGameData {
  const species: SpeciesData[] = [1, 2, 3].map((id) => ({
    id,
    nameKo: `가짜종${id}`,
    nameEn: `fake${id}`,
    generation: 1,
    isLegendary: false,
    isMythical: false,
    growth: "medium-fast" as const,
    evolvesFromId: null,
    evolutionChainId: id,
    types: [1],
    baseStats: { hp: 1, atk: 1, def: 1, spa: 1, spd: 1, spe: 1 },
    abilities: { normal: [1], hidden: null },
  }));
  const natures = [{ id: 1, identifier: "n1", nameKo: "가짜성격", increasedStat: null, decreasedStat: null }];
  return {
    species,
    experience: FAKE_EXPERIENCE,
    types: [{ id: 1, identifier: "t1", nameKo: "가짜타입" }],
    abilities: [{ id: 1, identifier: "a1", nameKo: "가짜특성" }],
    natures,
    starters: [],
    towns: [],
    townCandidates: {},
    eggCandidates: [],
    review: [],
    speciesById: new Map(species.map((s) => [s.id, s])),
    typeById: new Map([[1, { id: 1, identifier: "t1", nameKo: "가짜타입" }]]),
    abilityById: new Map([[1, { id: 1, identifier: "a1", nameKo: "가짜특성" }]]),
    natureById: new Map(natures.map((n) => [n.id, n])),
  } as unknown as LoadedGameData;
}

let db: ReturnType<typeof openDb>;
let data: LoadedGameData;
const rng = () => 0;
const auth = (t: string) => ({ authorization: `Bearer ${t}` });

beforeEach(() => {
  db = openDb(":memory:");
  runMigrations(db);
  data = fakeData();
});

const setup = async (loginId = "alice") => {
  const app = buildApp(db, { gameData: data });
  await createAccount(db, loginId, "password123", "player");
  const accountId = (db.prepare(`SELECT id FROM accounts WHERE login_id = ?`).get(loginId) as { id: string }).id;
  const res = await app.inject({ method: "POST", url: "/auth/login", payload: { loginId, password: "password123" } });
  return { app, token: (res.json() as LoginResponse).token, accountId };
};
type Ctx = Awaited<ReturnType<typeof setup>>;
const give = (c: Ctx, n: number, t0 = 1000) =>
  Array.from({ length: n }, (_, i) => db.transaction(() => insertCreature(db, data, c.accountId, 1 + (i % 3), "box", rng, t0 + i, 1))());
const list = async (c: Ctx) =>
  (await c.app.inject({ method: "GET", url: "/creatures", headers: auth(c.token) })).json() as CreaturesResponse;
const move = (c: Ctx, creatureId: string, to: object) =>
  c.app.inject({ method: "PUT", url: "/creatures/move", headers: auth(c.token), payload: { creatureId, to } });
const rep = (c: Ctx, creatureId: string) =>
  c.app.inject({ method: "PUT", url: "/creatures/representative", headers: auth(c.token), payload: { creatureId } });

describe("new creature placement", () => {
  it("fills party up to 6, then box 1 from slot 0, then box 2 after 30", async () => {
    const c = await setup();
    const ids = give(c, 37);
    const r = await list(c);
    expect(r.party).toEqual(ids.slice(0, 6));
    expect(r.representativeId).toBe(ids[0]);
    expect(r.boxes[0]!.slots.every((s) => s !== null)).toBe(true);
    expect(r.boxes[0]!.slots[0]).toBe(ids[6]);
    expect(r.boxes[1]!.slots[0]).toBe(ids[36]);
    expect(r.boxes[1]!.slots[1]).toBeNull();
  });

  it("uses the lowest empty box slot", async () => {
    const c = await setup();
    const ids = give(c, 9);
    await move(c, ids[6]!, { kind: "box", box: 1, slot: 10 }); // 박스 안 이동으로 0번 칸이 빈다
    const [n] = give(c, 1);
    const r = await list(c);
    expect(r.boxes[0]!.slots[0]).toBe(n);
  });
});

describe("migration 10", () => {
  const insert = (d: ReturnType<typeof openDb>, id: string, at: number) =>
    d
      .prepare(
        `INSERT INTO creatures (id, account_id, species_id, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms)
         VALUES (?, 'a', 1, 1, 1, 0, 0,0,0,0,0,0, 'box', ?)`,
      )
      .run(id, at);
  const before = () => {
    const d = openDb(":memory:");
    runMigrations(d, migrations.filter((m) => m.version <= 9));
    d.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES ('a','a','x','player',0)`).run();
    return d;
  };

  it("converts: representative first, acquisition order, overflow to box 1 then box 2", () => {
    const d = before();
    d.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, representative_creature_id) VALUES ('a',0,0,'c3')`).run();
    for (let i = 1; i <= 38; i++) insert(d, `c${i}`, i);
    runMigrations(d);
    const q = (id: string) => d.prepare(`SELECT party_slot p, box_no b, box_slot s FROM creatures WHERE id = ?`).get(id);
    expect(q("c3")).toEqual({ p: 0, b: null, s: null });
    expect(q("c1")).toEqual({ p: 1, b: null, s: null });
    expect(q("c2")).toEqual({ p: 2, b: null, s: null });
    expect(q("c4")).toEqual({ p: 3, b: null, s: null });
    expect(q("c6")).toEqual({ p: 5, b: null, s: null });
    expect(q("c7")).toEqual({ p: null, b: 1, s: 0 });
    expect(q("c36")).toEqual({ p: null, b: 1, s: 29 });
    expect(q("c37")).toEqual({ p: null, b: 2, s: 0 });
  });

  it("without a representative uses acquisition order", () => {
    const d = before();
    insert(d, "c1", 1);
    insert(d, "c2", 2);
    runMigrations(d);
    expect(d.prepare(`SELECT party_slot p FROM creatures WHERE id = 'c2'`).get()).toEqual({ p: 1 });
  });
});

describe("move", () => {
  it("swaps inside the party and changes the representative", async () => {
    const c = await setup();
    const ids = give(c, 3);
    const res = await move(c, ids[2]!, { kind: "party", slot: 0 });
    expect(res.statusCode).toBe(200);
    const r = res.json() as CreaturesResponse;
    expect(r.party).toEqual([ids[2], ids[1], ids[0]]);
    expect(r.representativeId).toBe(ids[2]);
  });

  it("party -> empty box slot moves and compacts; box -> party appends", async () => {
    const c = await setup();
    const ids = give(c, 3);
    let r = (await move(c, ids[0]!, { kind: "box", box: 2, slot: 5 })).json() as CreaturesResponse;
    expect(r.party).toEqual([ids[1], ids[2]]);
    expect(r.representativeId).toBe(ids[1]);
    expect(r.boxes[1]!.slots[5]).toBe(ids[0]);
    r = (await move(c, ids[0]!, { kind: "party", slot: 5 })).json() as CreaturesResponse;
    expect(r.party).toEqual([ids[1], ids[2], ids[0]]);
  });

  it("box -> full party swaps with the chosen slot; box <-> box swap and move", async () => {
    const c = await setup();
    const ids = give(c, 9);
    let r = (await move(c, ids[6]!, { kind: "party", slot: 4 })).json() as CreaturesResponse;
    expect(r.party[4]).toBe(ids[6]);
    expect(r.boxes[0]!.slots[0]).toBe(ids[4]);
    r = (await move(c, ids[7]!, { kind: "box", box: 1, slot: 0 })).json() as CreaturesResponse;
    expect(r.boxes[0]!.slots.slice(0, 3)).toEqual([ids[7], ids[4], ids[8]]);
    r = (await move(c, ids[7]!, { kind: "box", box: 3, slot: 29 })).json() as CreaturesResponse;
    expect(r.boxes[2]!.slots[29]).toBe(ids[7]);
    expect(r.boxes[0]!.slots[0]).toBeNull();
  });

  it("box swap across boxes touches only the two creatures involved", async () => {
    const c = await setup();
    const ids = give(c, 12); // 파티 0~5, 박스 1 슬롯 0~5 = ids[6..11]
    await move(c, ids[11]!, { kind: "box", box: 2, slot: 3 });
    const before = await list(c);
    const r = (await move(c, ids[6]!, { kind: "box", box: 2, slot: 3 })).json() as CreaturesResponse;
    expect(r.boxes[1]!.slots[3]).toBe(ids[6]);
    expect(r.boxes[0]!.slots[0]).toBe(ids[11]);
    // 다른 포켓몬은 위치가 그대로
    expect(r.party).toEqual(before.party);
    for (let s = 1; s < 5; s++) expect(r.boxes[0]!.slots[s]).toBe(before.boxes[0]!.slots[s]);
    expect(r.boxes[0]!.slots.filter(Boolean)).toHaveLength(5);
  });

  it("rejects bad requests with 400/404/409", async () => {
    const c = await setup();
    const [a] = give(c, 1);
    expect((await move(c, a!, { kind: "box", box: 1, slot: 0 })).statusCode).toBe(409); // 파티가 비게 된다
    give(c, 1);
    expect((await move(c, a!, { kind: "party", slot: 4 })).statusCode).toBe(400); // 빈틈
    expect((await move(c, a!, { kind: "party", slot: 6 })).statusCode).toBe(400);
    expect((await move(c, a!, { kind: "box", box: 0, slot: 0 })).statusCode).toBe(400);
    expect((await move(c, a!, { kind: "box", box: 1, slot: 30 })).statusCode).toBe(400);
    expect((await move(c, a!, { kind: "box", box: 51, slot: 0 })).statusCode).toBe(400);
    expect((await move(c, a!, { kind: "x" })).statusCode).toBe(400);
    expect((await move(c, "nope", { kind: "party", slot: 0 })).statusCode).toBe(404);
    const other = await setup("bob");
    const [o] = give(other, 1);
    expect((await move(c, o!, { kind: "party", slot: 0 })).statusCode).toBe(404);
  });

  it("is safe to resend", async () => {
    const c = await setup();
    const ids = give(c, 8);
    const to = { kind: "box", box: 1, slot: 3 };
    const first = (await move(c, ids[1]!, to)).json();
    const second = await move(c, ids[1]!, to);
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(first);
    const party = { kind: "party", slot: 0 };
    const p1 = (await move(c, ids[5]!, party)).json();
    expect((await move(c, ids[5]!, party)).json()).toEqual(p1);
  });
});

describe("representative", () => {
  it("party member swaps with slot 0; box member is swapped when full or inserted at front", async () => {
    const c = await setup();
    const ids = give(c, 8);
    let r = (await rep(c, ids[3]!)).json() as CreaturesResponse;
    expect(r.party.slice(0, 4)).toEqual([ids[3], ids[1], ids[2], ids[0]]);
    r = (await rep(c, ids[6]!)).json() as CreaturesResponse; // 파티가 찼다: 0번과 교환
    expect(r.party[0]).toBe(ids[6]);
    expect(r.boxes[0]!.slots[0]).toBe(ids[3]);
    await move(c, ids[5]!, { kind: "box", box: 1, slot: 20 }); // 파티 5마리로
    r = (await rep(c, ids[3]!)).json() as CreaturesResponse; // 자리가 있다: 맨 앞에 끼움
    expect(r.party.length).toBe(6);
    expect(r.party[0]).toBe(ids[3]);
    expect(r.party[1]).toBe(ids[6]);
    const again = (await rep(c, ids[3]!)).json() as CreaturesResponse;
    expect(again.party).toEqual(r.party);
    expect(r.representativeId).toBe(ids[3]);
  });
});

describe("sortFaintedToBack (전투 뒤 기절한 포켓몬은 맨 뒤로)", () => {
  const hp = (id: string, v: number | null) => db.prepare(`UPDATE creatures SET cur_hp = ? WHERE id = ?`).run(v, id);

  it("대표가 기절하면 맨 뒤로, 나머지는 앞으로 당겨져 새 대표가 바뀐다", async () => {
    const c = await setup();
    const ids = give(c, 4);
    hp(ids[0]!, 0);
    db.transaction(() => sortFaintedToBack(db, c.accountId))();
    const r = await list(c);
    expect(r.party).toEqual([ids[1], ids[2], ids[3], ids[0]]);
    expect(r.representativeId).toBe(ids[1]);
  });

  it("여러 마리가 기절해도 서로의 원래 순서를 지키고 산 포켓몬도 순서를 지킨다", async () => {
    const c = await setup();
    const ids = give(c, 5);
    hp(ids[0]!, 0);
    hp(ids[2]!, 0);
    hp(ids[3]!, 0);
    db.transaction(() => sortFaintedToBack(db, c.accountId))();
    expect((await list(c)).party).toEqual([ids[1], ids[4], ids[0], ids[2], ids[3]]);
  });

  it("기절한 포켓몬이 없거나 모두 기절이면 순서가 그대로다", async () => {
    const c = await setup();
    const ids = give(c, 3);
    db.transaction(() => sortFaintedToBack(db, c.accountId))();
    expect((await list(c)).party).toEqual(ids);
    for (const id of ids) hp(id, 0);
    db.transaction(() => sortFaintedToBack(db, c.accountId))();
    expect((await list(c)).party).toEqual(ids);
  });

  it("박스의 기절한 포켓몬은 건드리지 않는다", async () => {
    const c = await setup();
    const ids = give(c, 8);
    hp(ids[7]!, 0);
    hp(ids[1]!, 0);
    db.transaction(() => sortFaintedToBack(db, c.accountId))();
    const r = await list(c);
    expect(r.party).toEqual([ids[0], ids[2], ids[3], ids[4], ids[5], ids[1]]);
    expect(r.boxes[0]!.slots.slice(0, 2)).toEqual([ids[6], ids[7]]);
  });
});
