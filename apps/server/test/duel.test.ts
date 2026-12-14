import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, LoadedMoveData, MoveInfo, SpeciesData } from "@kant/gamedata";
import { DUEL_BANK_MS, DUEL_DISCONNECT_MS, DUEL_INVITE_TIMEOUT_MS, DUEL_READY_MS, DUEL_TOTAL_MS, DUEL_TURN_MS, type DuelWsMessage, type LoginResponse } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { DuelError, DuelManager } from "../src/duel.js";
import { expGain } from "../src/wild.js";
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
const splash = mv({ id: 2, identifier: "splash", nameKo: "튀어오르기", power: null, pp: 99, accuracy: null, target: 7 });
const moves = {
  moves: [tackle, splash],
  learnsets: Object.fromEntries(species.map((s) => [String(s.id), [[1, 1], [1, 2]]])),
  typeChart: {},
  baseExp: {},
  moveById: new Map([[1, tackle], [2, splash]]),
} as unknown as LoadedMoveData;

let db: ReturnType<typeof openDb>;
let now: number;
let sent: [string, DuelWsMessage][];
let connected: Set<string>;
let pos: Record<string, { x: number; y: number } | null>;
let mgr: DuelManager;
let A: string;
let B: string;
let n = 0;
const rng = { int: (k: number) => Math.min(0, k - 1) };

const addCreature = (acc: string, level: number, slot: number) => {
  const id = `c${++n}`;
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
     VALUES (?, ?, 1, ?, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, ?)`,
  ).run(id, acc, level, FAKE_EXPERIENCE["medium-fast"][level - 1], slot);
  return id;
};
const row = (id: string) => db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as { cur_hp: number | null; status: string | null; moves_json: string | null; party_slot: number | null };
const msgs = (to: string, type: string) => sent.filter(([t, m]) => t === to && m.type === type).map(([, m]) => m);
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof DuelError) return e.code;
    throw e;
  }
  return null;
};
const advance = (ms: number) => {
  now += ms;
  mgr.tick();
};
/** 신청→수락. 수락한 쪽(B)의 시작 상태를 돌려준다. */
const begin = () => {
  const { inviteId } = mgr.invite(A, B);
  return mgr.accept(B, inviteId);
};
const turnOf = () => mgr.getState(A).duel!.turn;
/** 양쪽이 턴 연출을 끝냈다고 알린다(선택 시간이 흐르기 시작한다). */
const readyBoth = () => {
  const t = turnOf();
  mgr.readyFor(A, { turn: t });
  mgr.readyFor(B, { turn: t });
};
const both = (a: object, b: object) => {
  const t = turnOf();
  mgr.act(A, { ...a, turn: t });
  return mgr.act(B, { ...b, turn: t });
};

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
  const reg = { sendToAccount: (id: string, m: DuelWsMessage) => (sent.push([id, m]), true), isConnected: (id: string) => connected.has(id) };
  mgr = new DuelManager(db, { data, moves, rng, now: () => now }, reg, { positionOf: (id) => pos[id] ?? null });
});

describe("대전 신청", () => {
  beforeEach(() => {
    addCreature(A, 20, 0);
    addCreature(B, 20, 0);
  });

  it("나란히 선 두 사람만 신청할 수 있고, 상대에게 duel_invite 가 간다", () => {
    expect(err(() => mgr.invite(A, A))).toBe("self_duel");
    expect(err(() => mgr.invite(A, "nobody"))).toBe("target_not_found");
    pos[B] = { x: 12, y: 10 };
    expect(err(() => mgr.invite(A, B))).toBe("not_adjacent");
    pos[B] = { x: 11, y: 11 }; // 대각선
    expect(err(() => mgr.invite(A, B))).toBe("not_adjacent");
    pos[B] = null; // 건물 안
    expect(err(() => mgr.invite(A, B))).toBe("not_in_field");
    pos[B] = { x: 10, y: 11 };
    connected.delete(B);
    expect(err(() => mgr.invite(A, B))).toBe("target_offline");
    connected.add(B);
    const r = mgr.invite(A, B);
    expect(r.expiresInMs).toBe(DUEL_INVITE_TIMEOUT_MS);
    expect(msgs(B, "duel_invite")).toMatchObject([{ inviteId: r.inviteId, fromId: A }]);
    expect(err(() => mgr.invite(A, B))).toBe("invite_pending");
  });

  it("도감: 대전이 시작되면 서로 상대가 내보낸 포켓몬을 본 것으로 기록한다(잡은 것은 아니다)", () => {
    const r = mgr.invite(A, B);
    mgr.accept(B, r.inviteId);
    const dex = (acc: string) => db.prepare(`SELECT species_id AS s, caught_at_ms AS c FROM pokedex WHERE account_id = ?`).all(acc);
    expect(dex(A)).toEqual([{ s: 1, c: null }]);
    expect(dex(B)).toEqual([{ s: 1, c: null }]);
  });

  it("야생 전투 중이거나 파티가 못 쓰는 상태면 신청할 수 없다", () => {
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(B);
    expect(err(() => mgr.invite(A, B))).toBe("in_wild_battle");
    db.prepare(`DELETE FROM wild_battles`).run();
    db.prepare(`UPDATE creatures SET cur_hp = 0 WHERE account_id = ?`).run(A);
    expect(err(() => mgr.invite(A, B))).toBe("party_fainted");
    db.prepare(`UPDATE creatures SET party_slot = NULL WHERE account_id = ?`).run(A);
    expect(err(() => mgr.invite(A, B))).toBe("no_party");
  });

  it("거절하면 양쪽에 취소가 가고, 30초 응답이 없어도 취소된다", () => {
    const { inviteId } = mgr.invite(A, B);
    expect(err(() => mgr.decline(A, inviteId))).toBe("no_invite"); // 신청자는 거절할 수 없다
    mgr.decline(B, inviteId);
    expect(msgs(A, "duel_cancelled")).toMatchObject([{ reason: "declined" }]);
    expect(msgs(B, "duel_cancelled")).toMatchObject([{ reason: "declined" }]);
    expect(err(() => mgr.accept(B, inviteId))).toBe("no_invite");

    sent.length = 0;
    const r2 = mgr.invite(A, B);
    advance(DUEL_INVITE_TIMEOUT_MS - 1);
    expect(mgr.getState(B).pendingInvite).toMatchObject({ inviteId: r2.inviteId, direction: "in" });
    advance(1);
    expect(msgs(A, "duel_cancelled")).toMatchObject([{ reason: "timeout" }]);
    expect(msgs(B, "duel_cancelled")).toMatchObject([{ reason: "timeout" }]);
    expect(err(() => mgr.accept(B, r2.inviteId))).toBe("no_invite");
    expect(mgr.busy(A)).toBe(false);
  });

  it("신청자가 취소하거나 접속이 끊기면 취소된다", () => {
    const a = mgr.invite(A, B);
    mgr.cancel(A, a.inviteId);
    expect(msgs(B, "duel_cancelled")).toMatchObject([{ reason: "cancelled" }]);
    const b = mgr.invite(A, B);
    mgr.onDisconnect(A);
    expect(mgr.getState(B).pendingInvite).toBeNull();
    expect(err(() => mgr.accept(B, b.inviteId))).toBe("no_invite");
  });

  it("수락할 때 내 파티가 못 쓰는 상태면 오류(신청은 남는다), 신청자 쪽이 그러면 취소", () => {
    const { inviteId } = mgr.invite(A, B);
    db.prepare(`UPDATE creatures SET cur_hp = 0 WHERE account_id = ?`).run(B);
    expect(err(() => mgr.accept(B, inviteId))).toBe("party_fainted");
    db.prepare(`UPDATE creatures SET cur_hp = NULL WHERE account_id = ?`).run(B);
    db.prepare(`UPDATE creatures SET cur_hp = 0 WHERE account_id = ?`).run(A);
    expect(err(() => mgr.accept(B, inviteId))).toBe("foe_not_ready");
    expect(msgs(A, "duel_cancelled")).toMatchObject([{ reason: "not_ready" }]);
  });
});

describe("대전 시작과 턴", () => {
  beforeEach(() => {
    addCreature(A, 50, 0);
    addCreature(A, 50, 1);
    addCreature(B, 50, 0); // 마릿수가 달라도 시작한다
  });

  it("수락하면 바로 시작: 양쪽이 자기 시점의 상태를 받고, 상대 기술은 숨는다", () => {
    const v = begin();
    expect(v.me.party).toHaveLength(1);
    expect(v.foe).toMatchObject({ partyTotal: 2, partyAlive: 2, name: "alice" });
    expect(v.foe.active).not.toHaveProperty("moves");
    expect(v).toMatchObject({ turn: 0, phase: "choose", needAction: true, submitted: false, myBankLeftMs: DUEL_BANK_MS, totalLeftMs: DUEL_TOTAL_MS });
    const start = msgs(A, "duel_start")[0] as Extract<DuelWsMessage, { type: "duel_start" }>;
    expect(start.view.me.party).toHaveLength(2);
    expect(start.view.me.party[0]!.moves).toHaveLength(2);
    expect(start.view.foe.partyTotal).toBe(1);
    // 대전 중 새 신청·야생 시작은 막힌다
    expect(mgr.busy(A) && mgr.busy(B)).toBe(true);
    expect(err(() => mgr.invite(A, B))).toBe("already_in_duel");
  });

  it("한 사람이 고르면 처리되지 않고, 둘 다 고르면 양쪽에 자기 시점의 이벤트가 간다", () => {
    begin();
    const r1 = mgr.act(A, { kind: "move", slot: 0, turn: 0 });
    expect(r1).toMatchObject({ resolved: false, end: null });
    expect(msgs(B, "duel_turn")).toHaveLength(0);
    expect(mgr.getState(A).duel).toMatchObject({ submitted: true, turn: 0 });
    // 상대가 뭘 골랐는지는 보이지 않는다
    expect(JSON.stringify(mgr.getState(B))).not.toContain('"slot"');
    const r2 = mgr.act(B, { kind: "move", slot: 1, turn: 0 });
    expect(r2.resolved).toBe(true);
    expect(r2.view!.turn).toBe(1);
    const forA = msgs(A, "duel_turn")[0] as Extract<DuelWsMessage, { type: "duel_turn" }>;
    const evA = forA.events as { type: string; side?: number; moveId?: number }[];
    const evB = r2.events as { type: string; side?: number; moveId?: number }[];
    // A 시점의 side 0(나)가 B 시점에서는 side 1
    expect(evA.find((e) => e.type === "move" && e.moveId === 1)!.side).toBe(0);
    expect(evB.find((e) => e.type === "move" && e.moveId === 1)!.side).toBe(1);
    expect(forA.moveInfo[1]).toMatchObject({ nameKo: "몸통박치기" });
    expect(forA.view.turn).toBe(1);
  });

  it("재전송은 두 번 처리되지 않는다(같은 행동은 받아들이고, 다른 행동은 거절, 처리 뒤 낡은 턴은 stale_turn)", () => {
    begin();
    mgr.act(A, { kind: "move", slot: 0, turn: 0 });
    expect(mgr.act(A, { kind: "move", slot: 0, turn: 0 })).toMatchObject({ resolved: false });
    expect(err(() => mgr.act(A, { kind: "move", slot: 1, turn: 0 }))).toBe("already_chosen");
    mgr.act(B, { kind: "move", slot: 1, turn: 0 });
    expect(err(() => mgr.act(B, { kind: "move", slot: 1, turn: 0 }))).toBe("stale_turn");
    expect(err(() => mgr.act(A, { kind: "move", slot: 0, turn: 0 }))).toBe("stale_turn");
    expect(msgs(A, "duel_turn")).toHaveLength(1);
    expect(turnOf()).toBe(1);
  });

  it("잘못된 행동은 거절한다", () => {
    begin();
    expect(err(() => mgr.act(A, { kind: "move", slot: 9, turn: 0 }))).toBe("invalid_action");
    expect(err(() => mgr.act(A, { kind: "switch", to: 0, turn: 0 }))).toBe("invalid_action"); // 이미 나와 있다
    expect(err(() => mgr.act(A, { kind: "item", turn: 0 }))).toBe("invalid_action"); // 가방은 못 쓴다
    expect(err(() => mgr.act(A, { kind: "move", slot: 0 }))).toBe("invalid_action");
    expect(err(() => mgr.act("nobody", { kind: "move", slot: 0, turn: 0 }))).toBe("no_duel");
  });

  it("교체를 고를 수 있다", () => {
    begin();
    const r = both({ kind: "switch", to: 1 }, { kind: "move", slot: 1 });
    expect((r.events as { type: string }[]).some((e) => e.type === "switch")).toBe(true);
    expect(mgr.getState(A).duel!.me.active).toBe(1);
  });
});

describe("기절·강제 교체·종료와 저장", () => {
  it("기절하면 그 쪽만 교체를 고르고, 마지막 포켓몬이 쓰러지면 끝나며 HP·PP 가 저장된다", () => {
    const strong = addCreature(A, 99, 0);
    const b1 = addCreature(B, 5, 0);
    const b2 = addCreature(B, 5, 1);
    begin();
    // 1턴: A 가 먼저 때려 B 의 첫 포켓몬이 기절
    const r = both({ kind: "move", slot: 0 }, { kind: "move", slot: 0 });
    expect((r.events as { type: string }[]).some((e) => e.type === "faint")).toBe(true);
    const vb = mgr.getState(B).duel!;
    const va = mgr.getState(A).duel!;
    expect(vb).toMatchObject({ phase: "force_switch", needAction: true, turn: 1 });
    expect(va).toMatchObject({ phase: "force_switch", needAction: false });
    // 기술은 못 고르고, 상대(A)는 기다려야 한다
    expect(err(() => mgr.act(B, { kind: "move", slot: 0, turn: 1 }))).toBe("invalid_action");
    expect(err(() => mgr.act(B, { kind: "switch", to: 0, turn: 1 }))).toBe("invalid_action"); // 기절한 포켓몬
    expect(err(() => mgr.act(A, { kind: "move", slot: 0, turn: 1 }))).toBe("not_your_turn");
    const sw = mgr.act(B, { kind: "switch", to: 1, turn: 1 });
    expect(sw).toMatchObject({ resolved: true, end: null });
    expect(msgs(A, "duel_turn")).toHaveLength(2);
    expect(mgr.getState(A).duel).toMatchObject({ phase: "choose", turn: 2 });
    expect(err(() => mgr.act(B, { kind: "switch", to: 1, turn: 1 }))).toBe("stale_turn"); // 재전송
    // 2턴: 나머지도 쓰러져 A 승리
    const fin = both({ kind: "move", slot: 0 }, { kind: "move", slot: 0 });
    expect(fin.end).toMatchObject({ result: "lose", reason: "faint", winnerId: A });
    expect(msgs(A, "duel_end")).toMatchObject([{ end: { result: "win", reason: "faint", winnerId: A } }]);
    expect(mgr.busy(A) || mgr.busy(B)).toBe(false);
    expect(mgr.getState(B).lastEnd).toMatchObject({ result: "lose" });
    // 저장: 전멸한 B 는 전원 회복(cur_hp NULL·PP 최대·상태 없음), 이긴 A 는 줄어든 PP·남은 HP 그대로
    expect(fin.end).toMatchObject({ wiped: true });
    expect(msgs(A, "duel_end")).toMatchObject([{ end: { wiped: false } }]);
    expect(msgs(B, "duel_end")).toMatchObject([{ end: { wiped: true } }]);
    expect(row(b1).cur_hp).toBeNull();
    expect(row(b2).cur_hp).toBeNull();
    expect(row(b1).status).toBeNull();
    for (const m of JSON.parse(row(b1).moves_json!) as { pp: number; maxPp: number }[]) expect(m.pp).toBe(m.maxPp);
    expect(row(b1).party_slot).toBe(0);
    const pp = (JSON.parse(row(strong).moves_json!) as { pp: number }[])[0]!.pp;
    expect(pp).toBe(33);
    expect(row(strong).cur_hp).toBeGreaterThan(0);
    expect(err(() => mgr.act(A, { kind: "move", slot: 0, turn: 2 }))).toBe("no_duel");
  });

  it("경험치는 원작 공식 1배: 쓰러뜨린 상대마다 내 파티가 받고, 한 마리도 못 쓰러뜨린 쪽은 받지 않는다", () => {
    const strong = addCreature(A, 60, 0);
    const b1 = addCreature(B, 5, 0);
    const b2 = addCreature(B, 5, 1);
    const expOf = (id: string) => (db.prepare(`SELECT exp, level FROM creatures WHERE id = ?`).get(id) as { exp: number; level: number });
    const before = expOf(strong).exp;
    const bBefore = [expOf(b1).exp, expOf(b2).exp];
    begin();
    both({ kind: "move", slot: 0 }, { kind: "move", slot: 0 });
    mgr.act(B, { kind: "switch", to: 1, turn: 1 });
    const fin = both({ kind: "move", slot: 0 }, { kind: "move", slot: 0 });
    expect(fin.end).toMatchObject({ result: "lose", winnerId: A });
    // baseExp 표가 비어 있어 기초 경험치 50, 상대 Lv.5 두 마리, 배율 1
    const expected = expGain(50, 5, 60, 1) * 2;
    const aEnd = msgs(A, "duel_end")[0] as { events: { type: string; amount?: number }[] };
    expect(aEnd.events.filter((e) => e.type === "exp")).toMatchObject([{ amount: expected }]);
    expect(expOf(strong).exp).toBe(before + expected);
    // 한 마리도 못 쓰러뜨린 B 는 경험치 사건도 없고 경험치도 그대로
    const bEnd = msgs(B, "duel_end")[0] as { events: { type: string }[] };
    expect(bEnd.events.some((e) => e.type === "exp")).toBe(false);
    expect([expOf(b1).exp, expOf(b2).exp]).toEqual(bBefore);
  });

  it("대전 중 명단이 바뀌어도 시작 때 고정한 파티로 끝난 뒤 저장한다", () => {
    const a = addCreature(A, 30, 0);
    addCreature(B, 30, 0);
    begin();
    db.prepare(`UPDATE creatures SET party_slot = NULL, box_no = 0, box_slot = 0 WHERE id = ?`).run(a); // 박스로 보냄
    both({ kind: "move", slot: 0 }, { kind: "move", slot: 1 });
    mgr.forfeit(B);
    expect(JSON.parse(row(a).moves_json!)[0].pp).toBe(34);
  });

  it("대전이 끝나면 기절한 포켓몬이 파티 맨 뒤로 가고 새 대표가 바뀐다", () => {
    const a1 = addCreature(A, 50, 0);
    const a2 = addCreature(A, 50, 1);
    addCreature(B, 50, 0);
    db.prepare(`UPDATE creatures SET cur_hp = 0 WHERE id = ?`).run(a1);
    begin();
    mgr.forfeit(B);
    expect([row(a2).party_slot, row(a1).party_slot]).toEqual([0, 1]);
  });

  it("항복하면 즉시 패배하고, 그때까지의 HP 가 남는다", () => {
    const a = addCreature(A, 50, 0);
    const b = addCreature(B, 50, 0);
    begin();
    both({ kind: "move", slot: 0 }, { kind: "move", slot: 0 });
    const hpB = mgr.getState(B).duel!.me.party[0]!.hp;
    const e = mgr.forfeit(B);
    expect(e).toMatchObject({ result: "lose", reason: "forfeit", winnerId: A, wiped: false });
    expect(msgs(A, "duel_end")).toMatchObject([{ end: { result: "win", reason: "forfeit" } }]);
    expect(row(b).cur_hp).toBe(hpB);
    expect(row(a).cur_hp).not.toBeNull();
    expect(err(() => mgr.forfeit(B))).toBe("no_duel");
  });
});

describe("시간 규칙", () => {
  beforeEach(() => {
    addCreature(A, 50, 0);
    addCreature(B, 50, 0);
  });

  it("45초 안에 안 고르면 서버가 무작위로 골라 진행한다", () => {
    begin();
    mgr.act(A, { kind: "move", slot: 1, turn: 0 });
    advance(DUEL_TURN_MS - 1);
    expect(turnOf()).toBe(0);
    advance(1);
    expect(turnOf()).toBe(1);
    expect(msgs(A, "duel_turn")).toHaveLength(1);
    expect(msgs(B, "duel_turn")).toHaveLength(1);
    // 안 고른 B 는 45초를 썼고, 일찍 고른 A 는 시간을 쓰지 않았다
    const v = mgr.getState(A).duel!;
    expect(v.foeBankLeftMs).toBe(DUEL_BANK_MS - DUEL_TURN_MS);
    expect(v.myBankLeftMs).toBe(DUEL_BANK_MS);
  });

  it("내 시간 7분은 턴마다 쓴 시간을 합산해 다 쓰면 패배한다", () => {
    begin();
    // A 는 매 턴 바로 고르고 B 는 매번 40초씩 쓴다(튀어오르기만 써서 승패가 나지 않는다).
    let used = 0;
    while (used + 40_000 < DUEL_BANK_MS) {
      const t = turnOf();
      mgr.act(A, { kind: "move", slot: 1, turn: t });
      advance(40_000);
      mgr.act(B, { kind: "move", slot: 1, turn: t });
      used += 40_000;
      readyBoth();
    }
    const left = mgr.getState(B).duel!.myBankLeftMs;
    expect(left).toBe(DUEL_BANK_MS - used);
    expect(mgr.getState(A).duel!.myBankLeftMs).toBe(DUEL_BANK_MS);
    // 이번 턴 A 는 바로 고르고 B 는 남은 시간 끝까지 안 고른다
    mgr.act(A, { kind: "move", slot: 1, turn: turnOf() });
    advance(left - 1);
    expect(mgr.getState(B).duel).not.toBeNull();
    advance(1);
    expect(mgr.getState(A).lastEnd).toMatchObject({ result: "win", reason: "bank_time", winnerId: A });
    expect(mgr.getState(B).lastEnd).toMatchObject({ result: "lose", reason: "bank_time" });
  });

  it("20분이 지나면 남은 포켓몬 수가 같고 HP 도 가득이면 무승부", () => {
    addCreature(A, 50, 1);
    addCreature(B, 50, 1);
    begin();
    // 서버 시계가 한꺼번에 20분 넘게 가면 전체 시간이 먼저 적용된다
    advance(DUEL_TOTAL_MS);
    expect(mgr.getState(A).lastEnd).toMatchObject({ result: "draw", reason: "total_time", winnerId: null });
  });

  it("20분 판정: 포켓몬 수가 다르면 많은 쪽, 같으면 HP 비율이 높은 쪽이 이긴다", () => {
    addCreature(A, 50, 1);
    addCreature(B, 50, 1);
    begin();
    both({ kind: "move", slot: 0 }, { kind: "move", slot: 1 }); // A 만 공격(B 는 튀어오르기)
    advance(DUEL_TOTAL_MS);
    const e = mgr.getState(A).lastEnd!;
    expect(e).toMatchObject({ result: "win", reason: "total_time", winnerId: A, detail: { myAlive: 2, foeAlive: 2 } });
    expect(e.detail!.myHpRatio).toBeGreaterThan(e.detail!.foeHpRatio);
    expect(mgr.getState(B).lastEnd).toMatchObject({ result: "lose" });
  });
});

describe("연출 대기(ready)", () => {
  beforeEach(() => {
    addCreature(A, 50, 0);
    addCreature(B, 50, 0);
  });
  const resolveTurn = () => both({ kind: "move", slot: 1 }, { kind: "move", slot: 1 });

  it("턴이 처리된 뒤에는 양쪽이 ready 를 보내야 선택 시간이 흐르고, 재전송은 안전하다", () => {
    begin();
    resolveTurn();
    const v = mgr.getState(A).duel!;
    expect(v.waitingReady).toBe(true);
    advance(10_000); // 연출 중: 시간이 깎이지 않는다
    expect(mgr.getState(A).duel).toMatchObject({ turnLeftMs: DUEL_TURN_MS, myBankLeftMs: DUEL_BANK_MS });
    sent.length = 0;
    expect(mgr.readyFor(A, { turn: 1 }).waitingReady).toBe(true); // 한쪽만 보냄
    expect(mgr.readyFor(A, { turn: 1 }).waitingReady).toBe(true); // 재전송
    expect(msgs(B, "duel_phase")).toHaveLength(0);
    const after = mgr.readyFor(B, { turn: 1 });
    expect(after.waitingReady).toBe(false);
    expect(msgs(A, "duel_phase")).toHaveLength(1);
    expect(msgs(B, "duel_phase")).toHaveLength(0);
    advance(5_000);
    expect(mgr.getState(A).duel!.turnLeftMs).toBe(DUEL_TURN_MS - 5_000);
    // 이미 시작된 뒤·지난 턴 번호의 ready 는 아무 일도 하지 않는다
    expect(mgr.readyFor(A, { turn: 1 }).turnLeftMs).toBe(DUEL_TURN_MS - 5_000);
    expect(mgr.readyFor(A, { turn: 0 }).turnLeftMs).toBe(DUEL_TURN_MS - 5_000);
    expect(err(() => mgr.readyFor(A, { turn: 2 }))).toBe("stale_turn");
    expect(err(() => mgr.readyFor(A, { turn: "x" }))).toBe("invalid_request");
    expect(err(() => mgr.readyFor("nobody", { turn: 1 }))).toBe("no_duel");
  });

  it("한쪽이 ready 를 안 보내도 15초 뒤에 시작하고, 그때부터 시간을 센다", () => {
    begin();
    resolveTurn();
    mgr.readyFor(A, { turn: 1 });
    advance(DUEL_READY_MS - 1);
    expect(mgr.getState(A).duel!.waitingReady).toBe(true);
    advance(1);
    expect(mgr.getState(A).duel).toMatchObject({ waitingReady: false, turnLeftMs: DUEL_TURN_MS });
    expect(msgs(A, "duel_phase")).toHaveLength(1);
    expect(msgs(B, "duel_phase")).toHaveLength(1);
    advance(3_000);
    expect(mgr.getState(A).duel!.turnLeftMs).toBe(DUEL_TURN_MS - 3_000);
  });

  it("연출 대기 중에 행동을 보내면 ready 로 본다(건너뛴 앱)", () => {
    begin();
    resolveTurn();
    mgr.act(A, { kind: "move", slot: 1, turn: 1 });
    expect(mgr.getState(A).duel!.waitingReady).toBe(true);
    mgr.act(B, { kind: "move", slot: 1, turn: 1 });
    expect(turnOf()).toBe(2);
  });

  it("45초 자동 선택은 기술만 고르고(교체 안 함), PP 가 없으면 발버둥, 강제 교체면 교체 중에서 고른다", () => {
    addCreature(A, 50, 1);
    addCreature(B, 50, 1);
    begin();
    // 무작위가 항상 마지막 후보를 뽑게 해서, 교체가 후보에 있으면 드러나게 한다
    (mgr as unknown as { ctx: { rng: { int: (k: number) => number } } }).ctx.rng = { int: (k) => k - 1 };
    advance(DUEL_TURN_MS);
    const evs = msgs(A, "duel_turn") as { events: { type: string; side?: number }[] }[];
    expect(evs).toHaveLength(1);
    expect(evs[0]!.events.some((e) => e.type === "switch")).toBe(false);
    expect(evs[0]!.events.some((e) => e.type === "move")).toBe(true);
    // PP 가 모두 0 이면 기술 칸 0(발버둥)
    const d = (mgr as unknown as { byAccount: Map<string, { state: { sides: { mons: { moves: { pp: number }[] }[]; active: number }[] } }> }).byAccount.get(A)!;
    for (const m of d.state.sides[0]!.mons[d.state.sides[0]!.active]!.moves) m.pp = 0;
    const act = (mgr as unknown as { randomAction(d: unknown, s: 0 | 1): unknown }).randomAction(d, 0);
    expect(act).toEqual({ kind: "move", slot: 0 });
  });
});

describe("연결 끊김", () => {
  beforeEach(() => {
    addCreature(A, 50, 0);
    addCreature(B, 50, 0);
  });

  it("30초 안에 돌아오지 않으면 패배하고, 돌아오면 이어진다", () => {
    begin();
    mgr.onDisconnect(A);
    advance(DUEL_DISCONNECT_MS - 1);
    expect(mgr.getState(B).duel).not.toBeNull();
    mgr.onConnect(A); // 돌아옴: GET /duel 로 상태를 다시 받는다
    advance(DUEL_DISCONNECT_MS);
    expect(mgr.getState(A).duel).not.toBeNull();
    mgr.onDisconnect(A);
    advance(DUEL_DISCONNECT_MS);
    expect(msgs(B, "duel_end")).toMatchObject([{ end: { result: "win", reason: "disconnect", winnerId: B } }]);
    expect(mgr.getState(A).lastEnd).toMatchObject({ result: "lose", reason: "disconnect" });
  });
});

describe("HTTP·WebSocket 통합", () => {
  let app: BuiltApp;
  afterEach(async () => {
    await app.close();
  });

  it("두 플레이어가 신청 → 수락 → 턴 → 종료까지 서버를 통해 돈다", async () => {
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
    const socks: Record<string, { send(s: string): void }> = {};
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
    addCreature(A, 99, 0);
    addCreature(B, 5, 0);
    const call = (nm: string, method: "GET" | "POST" | "PUT", url: string, payload?: object) =>
      app.inject({ method, url, headers: { authorization: `Bearer ${tokens[nm]}` }, payload });
    const pos2 = async (nm: string, x: number, y: number) => {
      clock += 100;
      socks[nm]!.send(JSON.stringify({ type: "pos", x, y, dir: "right", mode: "walk", ms: 0 }));
      await new Promise((r) => setTimeout(r, 40));
    };

    // 위치를 아직 안 보냈으면 신청할 수 없다
    expect((await call("alice", "POST", "/duel/invite", { targetId: B })).json()).toEqual({ error: "not_in_field" });
    await pos2("alice", 20, 20);
    await pos2("bob", 22, 20);
    expect((await call("alice", "POST", "/duel/invite", { targetId: B })).json()).toEqual({ error: "not_adjacent" });
    await pos2("bob", 21, 20);
    const inv = (await call("alice", "POST", "/duel/invite", { targetId: B })).json() as { inviteId: string };
    expect(await waitFor("bob", "duel_invite")).toMatchObject({ inviteId: inv.inviteId, fromId: A });
    // 신청 중에는 야생 전투도 시작할 수 없다
    expect((await call("bob", "POST", "/wild/start", { section: 1 })).json()).toEqual({ error: "duel_active" });
    const acc = (await call("bob", "POST", "/duel/accept", { inviteId: inv.inviteId })).json() as { view: { turn: number } };
    expect(acc.view.turn).toBe(0);
    await waitFor("alice", "duel_start");
    // 진행 중인 대전에는 포켓몬 상태·명단을 바꾸는 요청이 막힌다
    const cid = (db.prepare(`SELECT id FROM creatures WHERE account_id = ?`).get(A) as { id: string }).id;
    const locked = { error: "duel_active" };
    expect((await call("alice", "POST", "/bag/use", { item: "potion", creatureId: cid })).json()).toEqual(locked);
    expect((await call("alice", "POST", "/center/heal")).json()).toEqual(locked);
    expect((await call("alice", "POST", `/creatures/${cid}/evolve`, { to: 2 })).json()).toEqual(locked);
    expect((await call("alice", "POST", `/creatures/${cid}/moves/learn`, { moveId: 1, forgetSlot: 0 })).json()).toEqual(locked);
    expect((await call("alice", "PUT", "/creatures/move", { creatureId: cid, to: { kind: "box", slot: 0 } })).json()).toEqual(locked);
    expect((await call("alice", "PUT", "/creatures/representative", { creatureId: cid })).json()).toEqual(locked);
    expect((await call("alice", "POST", "/duel/ready", { turn: 0 })).json()).toMatchObject({ view: { turn: 0, waitingReady: false } });
    expect(((await call("alice", "GET", "/duel")).json() as { duel: unknown }).duel).not.toBeNull();
    expect((await call("alice", "POST", "/duel/action", { kind: "move", slot: 0, turn: 0 })).json()).toMatchObject({ resolved: false });
    const res = (await call("bob", "POST", "/duel/action", { kind: "move", slot: 0, turn: 0 })).json() as { end: { result: string } | null };
    // A(99레벨)가 먼저 때려 B 의 단 하나뿐인 포켓몬이 쓰러지고 끝난다
    expect(res.end).toMatchObject({ result: "lose", reason: "faint" });
    expect(await waitFor("alice", "duel_end")).toMatchObject({ end: { result: "win" } });
    expect(((await call("alice", "GET", "/duel")).json() as { duel: unknown }).duel).toBeNull();
    expect((await call("alice", "POST", "/duel/forfeit")).json()).toEqual({ error: "no_duel" });
  });
});
