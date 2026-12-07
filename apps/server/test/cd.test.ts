import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { loadMoveData, type LoadedGameData, type LoadedMoveData, type MoveInfo } from "@kant/gamedata";
import { CD_REWARD_PERCENT, type CreatureMovesResponse } from "@kant/shared";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { addCd, rollBoxCd } from "../src/cd.js";
import { openBox } from "../src/box-open.js";
import { MovesError, cdTargets, getMoves, learnMove, listCds, teachCd } from "../src/moves.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const natures = [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }];
const species = [1, 2].map((id) => ({ id, nameKo: `종${id}`, nameEn: `s${id}`, generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const, evolvesFromId: null, evolutionChainId: id, types: [1], baseStats: { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 }, abilities: { normal: [1], hidden: null } }));
const data = {
  species, experience: FAKE_EXPERIENCE, natures, abilities: [{ id: 1, identifier: "a", nameKo: "특성" }],
  towns: [{ generation: 1 }], townCandidates: { "1": [1, 2] },
  speciesById: new Map(species.map((s) => [s.id, s])), natureById: new Map(natures.map((n) => [n.id, n])),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), typeById: new Map(), eggCandidates: [],
} as unknown as LoadedGameData;
const mv = (id: number, typeId = 1): MoveInfo => ({
  id, identifier: `m${id}`, nameKo: `기술${id}`, typeId, power: 40, pp: 10 + id, accuracy: 100, priority: 0, damageClass: "physical", target: 10, metaCategory: 0,
  ailment: 0, ailmentChance: 0, flinchChance: 0, statChance: 0, drain: 0, healing: 0, critRate: 0, minHits: null, maxHits: null, statChanges: [],
});
const list = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => mv(i, i === 9 ? 6 : 1));
const moves = {
  moves: list,
  learnsets: { "1": [[1, 1], [5, 2], [10, 3], [15, 4], [20, 5], [30, 6]], "2": [] },
  typeChart: {},
  baseExp: {},
  hmLearners: {},
  cdMoveIds: [7, 8, 9],
  cdLearners: { "7": [1], "8": [1, 2], "9": [2] },
  moveById: new Map(list.map((m) => [m.id, m])),
} as unknown as LoadedMoveData;

let db: ReturnType<typeof openDb>;
let acc: string;
const bag = (item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty ?? 0;
let slotNo = 0;
/** 레벨 5 는 기술 2개([1,2]), 레벨 20 은 4개([2,3,4,5])로 시작한다. */
const add = (level = 5, species_id = 1, id = "c") =>
  db.prepare(`INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot) VALUES (?, ?, ?, ?, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, ?)`).run(id, acc, species_id, level, slotNo++);
const known = (id = "c") => getMoves(db, data, moves, acc, id).current.map((m) => m.moveId);
const forgotten = (id = "c") => (db.prepare(`SELECT forgotten_moves_json AS f FROM creatures WHERE id = ?`).get(id) as { f: string | null }).f;
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as MovesError;
  }
  return null;
};
/** 호출 순서대로 값을 돌려주는 rng(모자라면 0). */
const seq = (...v: number[]) => {
  let i = 0;
  return (n: number) => Math.min(v[i++] ?? 0, n - 1);
};

beforeEach(async () => {
  slotNo = 0;
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});

describe("상자 CD", () => {
  const ready = (balance = 5000) => db.prepare(`INSERT OR REPLACE INTO players (id, input_balance, last_input_sync_ms, has_box, selected_town) VALUES (?, ?, 0, 1, 1)`).run(acc, balance);

  it("25% 추첨: 24 는 당첨, 25 는 꽝", () => {
    expect(CD_REWARD_PERCENT).toBe(25);
    expect(rollBoxCd(db, moves, acc, seq(24, 0))).toMatchObject({ moveId: 7, nameKo: "기술7", typeId: 1 });
    expect(bag("tm-7")).toBe(1);
    expect(rollBoxCd(db, moves, acc, seq(25))).toBeNull();
    expect(bag("tm-8")).toBe(0);
  });
  it("현재 보유하지 않은 CD 중에서 고른다(균등), 전부 보유면 전체에서 중복 지급", () => {
    addCd(db, acc, 7);
    // 후보는 [8, 9]: 0번 → 8, 1번 → 9
    expect(rollBoxCd(db, moves, acc, seq(0, 0))?.moveId).toBe(8);
    expect(rollBoxCd(db, moves, acc, seq(0, 0))?.moveId).toBe(9);
    expect([bag("tm-7"), bag("tm-8"), bag("tm-9")]).toEqual([1, 1, 1]);
    // 전부 보유: 전체 [7,8,9] 에서 뽑아 수량이 늘어난다
    expect(rollBoxCd(db, moves, acc, seq(0, 0))?.moveId).toBe(7);
    expect(bag("tm-7")).toBe(2);
  });
  it("소모해서 없어진 CD 는 다시 추첨 대상이 된다", () => {
    for (const id of [7, 8, 9]) addCd(db, acc, id);
    db.prepare(`UPDATE player_bag SET qty = 0 WHERE account_id = ? AND item = 'tm-8'`).run(acc);
    expect(rollBoxCd(db, moves, acc, seq(0, 0))?.moveId).toBe(8);
  });
  it("후보가 비어 있으면 추첨하지 않는다", () => {
    expect(rollBoxCd(db, { cdMoveIds: [], moveById: new Map() }, acc, seq(0))).toBeNull();
  });
  it("openBox: 기본 보상과 함께 reward.cd 가 나오고 가방에 들어가며, 같은 requestId 는 처음 결과를 그대로(CD 한 번만)", () => {
    ready();
    // 알 추첨(rng(100)): 50 → 일반 포켓몬, 종 고르기 0, 레벨 0, ... , CD 추첨 0 → 당첨, CD 고르기 0
    const rng = (n: number) => (n === 100 ? (calls++ === 0 ? 50 : 0) : 0);
    let calls = 0;
    const first = openBox(db, data, acc, "r1", rng, 1000, moves);
    expect(first.reward.kind).toBe("creature");
    expect(first.reward.cd).toMatchObject({ moveId: 7 });
    expect(bag("tm-7")).toBe(1);
    const again = openBox(db, data, acc, "r1", () => 99, 2000, moves);
    expect(again).toEqual(first);
    expect(bag("tm-7")).toBe(1);
  });
  it("openBox: 알이 나와도 CD 를 독립으로 받는다(상자당 최대 2개), 꽝이면 cd 없음", () => {
    ready();
    let n100 = 0;
    // 첫 100 → 0(알), 두 번째 100 → 0(CD 당첨)
    const egg = openBox(db, data, acc, "e1", (n) => (n === 100 ? (n100++, 0) : 0), 1, moves);
    expect(egg.reward.kind).toBe("egg");
    expect(egg.reward.cd).toBeDefined();
    ready();
    n100 = 0;
    const none = openBox(db, data, acc, "e2", (n) => (n === 100 ? (n100++ === 0 ? 0 : 99) : 0), 1, moves);
    expect(none.reward.kind).toBe("egg");
    expect(none.reward.cd).toBeUndefined();
    expect(bag("tm-7")).toBe(1);
  });
  it("기술 데이터가 없으면(moves 생략) CD 추첨을 건너뛴다", () => {
    ready();
    expect(openBox(db, data, acc, "n1", () => 0, 1).reward.cd).toBeUndefined();
  });
});

describe("CD 가르치기", () => {
  it("목록: 가진 CD 만 기술 번호 순으로, 수량과 기술 정보 포함. CD 가 아닌 키는 무시", () => {
    addCd(db, acc, 9);
    addCd(db, acc, 7, 2);
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'tm-99', 1), (?, 'hm-cut', 1)`).run(acc, acc);
    expect(listCds(db, moves, acc).cds).toEqual([
      { item: "tm-7", moveId: 7, nameKo: "기술7", typeId: 1, qty: 2, damageClass: "physical", power: 40, accuracy: 100, pp: 17, flavor: "" },
      { item: "tm-9", moveId: 9, nameKo: "기술9", typeId: 6, qty: 1, damageClass: "physical", power: 40, accuracy: 100, pp: 19, flavor: "" },
    ]);
  });
  it("대상 목록: 배울 수 있음/이미 배움/배울 수 없음, CD 없으면 404, 모르는 키 400", () => {
    add(5, 1, "a");
    add(5, 2, "b");
    expect(err(() => cdTargets(db, data, moves, acc, "tm-8"))?.status).toBe(404);
    expect(err(() => cdTargets(db, data, moves, acc, "tm-99"))).toMatchObject({ status: 400, code: "invalid_item" });
    expect(err(() => cdTargets(db, data, moves, acc, "hm-cut"))?.status).toBe(400);
    addCd(db, acc, 7);
    expect(cdTargets(db, data, moves, acc, "tm-7").creatures.map((c) => c.status)).toEqual(["can", "cannot"]);
    db.prepare(`UPDATE creatures SET moves_json = ? WHERE id = 'a'`).run(JSON.stringify([{ moveId: 7, pp: 1, maxPp: 1 }]));
    expect(cdTargets(db, data, moves, acc, "tm-7").creatures[0]!.status).toBe("knows");
  });
  it("성공: 기술을 배우고 CD 가 1개 줄어든다(수량 2 → 1, 마지막 1개는 0)", () => {
    add(5);
    addCd(db, acc, 7, 2);
    const r = teachCd(db, data, moves, acc, "c", "tm-7", undefined);
    expect(r.current.map((m) => m.moveId)).toEqual([1, 2, 7]);
    expect(known()).toEqual([1, 2, 7]);
    expect(r.left).toBe(1);
    expect(bag("tm-7")).toBe(1);
    // 같은 CD 를 같은 포켓몬에게 또: 이미 배움 → 거부, CD 그대로
    expect(err(() => teachCd(db, data, moves, acc, "c", "tm-7", undefined))).toMatchObject({ status: 400, code: "already_known" });
    expect(bag("tm-7")).toBe(1);
  });
  it("마지막 CD 를 쓰면 0개가 된다", () => {
    add(5);
    addCd(db, acc, 8);
    expect(teachCd(db, data, moves, acc, "c", "tm-8", undefined).left).toBe(0);
    expect(bag("tm-8")).toBe(0);
    expect(listCds(db, moves, acc).cds).toEqual([]);
  });
  it("거부: 호환 안 됨·CD 없음·모르는 키·다른 사람 포켓몬 — 변화 없음", () => {
    add(5, 2, "b");
    addCd(db, acc, 7); // 종 2 는 7 을 못 배운다
    expect(err(() => teachCd(db, data, moves, acc, "b", "tm-7", undefined))).toMatchObject({ status: 400, code: "cannot_learn" });
    expect(bag("tm-7")).toBe(1);
    expect(known("b")).not.toContain(7);
    expect(err(() => teachCd(db, data, moves, acc, "b", "tm-8", undefined))).toMatchObject({ status: 404, code: "no_item" });
    expect(err(() => teachCd(db, data, moves, acc, "b", "tm-99", undefined))?.code).toBe("invalid_item");
    expect(err(() => teachCd(db, data, moves, acc, "nope", "tm-7", undefined))?.code).toBe("creature_not_found");
    expect(bag("tm-7")).toBe(1);
  });
  it("기술 4개: 잊을 칸이 없으면 400 forget_required(CD 그대로), 잘못된 칸 400, 고르면 교체되고 잊은 기술 기록에 들어간다", () => {
    add(20); // 아는 기술 [2,3,4,5]
    addCd(db, acc, 7);
    expect(err(() => teachCd(db, data, moves, acc, "c", "tm-7", undefined))).toMatchObject({ status: 400, code: "forget_required" });
    expect(err(() => teachCd(db, data, moves, acc, "c", "tm-7", 4))?.code).toBe("invalid_slot");
    expect(err(() => teachCd(db, data, moves, acc, "c", "tm-7", "0"))?.code).toBe("invalid_slot");
    expect(bag("tm-7")).toBe(1);
    expect(known()).toEqual([2, 3, 4, 5]);
    const r = teachCd(db, data, moves, acc, "c", "tm-7", 0);
    expect(known()).toEqual([7, 3, 4, 5]);
    expect(JSON.parse(forgotten()!)).toEqual([2]);
    expect(r.left).toBe(0);
    expect(bag("tm-7")).toBe(0);
  });
  it("잊은 기술도 CD 로는 입력 횟수 없이 다시 배우고, 잊은 기술 기록에서 빠진다", () => {
    add(20); // [2,3,4,5]
    db.prepare(`INSERT OR REPLACE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(acc);
    db.prepare(`UPDATE creatures SET forgotten_moves_json = '[7]' WHERE id = 'c'`).run();
    addCd(db, acc, 7);
    teachCd(db, data, moves, acc, "c", "tm-7", 3);
    expect(known()).toEqual([2, 3, 4, 7]);
    expect(JSON.parse(forgotten()!)).toEqual([5]);
    expect((db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(acc) as { b: number }).b).toBe(0);
  });
  it("전투 중이면 409, 아무것도 바뀌지 않는다", () => {
    add(20);
    addCd(db, acc, 7);
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(err(() => teachCd(db, data, moves, acc, "c", "tm-7", 0))).toMatchObject({ status: 409, code: "battle_active" });
    expect(bag("tm-7")).toBe(1);
  });
  it("CD 로 잊은 기술은 일반 떠올리기(learnMove)에서 다시 나오고, 일반 떠올리기와 섞여도 충돌하지 않는다", () => {
    add(20);
    addCd(db, acc, 7);
    teachCd(db, data, moves, acc, "c", "tm-7", 0); // 2 를 잊는다
    const r: CreatureMovesResponse = learnMove(db, data, moves, acc, "c", 1, 0); // 칸이 가득: 7 을 잊고 1 을 배운다
    expect(r.current.map((m) => m.moveId)).toEqual([1, 3, 4, 5]);
  });
});

describe("실제 데이터(data/generated/movedata.json)", () => {
  const p = join(__dirname, "../../../data/generated/movedata.json");
  it.skipIf(!existsSync(p))("CD 후보 = 1~5세대 본가 기술머신 기술 164개(플래시 포함: 알프 프테라 숨은 방용), 비전머신 기술 없음, 웅의 바위 CD(tm-157)는 후보이자 바위 타입, 3~5세대 기술머신도 후보", () => {
    const real = loadMoveData(p);
    expect(real.cdMoveIds).toHaveLength(164);
    for (const id of [237, 355, 416, 503]) expect(real.cdMoveIds).toContain(id); // 잠재파워·날개쉬기(4세대)·기가임팩트·열탕(5세대) 같은 3~5세대 기술머신
    for (const hm of [15, 19, 57, 70]) expect(real.cdMoveIds).not.toContain(hm);
    expect(real.cdMoveIds).toContain(148); // 플래시: 이 게임에서 배울 수 있는 유일한 길이 CD 다
    expect(real.moveById.get(148)).toMatchObject({ identifier: "flash" });
    expect(real.cdLearners["148"]!.length).toBeGreaterThan(0);
    expect(real.cdMoveIds).toContain(157);
    expect(real.moveById.get(157)).toMatchObject({ identifier: "rock-slide", typeId: 6 });
    // 이상해씨(1): 1세대 기술머신(몸통박치기 계열·독가루 등)은 그대로 호환된다(2세대 기술머신이 더해져 더 많다)
    const bulbasaur = real.cdMoveIds.filter((id) => real.cdLearners[String(id)]?.includes(1)).map((id) => real.moveById.get(id)!.identifier);
    for (const m of ["swords-dance", "body-slam", "take-down", "double-edge", "mega-drain", "solar-beam", "toxic", "rage", "mimic", "double-team", "reflect", "bide", "rest", "substitute"]) expect(bulbasaur).toContain(m);
    expect(real.cdLearners["66"]!.length).toBeGreaterThan(0); // 입을 쓰는 기술 CD 의 호환이 비어 있지 않다
  });
});
