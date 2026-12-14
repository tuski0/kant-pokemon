import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, LoadedMoveData, MoveInfo } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { MovesError, getMoves, hmTargets, learnMove, teachHm } from "../src/moves.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const species = [{ id: 1, nameKo: "종", nameEn: "s", generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const, evolvesFromId: null, evolutionChainId: 1, types: [1], baseStats: { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 }, abilities: { normal: [1], hidden: null } }];
const data = { species, experience: FAKE_EXPERIENCE, speciesById: new Map(species.map((s) => [s.id, s])) } as unknown as LoadedGameData;
const mv = (id: number): MoveInfo => ({
  id, identifier: `m${id}`, nameKo: `기술${id}`, typeId: 1, power: 40, pp: 10 + id, accuracy: 100, priority: 0, damageClass: "physical", target: 10, metaCategory: 0,
  ailment: 0, ailmentChance: 0, flinchChance: 0, statChance: 0, drain: 0, healing: 0, critRate: 0, minHits: null, maxHits: null, statChanges: [],
});
const list = [1, 2, 3, 4, 5, 6, 15, 19].map((id) => (id === 3 ? { ...mv(id), flavorKo: "설명문 3" } : mv(id)));
const moves = {
  moves: list,
  learnsets: { "1": [[1, 1], [5, 2], [10, 3], [15, 4], [20, 5], [30, 6]] },
  typeChart: {},
  baseExp: {},
  hmLearners: { "15": [1], "19": [2] },
  moveById: new Map(list.map((m) => [m.id, m])),
} as unknown as LoadedMoveData;

let db: ReturnType<typeof openDb>;
let acc: string;
const add = (level: number) =>
  db.prepare(`INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot) VALUES ('c', ?, 1, ?, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, 0)`).run(acc, level);
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as MovesError;
  }
  return null;
};

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});

describe("기술 관리", () => {
  it("처음엔 그 레벨까지 배우는 기술 중 가장 나중 4개를 알고, 나머지는 떠올릴 수 있다", () => {
    add(20);
    const r = getMoves(db, data, moves, acc, "c");
    expect(r.current.map((m) => m.moveId)).toEqual([2, 3, 4, 5]);
    expect(r.learnable.map((m) => [m.moveId, m.level])).toEqual([[1, 1]]);
    expect(r.current[0]).toMatchObject({ nameKo: "기술2", pp: 12, curPp: 12, cls: "physical", power: 40 });
  });
  it("기술 설명(flavorKo)이 있으면 desc 로 싣고, 없으면 필드를 뺀다", () => {
    add(20);
    const r = getMoves(db, data, moves, acc, "c");
    expect(r.current.find((m) => m.moveId === 3)?.desc).toBe("설명문 3");
    expect(r.current.find((m) => m.moveId === 2)).not.toHaveProperty("desc");
  });
  it("칸이 비어 있으면 바로 배운다", () => {
    add(10);
    // 레벨 10 때 저장된 아는 기술(1,2,3). 전투에서 레벨이 올라도 아는 기술은 그대로다.
    db.prepare(`UPDATE creatures SET level = 15, moves_json = ? WHERE id = 'c'`).run(JSON.stringify([1, 2, 3].map((id) => ({ moveId: id, pp: 5, maxPp: 10 + id }))));
    const r = learnMove(db, data, moves, acc, "c", 4, undefined);
    expect(r.current.map((m) => m.moveId)).toEqual([1, 2, 3, 4]);
    expect(r.current[0]).toMatchObject({ curPp: 5 }); // 기존 기술의 PP 는 그대로
  });
  it("칸이 가득이면 잊을 칸을 정해야 하고, 정하면 그 칸이 바뀐다", () => {
    add(20);
    expect(err(() => learnMove(db, data, moves, acc, "c", 1, undefined))?.code).toBe("slots_full");
    expect(err(() => learnMove(db, data, moves, acc, "c", 1, 9))?.code).toBe("invalid_slot");
    const r = learnMove(db, data, moves, acc, "c", 1, 0);
    expect(r.current.map((m) => m.moveId)).toEqual([1, 3, 4, 5]);
    expect(r.learnable.map((m) => [m.moveId, m.cost])).toEqual([[2, 2000]]); // 잊은 기술(2)은 비용을 내고 다시 떠올린다
  });
  const forgotten = (id: string) => db.prepare(`SELECT forgotten_moves_json AS f FROM creatures WHERE id = ?`).get(id) as { f: string | null };
  const bal = () => ((db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(acc) as { b: number } | undefined)?.b ?? 0);
  const setBal = (n: number) => db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, ?, 0) ON CONFLICT(id) DO UPDATE SET input_balance = excluded.input_balance`).run(acc, n);
  const add2 = () =>
    db.prepare(`INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot) VALUES ('d', ?, 1, 30, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, 1)`).run(acc);
  it("잊은 기술은 cost 2000 으로 나오고, moves_json NULL 인 기본 기술 교체도 기록된다", () => {
    add(20);
    expect(forgotten("c").f).toBeNull();
    learnMove(db, data, moves, acc, "c", 1, 0); // 기본 기술 2 를 잊음
    expect(JSON.parse(forgotten("c").f!)).toEqual([2]);
    expect(getMoves(db, data, moves, acc, "c").learnable).toMatchObject([{ moveId: 2, cost: 2000 }]);
  });
  it("잔액이 2000 이상이면 잊은 기술을 배우고 잔액이 줄며 기록에서 빠진다, 다시 잊으면 다시 기록된다", () => {
    add(20);
    learnMove(db, data, moves, acc, "c", 1, 0); // 2 를 잊음 (현재 1,3,4,5)
    setBal(2500);
    const r = learnMove(db, data, moves, acc, "c", 2, 1); // 3 을 잊고 2 를 다시 배움
    expect(r.balance).toBe(500);
    expect(bal()).toBe(500);
    expect(r.current.map((m) => m.moveId)).toEqual([1, 2, 4, 5]);
    expect(JSON.parse(forgotten("c").f!)).toEqual([3]);
    expect(r.learnable.map((m) => [m.moveId, m.cost])).toEqual([[3, 2000]]);
    // 2 를 다시 잊으면 다시 cost 2000
    setBal(0);
    expect(err(() => learnMove(db, data, moves, acc, "c", 3, 1))?.code).toBe("not_enough_input");
  });
  it("잔액이 모자라면 400 not_enough_input 이고 잔액·기술·기록이 그대로다", () => {
    add(20);
    learnMove(db, data, moves, acc, "c", 1, 0);
    setBal(1999);
    const snap = () => db.prepare(`SELECT moves_json, forgotten_moves_json FROM creatures WHERE id = 'c'`).get();
    const before = snap();
    expect(err(() => learnMove(db, data, moves, acc, "c", 2, 0))?.code).toBe("not_enough_input");
    expect(snap()).toEqual(before);
    expect(bal()).toBe(1999);
  });
  it("안 배운 기술은 무료이고 다른 개체에는 영향이 없다", () => {
    add(30);
    add2();
    expect(getMoves(db, data, moves, acc, "c").learnable.map((m) => [m.moveId, m.cost])).toEqual([[1, undefined], [2, undefined]]);
    learnMove(db, data, moves, acc, "c", 1, 0); // 3 을 잊음
    setBal(0);
    expect(learnMove(db, data, moves, acc, "c", 2, 1).current.map((m) => m.moveId)).toEqual([1, 2, 5, 6]);
    expect(bal()).toBe(0);
    expect(getMoves(db, data, moves, acc, "d").learnable.map((m) => [m.moveId, m.cost])).toEqual([[1, undefined], [2, undefined]]);
    expect(learnMove(db, data, moves, acc, "d", 1, 0).current[0]!.moveId).toBe(1);
  });
  it("잊은 기록은 DB 를 다시 열어도 남는다", () => {
    const dir = mkdtempSync(join(tmpdir(), "kant-moves-"));
    const path = join(dir, "t.db");
    try {
      const d1 = openDb(path);
      runMigrations(d1);
      d1.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES ('a1', 'bob', 'x', 'player', 0)`).run();
      d1.prepare(`INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot) VALUES ('c', 'a1', 1, 20, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, 0)`).run();
      learnMove(d1, data, moves, "a1", "c", 1, 0);
      d1.close();
      const d2 = openDb(path);
      runMigrations(d2);
      expect(getMoves(d2, data, moves, "a1", "c").learnable).toMatchObject([{ moveId: 2, cost: 2000 }]);
      d2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("레벨이 모자라거나 이미 아는 기술, 전투 중에는 거부한다", () => {
    add(20);
    expect(err(() => learnMove(db, data, moves, acc, "c", 6, 0))?.code).toBe("not_learnable");
    expect(err(() => learnMove(db, data, moves, acc, "c", 3, 0))?.code).toBe("already_known");
    expect(err(() => getMoves(db, data, moves, acc, "nobody"))?.code).toBe("creature_not_found");
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(err(() => learnMove(db, data, moves, acc, "c", 1, 0))?.code).toBe("battle_active");
  });
});

describe("비전머신 가르치기", () => {
  const give = (item: string, qty = 1) => db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?)`).run(acc, item, qty);
  const qty = (item: string) => ((db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty ?? 0);
  const forgotten = () => (db.prepare(`SELECT forgotten_moves_json AS f FROM creatures WHERE id = 'c'`).get() as { f: string | null }).f;
  const addCreature = (level: number, id = "c", slot = 0) =>
    db.prepare(`INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot) VALUES (?, ?, 1, ?, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, ?)`).run(id, acc, level, slot);

  it("가르치면 칸이 비어 있을 때 바로 배우고 비전머신은 줄지 않는다", () => {
    addCreature(10); // 기본 기술 1,2,3
    give("hm-cut");
    const r = teachHm(db, data, moves, acc, "c", "hm-cut", undefined);
    expect(r.current.map((m) => m.moveId)).toEqual([1, 2, 3, 15]);
    expect(r.current[3]).toMatchObject({ pp: 25, curPp: 25 });
    expect(qty("hm-cut")).toBe(1);
    // 재전송: 이미 알아서 거부, 상태 그대로
    expect(err(() => teachHm(db, data, moves, acc, "c", "hm-cut", undefined))?.code).toBe("already_known");
    expect(getMoves(db, data, moves, acc, "c").current.map((m) => m.moveId)).toEqual([1, 2, 3, 15]);
    // 레벨업·떠올리기 목록에는 나오지 않는다
    expect(getMoves(db, data, moves, acc, "c").learnable.some((l) => l.moveId === 15)).toBe(false);
  });
  it("칸이 가득이면 forgetSlot 이 필수이고, 잊은 기술은 기록되지만 비전머신 기술은 기록되지 않는다", () => {
    addCreature(20); // 기본 기술 2,3,4,5
    give("hm-cut");
    expect(err(() => teachHm(db, data, moves, acc, "c", "hm-cut", undefined))?.code).toBe("forget_required");
    expect(err(() => teachHm(db, data, moves, acc, "c", "hm-cut", 7))?.code).toBe("invalid_slot");
    const r = teachHm(db, data, moves, acc, "c", "hm-cut", 0);
    expect(r.current.map((m) => m.moveId)).toEqual([15, 3, 4, 5]);
    expect(JSON.parse(forgotten()!)).toEqual([2]);
    // 비전머신 기술을 잊어도 기록되지 않는다(다른 기술로 덮어쓰기)
    learnMove(db, data, moves, acc, "c", 1, 0);
    expect(JSON.parse(forgotten()!)).toEqual([2]);
    expect(getMoves(db, data, moves, acc, "c").learnable.some((l) => l.moveId === 15)).toBe(false);
    // 다시 가르칠 수 있다
    expect(teachHm(db, data, moves, acc, "c", "hm-cut", 1).current.map((m) => m.moveId)).toEqual([1, 15, 4, 5]);
  });
  it("호환되지 않는 종, 가방에 없음, 모르는 아이템, 전투 중은 거부한다", () => {
    addCreature(10);
    give("hm-fly"); // 종 1 은 하늘을 나는 호환이 아니다
    expect(err(() => teachHm(db, data, moves, acc, "c", "hm-fly", undefined))?.code).toBe("cannot_learn");
    expect(err(() => teachHm(db, data, moves, acc, "c", "hm-cut", undefined))?.code).toBe("no_item");
    expect(err(() => teachHm(db, data, moves, acc, "c", "x", undefined))?.code).toBe("invalid_item");
    expect(err(() => teachHm(db, data, moves, acc, "nobody", "hm-fly", undefined))?.code).toBe("creature_not_found");
    give("hm-cut");
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(err(() => teachHm(db, data, moves, acc, "c", "hm-cut", undefined))).toMatchObject({ status: 409, code: "battle_active" });
  });
  it("대상 목록: 파티만, 파티 순서, can·knows·cannot", () => {
    addCreature(10, "c", 1);
    addCreature(10, "d", 0);
    db.prepare(`UPDATE creatures SET moves_json = ? WHERE id = 'd'`).run(JSON.stringify([{ moveId: 15, pp: 5, maxPp: 25 }]));
    db.prepare(`INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, box_no, box_slot) VALUES ('b', ?, 1, 10, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, NULL, 1, 0)`).run(acc);
    give("hm-cut");
    give("hm-fly");
    const cut = hmTargets(db, data, moves, acc, "hm-cut");
    expect(cut).toMatchObject({ item: "hm-cut", moveId: 15, nameKo: "기술15" });
    expect(cut.creatures.map((x) => [x.id, x.status])).toEqual([["d", "knows"], ["c", "can"]]);
    expect(hmTargets(db, data, moves, acc, "hm-fly").creatures.map((x) => x.status)).toEqual(["cannot", "cannot"]);
    expect(err(() => hmTargets(db, data, moves, acc, "nope"))?.code).toBe("invalid_item");
    db.prepare(`DELETE FROM player_bag`).run();
    expect(err(() => hmTargets(db, data, moves, acc, "hm-cut"))).toMatchObject({ status: 404, code: "no_item" });
  });
});
