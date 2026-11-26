import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, LoadedMoveData, MoveInfo, SpeciesData } from "@kant/gamedata";
import { TRADE_INVITE_TIMEOUT_MS, TRADE_TOTAL_MS, type DuelWsMessage, type LoginResponse, type TradeWsMessage } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { DuelManager } from "../src/duel.js";
import { TradeError, TradeManager } from "../src/trade.js";
import { listCreatures } from "../src/starter.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const species: SpeciesData[] = Array.from({ length: 10 }, (_, i) => ({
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
const mv = (o: Partial<MoveInfo>): MoveInfo => ({
  id: 1, identifier: "tackle", nameKo: "몸통박치기", typeId: 1, power: 40, pp: 35, accuracy: 100, priority: 0, damageClass: "physical", target: 10, metaCategory: 0,
  ailment: 0, ailmentChance: 0, flinchChance: 0, statChance: 0, drain: 0, healing: 0, critRate: 0, minHits: null, maxHits: null, statChanges: [], ...o,
});
const tackle = mv({});
const moves = {
  moves: [tackle],
  learnsets: Object.fromEntries(species.map((s) => [String(s.id), [[1, 1]]])),
  typeChart: {},
  baseExp: {},
  moveById: new Map([[1, tackle]]),
} as unknown as LoadedMoveData;

let db: ReturnType<typeof openDb>;
let now: number;
let sent: [string, TradeWsMessage][];
let connected: Set<string>;
let pos: Record<string, { x: number; y: number } | null>;
let mgr: TradeManager;
let duels: DuelManager;
let A: string;
let B: string;
let n = 0;
const rng = { int: (k: number) => Math.min(0, k - 1) };

const addCreature = (acc: string, slot: number | null, speciesId = 1, level = 20) => {
  const id = `c${++n}`;
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
     VALUES (?, ?, ?, ?, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, ?)`,
  ).run(id, acc, speciesId, level, FAKE_EXPERIENCE["medium-fast"][level - 1], slot);
  if (slot === null) {
    // 박스 1번에 차례로 넣는다(교환은 박스 포켓몬끼리).
    const k = (db.prepare(`SELECT COUNT(*) AS n FROM creatures WHERE account_id = ? AND box_no IS NOT NULL`).get(acc) as { n: number }).n;
    db.prepare(`UPDATE creatures SET box_no = 1, box_slot = ? WHERE id = ?`).run(k, id);
  }
  return id;
};
type Row = { account_id: string; party_slot: number | null; box_no: number | null; box_slot: number | null; traded: number; original_trainer_name: string | null };
const row = (id: string) => db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as Row;
const msgs = (to: string, type: string) => sent.filter(([t, m]) => t === to && m.type === type).map(([, m]) => m);
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof TradeError) return e.code;
    throw e;
  }
  return null;
};
const begin = () => {
  const { inviteId } = mgr.invite(A, B);
  return mgr.accept(B, inviteId);
};
let a0: string, a1: string, a2: string, b0: string, b1: string, b2: string;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  await createAccount(db, "bob", "password123", "player", 0);
  A = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  B = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'bob'`).get() as { id: string }).id;
  now = 1_000_000;
  sent = [];
  connected = new Set([A, B]);
  pos = { [A]: { x: 10, y: 10 }, [B]: { x: 11, y: 10 } };
  const reg = { sendToAccount: (id: string, m: TradeWsMessage) => (sent.push([id, m]), true), isConnected: (id: string) => connected.has(id) };
  const presence = { positionOf: (id: string) => pos[id] ?? null };
  duels = new DuelManager(db, { data, moves, rng, now: () => now }, { sendToAccount: (_id: string, _m: DuelWsMessage) => true, isConnected: (id: string) => connected.has(id) }, presence, {
    tradeBusy: (id) => mgr.busy(id),
  });
  mgr = new TradeManager(db, data, reg, presence, () => now, { duelBusy: (id) => duels.busy(id) });
  a0 = addCreature(A, 0, 1);
  a1 = addCreature(A, null, 2); // 박스 1번 0칸
  a2 = addCreature(A, null, 3); // 박스 1번 1칸
  b0 = addCreature(B, 0, 4);
  b1 = addCreature(B, null, 5);
  b2 = addCreature(B, null, 6);
});

describe("교환 신청", () => {
  it("나란히 선 두 사람만 신청할 수 있고, 상대에게 trade_invite 가 간다", () => {
    expect(err(() => mgr.invite(A, A))).toBe("self_trade");
    expect(err(() => mgr.invite(A, "nobody"))).toBe("target_not_found");
    pos[B] = { x: 12, y: 10 };
    expect(err(() => mgr.invite(A, B))).toBe("not_adjacent");
    pos[B] = null; // 건물 안
    expect(err(() => mgr.invite(A, B))).toBe("not_in_field");
    pos[B] = { x: 10, y: 11 };
    connected.delete(B);
    expect(err(() => mgr.invite(A, B))).toBe("target_offline");
    connected.add(B);
    const r = mgr.invite(A, B);
    expect(r.expiresInMs).toBe(TRADE_INVITE_TIMEOUT_MS);
    expect(msgs(B, "trade_invite")).toMatchObject([{ inviteId: r.inviteId, fromId: A }]);
    expect(err(() => mgr.invite(A, B))).toBe("invite_pending");
  });

  it("야생 전투 중이거나 박스에 내놓을 포켓몬이 없으면 신청할 수 없다", () => {
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(B);
    expect(err(() => mgr.invite(A, B))).toBe("in_wild_battle");
    db.prepare(`DELETE FROM wild_battles`).run();
    // 박스 포켓몬을 모두 파티로 올리면 내놓을 것이 없다
    db.prepare(`UPDATE creatures SET party_slot = 1, box_no = NULL, box_slot = NULL WHERE id = ?`).run(a1);
    db.prepare(`UPDATE creatures SET party_slot = 2, box_no = NULL, box_slot = NULL WHERE id = ?`).run(a2);
    expect(err(() => mgr.invite(A, B))).toBe("no_tradable");
  });

  it("거절·시간 초과·신청자 취소는 양쪽에 trade_cancelled 가 간다", () => {
    const { inviteId } = mgr.invite(A, B);
    expect(err(() => mgr.decline(A, inviteId))).toBe("no_invite");
    mgr.decline(B, inviteId);
    expect(msgs(A, "trade_cancelled")).toMatchObject([{ reason: "declined" }]);
    expect(msgs(B, "trade_cancelled")).toMatchObject([{ reason: "declined" }]);
    sent.length = 0;
    const r2 = mgr.invite(A, B);
    now += TRADE_INVITE_TIMEOUT_MS;
    mgr.tick();
    expect(msgs(A, "trade_cancelled")).toMatchObject([{ reason: "timeout", inviteId: r2.inviteId }]);
    const r3 = mgr.invite(A, B);
    mgr.cancel(A, { inviteId: r3.inviteId });
    expect(msgs(B, "trade_cancelled")).toMatchObject([{ reason: "timeout" }, { reason: "cancelled" }]);
  });
});

describe("선택 규칙", () => {
  it("파티(대표 포함)·남의 포켓몬은 내놓을 수 없고 박스 포켓몬만 된다", () => {
    const v = begin();
    const t = v.tradeId;
    const px = addCreature(A, 3, 7); // 파티 3번 칸
    expect(err(() => mgr.offer(A, { tradeId: t, creatureId: a0 }))).toBe("not_in_box");
    expect(err(() => mgr.offer(A, { tradeId: t, creatureId: px }))).toBe("not_in_box");
    expect(err(() => mgr.offer(A, { tradeId: t, creatureId: b1 }))).toBe("creature_not_found");
    expect(err(() => mgr.offer(A, { tradeId: t, creatureId: "nope" }))).toBe("creature_not_found");
    expect(err(() => mgr.offer(A, { tradeId: "x", creatureId: a1 }))).toBe("no_trade");
    expect(err(() => mgr.offer(A, { tradeId: t }))).toBe("invalid_request");
    expect(mgr.offer(A, { tradeId: t, creatureId: a1 }).view).toMatchObject({ myOfferId: a1, phase: "choose", foeChosen: false, foeMon: null });
  });

  it("양쪽이 고르기 전에는 확인할 수 없고, 고르면 서로의 정보가 보인다. 다시 고르면 확인이 풀린다", () => {
    const t = begin().tradeId;
    expect(err(() => mgr.confirm(A, { tradeId: t }))).toBe("not_chosen");
    mgr.offer(A, { tradeId: t, creatureId: a1 });
    expect(msgs(B, "trade_update")).toMatchObject([{ view: { foeChosen: true, foeMon: null, phase: "choose" } }]);
    mgr.offer(B, { tradeId: t, creatureId: b2 });
    const upd = msgs(A, "trade_update").at(-1) as { view: { phase: string; foeMon: { nameKo: string; level: number } } };
    expect(upd.view).toMatchObject({ phase: "confirm", foeMon: { nameKo: "종6", level: 20 } });
    mgr.confirm(A, { tradeId: t });
    expect((mgr.getState(B).trade)).toMatchObject({ foeConfirmed: true, myConfirmed: false });
    mgr.offer(B, { tradeId: t, creatureId: b1 }); // B 가 바꾸면 A 의 확인이 풀린다
    expect(mgr.getState(A).trade).toMatchObject({ myConfirmed: false, foeMon: { nameKo: "종5" } });
    // 같은 것을 다시 보내도 확인이 풀리지 않는다
    mgr.confirm(A, { tradeId: t });
    mgr.offer(A, { tradeId: t, creatureId: a1 });
    expect(mgr.getState(A).trade).toMatchObject({ myConfirmed: true });
  });
});

describe("커밋", () => {
  it("둘 다 확인해야 맞바뀐다: 서로 내놓은 박스 칸, 소유자, 원래 주인 기록", () => {
    const t = begin().tradeId;
    mgr.offer(A, { tradeId: t, creatureId: a2 }); // A 의 박스 1번 1칸
    mgr.offer(B, { tradeId: t, creatureId: b1 }); // B 의 박스 1번 0칸
    const first = mgr.confirm(A, { tradeId: t });
    expect(first.end).toBeNull();
    expect(row(a2)).toMatchObject({ account_id: A, box_no: 1, box_slot: 1, traded: 0 });
    const done = mgr.confirm(B, { tradeId: t });
    expect(done.end).toMatchObject({ result: "done", gave: { id: b1, nameKo: "종5" }, got: { id: a2, nameKo: "종3" } });
    // 받은 포켓몬은 상대가 내놓은 자리(상대 박스의 그 칸)로 들어간다
    expect(row(a2)).toMatchObject({ account_id: B, party_slot: null, box_no: 1, box_slot: 0, traded: 1, original_trainer_name: "alice" });
    expect(row(b1)).toMatchObject({ account_id: A, party_slot: null, box_no: 1, box_slot: 1, traded: 1, original_trainer_name: "bob" });
    // 나머지는 그대로(파티·대표 포함)
    expect(row(a0)).toMatchObject({ account_id: A, party_slot: 0, traded: 0, original_trainer_name: null });
    expect(row(a1)).toMatchObject({ account_id: A, box_no: 1, box_slot: 0 });
    expect(row(b2)).toMatchObject({ account_id: B, box_no: 1, box_slot: 1 });
    // 양쪽 파티는 그대로, 박스 칸만 맞바뀐다
    expect(listCreatures(db, data, A).party).toEqual([a0]);
    expect(listCreatures(db, data, B).party).toEqual([b0]);
    expect(listCreatures(db, data, A).boxes?.[0]?.slots.slice(0, 2)).toEqual([a1, b1]);
    expect(listCreatures(db, data, B).boxes?.[0]?.slots.slice(0, 2)).toEqual([a2, b2]);
    expect(listCreatures(db, data, A).creatures.find((c) => c.id === b1)).toMatchObject({ traded: true, originalTrainerName: "bob" });
    expect(listCreatures(db, data, A).creatures.find((c) => c.id === a1)!.traded).toBeUndefined();
    expect(msgs(A, "trade_end")).toMatchObject([{ end: { result: "done", got: { id: b1 } } }]);
    expect(msgs(B, "trade_end")).toMatchObject([{ end: { result: "done", got: { id: a2 } } }]);
    expect(mgr.active(A)).toBe(false);
    // 도감: 교환으로 받은 종은 잡은 것으로 기록된다(내가 준 종은 새로 기록되지 않는다)
    const caught = (acc: string) => (db.prepare(`SELECT species_id AS s FROM pokedex WHERE account_id = ? AND caught_at_ms IS NOT NULL ORDER BY species_id`).all(acc) as { s: number }[]).map((r) => r.s);
    expect(caught(A)).toEqual([5]);
    expect(caught(B)).toEqual([3]);
  });

  it("재전송해도 두 번 처리되지 않는다(되돌려 받은 포켓몬의 어버이는 유지)", () => {
    const t = begin().tradeId;
    mgr.offer(A, { tradeId: t, creatureId: a1 });
    mgr.offer(B, { tradeId: t, creatureId: b1 });
    mgr.confirm(A, { tradeId: t });
    const d1 = mgr.confirm(B, { tradeId: t });
    const again = mgr.confirm(B, { tradeId: t });
    const again2 = mgr.confirm(A, { tradeId: t });
    expect(again.end).toEqual(d1.end);
    expect(again2.end).toMatchObject({ result: "done", got: { id: b1 } });
    expect(mgr.offer(A, { tradeId: t, creatureId: a2 }).end).toMatchObject({ result: "done" });
    expect(row(a1)).toMatchObject({ account_id: B, box_no: 1, box_slot: 0 });
    expect(row(b1)).toMatchObject({ account_id: A, box_no: 1, box_slot: 0 });
    // 같은 두 마리를 다시 교환하면 어버이는 처음 주인 그대로
    const t2 = begin().tradeId;
    mgr.offer(A, { tradeId: t2, creatureId: b1 });
    mgr.offer(B, { tradeId: t2, creatureId: a1 });
    mgr.confirm(A, { tradeId: t2 });
    mgr.confirm(B, { tradeId: t2 });
    expect(row(a1)).toMatchObject({ account_id: A, original_trainer_name: "alice" });
    expect(row(b1)).toMatchObject({ account_id: B, original_trainer_name: "bob" });
  });

  it("한쪽만 확인하고 다른 쪽이 아니요/취소하면 아무것도 바뀌지 않는다", () => {
    const t = begin().tradeId;
    mgr.offer(A, { tradeId: t, creatureId: a1 });
    mgr.offer(B, { tradeId: t, creatureId: b1 });
    mgr.confirm(A, { tradeId: t });
    const c = mgr.cancel(B, { tradeId: t });
    expect(c.end).toMatchObject({ result: "cancelled", reason: "declined" });
    expect(msgs(A, "trade_end")).toMatchObject([{ end: { result: "cancelled", reason: "declined" } }]);
    expect(row(a1)).toMatchObject({ account_id: A, box_no: 1, box_slot: 0, traded: 0 });
    expect(row(b1)).toMatchObject({ account_id: B, box_no: 1, box_slot: 0, traded: 0 });
    expect(err(() => mgr.confirm(B, { tradeId: t }))).toBeNull(); // 끝난 교환: 재전송은 결과를 돌려준다
    expect(mgr.confirm(B, { tradeId: t }).end).toMatchObject({ result: "cancelled" });
    expect(row(a1).account_id).toBe(A);
  });

  it("커밋 중 두 번째 갱신이 실패하면 전부 롤백되고 교환은 취소된다", () => {
    const t = begin().tradeId;
    mgr.offer(A, { tradeId: t, creatureId: a1 });
    mgr.offer(B, { tradeId: t, creatureId: b1 });
    db.exec(`CREATE TRIGGER boom BEFORE UPDATE OF traded ON creatures WHEN NEW.id = '${b1}' BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    mgr.confirm(A, { tradeId: t });
    const r = mgr.confirm(B, { tradeId: t });
    expect(r.end).toMatchObject({ result: "cancelled", reason: "failed" });
    expect(row(a1)).toMatchObject({ account_id: A, box_no: 1, box_slot: 0, traded: 0, original_trainer_name: null });
    expect(row(b1)).toMatchObject({ account_id: B, box_no: 1, box_slot: 0, traded: 0, original_trainer_name: null });
    expect(mgr.active(A)).toBe(false);
  });

  it("커밋 직전 검증: 내놓은 포켓몬이 박스를 떠났으면(파티로 올라갔으면) 취소된다", () => {
    const t = begin().tradeId;
    mgr.offer(A, { tradeId: t, creatureId: a1 });
    mgr.offer(B, { tradeId: t, creatureId: b1 });
    mgr.confirm(A, { tradeId: t });
    db.prepare(`UPDATE creatures SET party_slot = 3, box_no = NULL, box_slot = NULL WHERE id = ?`).run(b1); // 막은 API 를 우회한 경우를 흉내
    expect(mgr.confirm(B, { tradeId: t }).end).toMatchObject({ result: "cancelled", reason: "failed" });
    expect(row(a1)).toMatchObject({ account_id: A, box_no: 1, box_slot: 0, traded: 0 });
  });
});

describe("제한시간·끊김", () => {
  it("수락 뒤 90초가 지나면 취소된다", () => {
    const t = begin().tradeId;
    mgr.offer(A, { tradeId: t, creatureId: a1 });
    now += TRADE_TOTAL_MS - 1;
    mgr.tick();
    expect(mgr.active(A)).toBe(true);
    now += 1;
    mgr.tick();
    expect(mgr.active(A)).toBe(false);
    expect(msgs(B, "trade_end")).toMatchObject([{ end: { result: "cancelled", reason: "timeout" } }]);
    expect(row(a1).account_id).toBe(A);
  });

  it("연결이 끊기면 즉시 취소되고 상대에게 알려진다", () => {
    const t = begin().tradeId;
    mgr.offer(A, { tradeId: t, creatureId: a1 });
    mgr.offer(B, { tradeId: t, creatureId: b1 });
    mgr.confirm(A, { tradeId: t });
    mgr.onDisconnect(B);
    expect(msgs(A, "trade_end")).toMatchObject([{ end: { result: "cancelled", reason: "offline" } }]);
    expect(mgr.getState(A)).toMatchObject({ trade: null, lastEnd: { reason: "offline", tradeId: t } });
    expect(row(b1)).toMatchObject({ account_id: B, traded: 0 });
    // 신청 중에 끊겨도 마찬가지
    const { inviteId } = mgr.invite(A, B);
    mgr.onDisconnect(A);
    expect(msgs(B, "trade_cancelled").at(-1)).toMatchObject({ inviteId, reason: "offline" });
  });
});

describe("대전과의 상호 배타", () => {
  it("교환 중·신청 중이면 대전 신청이 거절되고, 대전 중이면 교환 신청이 거절된다", () => {
    const { inviteId } = mgr.invite(A, B);
    let code: string | null = null;
    try {
      duels.invite(A, B);
    } catch (e) {
      code = (e as { code: string }).code;
    }
    expect(code).toBe("already_in_trade");
    mgr.decline(B, inviteId);
    const di = duels.invite(A, B);
    expect(err(() => mgr.invite(B, A))).toBe("already_in_duel");
    duels.decline(B, di.inviteId);
    const t = begin();
    expect(t.phase).toBe("choose");
    let code2: string | null = null;
    try {
      duels.invite(B, A);
    } catch (e) {
      code2 = (e as { code: string }).code;
    }
    expect(code2).toBe("already_in_trade");
  });
});

describe("HTTP·WebSocket 통합: 교환 중 막히는 요청", () => {
  let app: BuiltApp;
  afterEach(async () => {
    await app.close();
  });

  it("신청 → 수락 → 선택 → 확인이 서버를 통해 돌고, 교환 중에는 상태를 바꾸는 API 가 막힌다", async () => {
    db = openDb(":memory:");
    runMigrations(db);
    let clock = 5_000_000;
    app = buildApp(db, {
      wsAuthTimeoutMs: 1000,
      wsPingIntervalMs: 60_000,
      gameData: data,
      moveData: moves,
      clock: { now: () => clock, setTimeout, clearTimeout, setInterval: () => null, clearInterval: () => undefined },
    });
    await createAccount(db, "alice", "password123", "player", 0);
    await createAccount(db, "bob", "password123", "player", 0);
    const tokens: Record<string, string> = {};
    const got: Record<string, { type: string; [k: string]: unknown }[]> = { alice: [], bob: [] };
    const socks: Record<string, { send(s: string): void; close(): void }> = {};
    const ids: Record<string, string> = {};
    await app.ready();
    for (const nm of ["alice", "bob"]) {
      const lr = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: nm, password: "password123" } })).json() as LoginResponse;
      ids[nm] = lr.account.id;
      tokens[nm] = lr.token;
      const ws = await app.injectWS("/ws");
      ws.on("message", (d: Buffer) => got[nm]!.push(JSON.parse(d.toString())));
      ws.send(JSON.stringify({ type: "auth", token: lr.token }));
      socks[nm] = ws;
    }
    const waitFor = async (nm: string, type: string) => {
      for (let i = 0; i < 300; i++) {
        const k = got[nm]!.findIndex((m) => m.type === type);
        if (k >= 0) return got[nm]!.splice(k, 1)[0]!;
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error(`timeout ${nm} ${type}`);
    };
    await waitFor("alice", "ready");
    await waitFor("bob", "ready");
    A = ids.alice!;
    B = ids.bob!;
    const x0 = addCreature(A, 0, 1);
    const x1 = addCreature(A, null, 2);
    const y0 = addCreature(B, 0, 3);
    const y1 = addCreature(B, null, 4);
    const call = (nm: string, method: "GET" | "POST" | "PUT", url: string, payload?: object) =>
      app.inject({ method, url, headers: { authorization: `Bearer ${tokens[nm]}` }, payload });
    const pos2 = async (nm: string, x: number, y: number) => {
      clock += 100;
      socks[nm]!.send(JSON.stringify({ type: "pos", x, y, dir: "right", mode: "walk", ms: 0 }));
      await new Promise((r) => setTimeout(r, 40));
    };
    expect((await call("alice", "POST", "/trade/invite", { targetId: B })).json()).toEqual({ error: "not_in_field" });
    await pos2("alice", 20, 20);
    await pos2("bob", 21, 20);
    const inv = (await call("alice", "POST", "/trade/invite", { targetId: B })).json() as { inviteId: string };
    expect(await waitFor("bob", "trade_invite")).toMatchObject({ inviteId: inv.inviteId, fromId: A });
    // 신청 중에는 야생 전투·대전 신청이 막힌다
    expect((await call("bob", "POST", "/wild/start", { section: 1 })).json()).toEqual({ error: "trade_active" });
    expect((await call("bob", "POST", "/duel/invite", { targetId: A })).json()).toEqual({ error: "already_in_trade" });
    const acc = (await call("bob", "POST", "/trade/accept", { inviteId: inv.inviteId })).json() as { view: { tradeId: string } };
    const tradeId = acc.view.tradeId;
    await waitFor("alice", "trade_start");
    const locked = { error: "trade_active" };
    expect((await call("alice", "POST", "/bag/use", { item: "potion", creatureId: x1 })).json()).toEqual(locked);
    expect((await call("alice", "POST", "/center/heal")).json()).toEqual(locked);
    expect((await call("alice", "POST", `/creatures/${x1}/evolve`, { to: 2 })).json()).toEqual(locked);
    expect((await call("alice", "POST", `/creatures/${x1}/moves/learn`, { moveId: 1, forgetSlot: 0 })).json()).toEqual(locked);
    expect((await call("alice", "PUT", "/creatures/move", { creatureId: x1, to: { kind: "box", box: 1, slot: 0 } })).json()).toEqual(locked);
    expect((await call("alice", "PUT", "/creatures/representative", { creatureId: x1 })).json()).toEqual(locked);
    expect((await call("alice", "POST", "/trade/offer", { tradeId, creatureId: x0 })).json()).toEqual({ error: "not_in_box" });
    await call("alice", "POST", "/trade/offer", { tradeId, creatureId: x1 });
    await call("bob", "POST", "/trade/offer", { tradeId, creatureId: y1 });
    expect(await waitFor("bob", "trade_update")).toMatchObject({ view: { foeChosen: true } });
    expect(((await call("alice", "POST", "/trade/confirm", { tradeId })).json() as { end: unknown }).end).toBeNull();
    const fin = (await call("bob", "POST", "/trade/confirm", { tradeId })).json() as { end: { result: string } };
    expect(fin.end.result).toBe("done");
    expect(await waitFor("alice", "trade_end")).toMatchObject({ end: { result: "done", got: { id: y1 } } });
    expect(row(x1)).toMatchObject({ account_id: B, box_no: 1, box_slot: 0 });
    expect(row(y1)).toMatchObject({ account_id: A, box_no: 1, box_slot: 0 });
    expect(((await call("alice", "GET", "/trade")).json() as { trade: unknown; lastEnd: { result: string } }).lastEnd.result).toBe("done");
    // 끝난 뒤에는 막히지 않는다
    expect((await call("alice", "POST", "/center/heal")).statusCode).not.toBe(409);
    // 재전송
    expect(((await call("bob", "POST", "/trade/confirm", { tradeId })).json() as { end: { result: string } }).end.result).toBe("done");
    void y0;
  });
});
