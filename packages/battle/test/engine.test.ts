import { describe, expect, it } from "vitest";
import type { MoveInfo } from "@kant/gamedata";
import { type BattleData, type BattleEvent, type Rng, computeDamage, effectiveness, makeMon, newBattle, runTurn, speedOf } from "../src/index.js";

const NORMAL = 1, FIRE = 10, GRASS = 12, GHOST = 8;
const base = { power: null, pp: 10, accuracy: 100, priority: 0, damageClass: "physical" as const, target: 10, metaCategory: 0, ailment: 0, ailmentChance: 0, flinchChance: 0, statChance: 0, drain: 0, healing: 0, critRate: 0, minHits: null, maxHits: null, statChanges: [] };
const mv = (o: Partial<MoveInfo> & { id: number; typeId: number }): MoveInfo => ({ identifier: `m${o.id}`, nameKo: `기술${o.id}`, ...base, ...o });
const MOVES = [
  mv({ id: 1, typeId: NORMAL, power: 40 }), // 몸통
  mv({ id: 2, typeId: FIRE, power: 40, damageClass: "special", metaCategory: 4, ailment: 4, ailmentChance: 100 }), // 불 + 화상
  mv({ id: 3, typeId: NORMAL, damageClass: "status", target: 11, metaCategory: 2, statChanges: [{ stat: "atk", change: -1 }] }), // 울음소리
  mv({ id: 4, typeId: GRASS, damageClass: "status", metaCategory: 1, ailment: 2 }), // 수면
  mv({ id: 5, typeId: NORMAL, power: 40, priority: 1 }), // 전광석화
  mv({ id: 6, typeId: NORMAL, power: 40, accuracy: 50 }),
];
const data: BattleData = {
  move: (id) => MOVES.find((m) => m.id === id),
  typeChart: { [NORMAL]: { [GHOST]: 0 }, [FIRE]: { [GRASS]: 2, [FIRE]: 0.5 } },
};
/** n 이 몇이든 항상 v 를 돌려준다(경계는 n-1 로 자른다). */
const fixed = (v: number): Rng => ({ int: (n) => Math.min(v, n - 1) });
const stats = (o: Partial<{ hp: number; atk: number; def: number; spa: number; spd: number; spe: number }> = {}) => ({ hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 50, ...o });
const mon = (name: string, o: { types?: number[]; moves?: number[]; stats?: ReturnType<typeof stats>; level?: number } = {}) =>
  makeMon({ speciesId: 1, nameKo: name, level: o.level ?? 50, types: o.types ?? [NORMAL], stats: o.stats ?? stats(), moves: (o.moves ?? [1]).map((id) => ({ moveId: id, pp: 10, maxPp: 10 })) });
const types = (ev: BattleEvent[]) => ev.map((e) => e.type);

describe("피해 계산", () => {
  const a = mon("가", { types: [FIRE] }); // 노말 기술에 자속이 붙지 않는다
  const d = mon("나");
  it("기본: Lv50 공격 100 방어 100 위력 40 → 최대 난수 19", () => {
    expect(computeDamage(a, d, MOVES[0]!, { crit: false, roll: 100, eff: 1 })).toBe(19);
  });
  it("난수 85%, 자속 1.5배, 급소 1.5배, 상성 2배", () => {
    expect(computeDamage(a, d, MOVES[0]!, { crit: false, roll: 85, eff: 1 })).toBe(16);
    expect(computeDamage(a, d, MOVES[0]!, { crit: true, roll: 100, eff: 1 })).toBe(28);
    expect(computeDamage(a, d, MOVES[0]!, { crit: false, roll: 100, eff: 2 })).toBe(38);
    expect(computeDamage(mon("자속", { types: [NORMAL] }), d, mv({ id: 9, typeId: NORMAL, power: 40 }), { crit: false, roll: 100, eff: 1 })).toBe(28);
  });
  it("화상은 물리 피해를 절반으로, 급소는 불리한 단계를 무시", () => {
    const burned = { ...a, status: "brn" as const };
    expect(computeDamage(burned, d, MOVES[0]!, { crit: false, roll: 100, eff: 1 })).toBe(9);
    const weak = { ...a, stages: { ...a.stages, atk: -2 } };
    expect(computeDamage(weak, d, MOVES[0]!, { crit: false, roll: 100, eff: 1 })).toBeLessThan(19);
    expect(computeDamage(weak, d, MOVES[0]!, { crit: true, roll: 100, eff: 1 })).toBe(28);
  });
  it("상성 곱셈과 무효", () => {
    expect(effectiveness(data, FIRE, [GRASS, GRASS])).toBe(4);
    expect(effectiveness(data, NORMAL, [GHOST])).toBe(0);
  });
});

describe("턴 진행", () => {
  it("속도가 빠른 쪽이 먼저, 우선도 기술이 더 먼저", () => {
    const st = newBattle([mon("느림", { stats: stats({ spe: 10 }), moves: [5] })], [mon("빠름", { stats: stats({ spe: 90 }) })]);
    const ev = runTurn(st, [{ kind: "move", slot: 0 }, { kind: "move", slot: 0 }], data, fixed(0));
    const moves = ev.filter((e) => e.type === "move");
    expect(moves.map((e) => (e as { side: number }).side)).toEqual([0, 1]); // 우선도 1 인 느림(0)이 먼저
    const st2 = newBattle([mon("느림", { stats: stats({ spe: 10 }) })], [mon("빠름", { stats: stats({ spe: 90 }) })]);
    const ev2 = runTurn(st2, [{ kind: "move", slot: 0 }, { kind: "move", slot: 0 }], data, fixed(0));
    expect(ev2.filter((e) => e.type === "move").map((e) => (e as { side: number }).side)).toEqual([1, 0]);
  });
  it("명중 실패, PP 감소", () => {
    const st = newBattle([mon("가", { moves: [6] })], [mon("나")]);
    const ev = runTurn(st, [{ kind: "move", slot: 0 }, null], data, fixed(99));
    expect(types(ev)).toContain("miss");
    expect(st.sides[0].mons[0]!.moves[0]!.pp).toBe(9);
    expect(st.sides[1].mons[0]!.hp).toBe(100);
  });
  it("상성 무효는 피해 없이 효과 없음", () => {
    const st = newBattle([mon("가")], [mon("유령", { types: [GHOST] })]);
    const ev = runTurn(st, [{ kind: "move", slot: 0 }, null], data, fixed(0));
    expect(types(ev)).toContain("noeffect");
    expect(st.sides[1].mons[0]!.hp).toBe(100);
  });
  it("울음소리: 상대 공격 단계 -1, 수면: 잠들면 못 움직이다 깬다", () => {
    const st = newBattle([mon("가", { moves: [3, 4] })], [mon("나")]);
    runTurn(st, [{ kind: "move", slot: 0 }, null], data, fixed(0));
    expect(st.sides[1].mons[0]!.stages.atk).toBe(-1);
    const ev = runTurn(st, [{ kind: "move", slot: 1 }, { kind: "move", slot: 0 }], data, fixed(0));
    expect(st.sides[1].mons[0]!.status).toBe("slp");
    expect(ev.filter((e) => e.type === "cant")).toMatchObject([{ side: 1, reason: "slp" }]); // 같은 턴에 먼저 걸렸으니 바로 못 움직인다
    const next = runTurn(st, [{ kind: "move", slot: 0 }, { kind: "move", slot: 0 }], data, fixed(0));
    expect(types(next)).toContain("wake"); // 잠든 턴 수(1)가 지나 다음 턴에 깨어난다
    expect(st.sides[1].mons[0]!.status).toBeNull();
  });
  it("화상: 매 턴 끝에 최대 체력 1/16", () => {
    const st = newBattle([mon("가", { moves: [2] })], [mon("풀", { types: [GRASS] })]);
    const ev = runTurn(st, [{ kind: "move", slot: 0 }, null], data, fixed(0));
    expect(st.sides[1].mons[0]!.status).toBe("brn");
    expect(ev.find((e) => e.type === "residual")).toMatchObject({ amount: 6, status: "brn" });
  });
  it("마비는 속도 절반", () => {
    const m = mon("가", { stats: stats({ spe: 100 }) });
    expect(speedOf(m)).toBe(100);
    expect(speedOf({ ...m, status: "par" })).toBe(50);
  });
  it("PP 가 없으면 발버둥, 반동을 받는다", () => {
    const st = newBattle([mon("가")], [mon("나")]);
    st.sides[0].mons[0]!.moves[0]!.pp = 0;
    const ev = runTurn(st, [{ kind: "move", slot: 0 }, null], data, fixed(0));
    expect(ev.find((e) => e.type === "move")).toMatchObject({ moveId: 0 });
    expect(st.sides[0].mons[0]!.hp).toBeLessThan(100);
  });
});

describe("기절과 승패", () => {
  it("기절하면 교체를 받고, 남은 포켓몬이 없으면 끝난다", () => {
    const weak = mon("약함", { stats: stats({ hp: 1 }) });
    const spare = mon("예비");
    const st = newBattle([mon("가")], [weak, spare]);
    const ev = runTurn(st, [{ kind: "move", slot: 0 }, null], data, fixed(0));
    expect(types(ev)).toContain("faint");
    expect(st.pending).toEqual([1]);
    expect(st.winner).toBeNull();
    runTurn(st, [null, { kind: "switch", to: 1 }], data, fixed(0));
    expect(st.pending).toEqual([]);
    expect(st.sides[1].active).toBe(1);
    const st2 = newBattle([mon("가")], [mon("약함", { stats: stats({ hp: 1 }) })]);
    const ev2 = runTurn(st2, [{ kind: "move", slot: 0 }, null], data, fixed(0));
    expect(ev2.at(-1)).toEqual({ type: "end", winner: 0 });
    expect(st2.winner).toBe(0);
  });
});

describe("말 안 듣기(disobey 행동)", () => {
  it("낮잠: 잠듦 2~4턴, 상대 공격만 이어진다", () => {
    const st = newBattle([mon("가")], [mon("나")]);
    const ev = runTurn(st, [{ kind: "disobey", result: "nap" }, { kind: "move", slot: 0 }], data, fixed(0));
    expect(types(ev)).toEqual(["turn", "disobey", "status", "move", "damage"]);
    expect(st.sides[0].mons[0]!.status).toBe("slp");
    expect(st.sides[0].mons[0]!.sleepTurns).toBe(2);
    const st2 = newBattle([mon("가")], [mon("나")]);
    runTurn(st2, [{ kind: "disobey", result: "nap" }, null], data, fixed(2));
    expect(st2.sides[0].mons[0]!.sleepTurns).toBe(4);
  });
  it("이미 상태이상이면 낮잠 대신 게으름", () => {
    const st = newBattle([mon("가")], [mon("나")]);
    st.sides[0].mons[0]!.status = "par";
    const ev = runTurn(st, [{ kind: "disobey", result: "nap" }, null], data, fixed(1));
    expect(ev[1]).toEqual({ type: "disobey", side: 0, kind: "loaf" });
  });
  it("자기 공격: 위력 40 무속성 피해를 자기에게, hp 기록, 쓰러지면 faint·end", () => {
    const st = newBattle([mon("가")], [mon("나")]);
    const ev = runTurn(st, [{ kind: "disobey", result: "hurt" }, null], data, fixed(0));
    expect(ev[1]).toMatchObject({ type: "disobey", kind: "hurt" });
    expect(st.sides[0].mons[0]!.hp).toBe((ev[1] as { hp: number }).hp);
    expect(st.sides[0].mons[0]!.hp).toBeLessThan(100);
    const weak = mon("가", { stats: stats({ hp: 1 }) });
    const st2 = newBattle([weak], [mon("나")]);
    const ev2 = runTurn(st2, [{ kind: "disobey", result: "hurt" }, { kind: "move", slot: 0 }], data, fixed(0));
    expect(types(ev2)).toEqual(["turn", "disobey", "faint", "end"]);
    expect(st2.winner).toBe(1);
  });
});
