import { beforeEach, describe, expect, it } from "vitest";
import type { MoveInfo } from "@kant/gamedata";
import type { LoadedGameData, LoadedMoveData, SpeciesData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { actWild, startTrainer, startWild, type WildCtx } from "../src/wild.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const species: SpeciesData[] = Array.from({ length: 120 }, (_, i) => ({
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
const tackle: MoveInfo = {
  id: 1, identifier: "tackle", nameKo: "몸통박치기", typeId: 1, power: 40, pp: 35, accuracy: 100, priority: 0, damageClass: "physical", target: 10, metaCategory: 0,
  ailment: 0, ailmentChance: 0, flinchChance: 0, statChance: 0, drain: 0, healing: 0, critRate: 0, minHits: null, maxHits: null, statChanges: [],
};
const moves = {
  moves: [tackle],
  learnsets: Object.fromEntries(species.map((s) => [String(s.id), [[1, 1]]])),
  typeChart: {},
  baseExp: Object.fromEntries(species.map((s) => [String(s.id), 64])),
  moveById: new Map([[1, tackle]]),
} as unknown as LoadedMoveData;

let db: ReturnType<typeof openDb>;
let ctx: WildCtx;
let acc: string;
let clock = 1_000_000;
/** 앞에서부터 차례로 값을 돌려주고, 다 쓰면 0 */
const seq = (...vals: number[]) => {
  const q = [...vals];
  return { int: (n: number) => Math.min(q.length > 0 ? q.shift()! : 0, n - 1) };
};
const addCreature = (level: number, slot: number, traded: boolean) => {
  const id = `c${slot}`;
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, traded)
     VALUES (?, ?, 1, ?, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, ?, ?)`,
  ).run(id, acc, level, FAKE_EXPERIENCE["medium-fast"][level - 1], slot, traded ? 1 : 0);
  return id;
};
const addBadges = (n: number) => {
  for (let i = 0; i < n; i++) db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, ?, 0)`).run(acc, `b${i}`);
};
type Ev = { type: string; side?: number; kind?: string; hp?: number; status?: string };
/** 야생 전투를 시작하고(난수 고정 0) 난수를 순서 큐로 바꾼 뒤 첫 기술을 낸다. */
function turn(...rolls: number[]) {
  clock += 10_000; // 같은 계정의 야생 전투 시작 간격 제한을 피한다
  startWild(db, ctx, acc, 1);
  ctx.rng = seq(...rolls);
  const b = actWild(db, ctx, acc, { kind: "move", slot: 0, turn: 0 });
  return { events: b.events as Ev[], battle: b.battle };
}
const types = (ev: Ev[]) => ev.map((e) => e.type + (e.kind ? `:${e.kind}` : ""));

async function fresh() {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 100, 0)`).run(acc);
  ctx = { data, moves, rng: seq(), now: () => clock };
}
beforeEach(fresh);

describe("말 안 듣기(교환받은 포켓몬)", () => {
  // 레벨 30, 뱃지 0개(한도 20): 말을 들을 난수는 0~19, 25 는 무시. 이어서 결과 종류(0 낮잠, 1 게으름, 2 말 안 들음, 3 자기 공격).
  it("낮잠: 잠듦 상태가 되고 상대만 공격한다", () => {
    addCreature(30, 0, true);
    const { events, battle } = turn(25, 0);
    expect(types(events)).toEqual(["turn", "disobey:nap", "status", "move", "damage"]);
    expect(events[2]).toMatchObject({ type: "status", side: 0, status: "slp" });
    expect(events[3]).toMatchObject({ type: "move", side: 1 });
    expect(battle!.player[0]!.status).toBe("slp");
    const mine = JSON.parse((db.prepare(`SELECT state_json FROM wild_battles WHERE account_id = ?`).get(acc) as { state_json: string }).state_json).sides[0].mons[0];
    expect(mine.sleepTurns).toBeGreaterThanOrEqual(2);
    expect(mine.sleepTurns).toBeLessThanOrEqual(4);
  });

  it("이미 상태이상이면 낮잠은 게으름으로 바뀐다", () => {
    const id = addCreature(30, 0, true);
    db.prepare(`UPDATE creatures SET status = 'par' WHERE id = ?`).run(id);
    const { events, battle } = turn(25, 0);
    expect(types(events)).toEqual(["turn", "disobey:loaf", "move", "damage"]);
    expect(battle!.player[0]!.status).toBe("par");
  });

  it("게으름·말 안 들음: 내 기술은 나가지 않고(PP 그대로) 상대만 공격한다", async () => {
    for (const [k, name] of [[1, "loaf"], [2, "ignore"]] as const) {
      await fresh();
      addCreature(30, 0, true);
      const { events, battle } = turn(25, k);
      expect(types(events)).toEqual(["turn", `disobey:${name}`, "move", "damage"]);
      expect(events.filter((e) => e.type === "move" && e.side === 0)).toHaveLength(0);
      const mv = battle!.player[0]!.moves?.[0];
      expect(mv!.pp).toBe(mv!.maxPp);
    }
  });

  it("자기 공격: 자기 HP 가 줄고 hp 가 이벤트에 담기며, 상대도 이어서 공격한다", () => {
    addCreature(30, 0, true);
    const { events, battle } = turn(25, 3);
    expect(types(events)).toEqual(["turn", "disobey:hurt", "move", "damage"]);
    const h = events[1]!;
    expect(h.hp).toBeLessThan(battle!.player[0]!.maxHp);
    expect(h.hp).toBeGreaterThan(0);
  });

  it("자기 공격으로 쓰러지면 기절 처리되고 다른 포켓몬이 있으면 교체를 기다린다(상대는 공격하지 않는다)", () => {
    const id = addCreature(30, 0, true);
    addCreature(5, 1, false);
    db.prepare(`UPDATE creatures SET cur_hp = 1 WHERE id = ?`).run(id);
    const { events, battle } = turn(25, 3);
    expect(types(events)).toEqual(["turn", "disobey:hurt", "faint"]);
    expect(events[1]!.hp).toBe(0);
    expect(battle!.pending).toBe(true);
    expect(battle!.result).toBeNull();
  });

  it("마지막 한 마리가 자기 공격으로 쓰러지면 패배", () => {
    const id = addCreature(30, 0, true);
    db.prepare(`UPDATE creatures SET cur_hp = 1 WHERE id = ?`).run(id);
    const { events, battle } = turn(25, 3);
    expect(types(events)).toContain("faint");
    expect(battle!.result).toBe("lose");
  });

  it("직접 잡은(교환 아님) 포켓몬은 항상 말을 듣는다", () => {
    addCreature(30, 0, false);
    const { events } = turn(25, 0);
    expect(events.some((e) => e.type === "disobey")).toBe(false);
    expect(events.find((e) => e.type === "move")).toMatchObject({ side: 0 });
  });

  it("레벨이 한도 이하이면 항상 말을 듣는다", () => {
    addCreature(20, 0, true);
    expect(turn(999, 0).events.some((e) => e.type === "disobey")).toBe(false);
  });

  it("한도 안쪽 난수(말을 듣는 쪽)이면 무시하지 않는다", () => {
    addCreature(30, 0, true);
    expect(turn(19, 0).events.some((e) => e.type === "disobey")).toBe(false);
  });

  it("뱃지 1개면 한도 30 이라 Lv30 은 말을 듣고, 5개 이상이면 Lv90 도 제한이 없다", () => {
    addCreature(30, 0, true);
    addBadges(1);
    expect(turn(25, 0).events.some((e) => e.type === "disobey")).toBe(false);
    db.prepare(`DELETE FROM wild_battles WHERE account_id = ?`).run(acc);
    db.prepare(`DELETE FROM badges`).run();
    addBadges(5);
    db.prepare(`UPDATE creatures SET level = 90, exp = ? WHERE id = 'c0'`).run(FAKE_EXPERIENCE["medium-fast"][89]!);
    expect(turn(99, 0).events.some((e) => e.type === "disobey")).toBe(false);
  });

  it("교체는 영향을 받지 않는다(기술을 고른 턴에만 굴린다)", () => {
    addCreature(30, 0, true);
    addCreature(5, 1, false);
    startWild(db, ctx, acc, 1);
    ctx.rng = seq(25, 0);
    const r = actWild(db, ctx, acc, { kind: "switch", to: 1, turn: 0 });
    expect((r.events as Ev[]).some((e) => e.type === "disobey")).toBe(false);
  });

  it("자고 있는 동안은 굴리지 않고 엔진이 자는 것을 처리한다", () => {
    const id = addCreature(30, 0, true);
    db.prepare(`UPDATE creatures SET status = 'slp' WHERE id = ?`).run(id);
    const { events } = turn(25, 0);
    expect(events.some((e) => e.type === "disobey")).toBe(false);
  });

  it("트레이너 전투에서도 적용된다", () => {
    addCreature(30, 0, true);
    startTrainer(db, ctx, acc, "tc-gym-1");
    ctx.rng = seq(25, 2);
    const r = actWild(db, ctx, acc, { kind: "move", slot: 0, turn: 0 });
    expect(types(r.events as Ev[])).toContain("disobey:ignore");
  });
});
