import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { makeMon, type Mon } from "@kant/battle";
import type { MoveInfo } from "@kant/gamedata";
import { loadGameData, loadMoveData } from "@kant/gamedata";
import { TRAINER_DEFS } from "../src/trainers.js";
import { chooseSmartSlot, expectedDamage, leagueMoveset, moveScore } from "../src/leagueAi.js";

// 포켓몬리그 팀 데이터(실제 데이터) + 행동 선택(AI) 검사. data/generated 가 없으면(CI 등) 팀 검사는 건너뛴다.
const gdPath = fileURLToPath(new URL("../../../data/generated/gamedata.json", import.meta.url));
const mdPath = fileURLToPath(new URL("../../../data/generated/movedata.json", import.meta.url));
const has = existsSync(gdPath) && existsSync(mdPath);

const league = TRAINER_DEFS.filter((d) => d.league).sort((a, b) => a.league!.index - b.league!.index);

describe.skipIf(!has)("포켓몬리그 팀(실제 데이터)", () => {
  const data = has ? loadGameData(gdPath) : null!;
  const moves = has ? loadMoveData(mdPath) : null!;
  it("사천왕 4명 + 챔피언: 타입 id·마릿수·레벨 범위·1~5세대·같은 타입 포켓몬만, 중복 종 없음", () => {
    expect(league.map((d) => [d.league!.typeId, d.teams[0]!.length])).toEqual([[14, 5], [4, 5], [2, 5], [17, 5], [16, 6]]);
    for (const d of league) {
      const champion = d.id === "league-lance";
      const ids = d.teams[0]!.map(([sp]) => sp);
      expect(new Set(ids).size, d.id).toBe(ids.length);
      for (const [sp, lv] of d.teams[0]!) {
        const s = data.speciesById.get(sp)!;
        expect(s, `${d.id} ${sp}`).toBeDefined();
        expect(s.generation, `${d.id} ${s.nameKo}`).toBeLessThanOrEqual(5);
        expect(s.types, `${d.id} ${s.nameKo}`).toContain(d.league!.typeId);
        expect(s.isLegendary || s.isMythical, s.nameKo).toBe(false);
        // 사천왕 Lv.80 안팎(78~83), 챔피언 Lv.90 안팎(88~92)
        expect(lv).toBeGreaterThanOrEqual(champion ? 88 : 78);
        expect(lv).toBeLessThanOrEqual(champion ? 92 : 83);
      }
      // 레벨은 앞에서 뒤로 오르는 순서(에이스가 마지막)
      const lvs = d.teams[0]!.map(([, lv]) => lv);
      expect([...lvs].sort((a, b) => a - b)).toEqual(lvs);
    }
  });
  it("기술 4개: 공격 기술 위주 3개 이상, 같은 타입만 4개 고르지 않고 자속 기술이 하나 이상 있다, 그 레벨에 배울 수 있는 기술뿐(레벨업·CD·HM)", () => {
    for (const d of league) {
      for (const [sp, lv] of d.teams[0]!) {
        const s = data.speciesById.get(sp)!;
        const set = leagueMoveset(moves, sp, lv, s.types);
        expect(set.length, `${d.id} ${s.nameKo}`).toBeGreaterThanOrEqual(3);
        expect(set.length).toBeLessThanOrEqual(4);
        // 배울 수 있는 기술 = 그 레벨까지의 레벨업 기술 + 기술머신 CD·비전머신 호환표에 이 종이 있는 기술
        const learnable = new Set((moves.learnsets[String(sp)] ?? []).filter(([l]) => l <= lv).map(([, id]) => id));
        for (const table of [moves.cdLearners, moves.hmLearners]) for (const [id, list] of Object.entries(table)) if (list.includes(sp)) learnable.add(Number(id));
        const infos = set.map((m) => moves.moveById.get(m.moveId)!);
        for (const m of infos) {
          expect(learnable.has(m.id), `${s.nameKo} ${m.nameKo}`).toBe(true);
          expect(m.power, `${s.nameKo} ${m.nameKo}`).toBeGreaterThan(0);
        }
        expect(infos.some((m) => s.types.includes(m.typeId)), `${s.nameKo} 자속 기술`).toBe(true);
        // 원작에서 준비·반동 턴이 있는데 이 엔진엔 없는 기술(파괴광선 등)은 쓰지 않는다
        for (const m of infos) expect(["hyper-beam", "giga-impact", "solar-beam", "fly", "dig", "explosion", "self-destruct"], m.identifier).not.toContain(m.identifier);
        expect(Math.max(...infos.map((m) => m.power!)), `${s.nameKo} 최대 위력`).toBeGreaterThanOrEqual(70);
      }
    }
  });
});

// ---- 행동 선택(AI) ----
const mv = (over: Partial<MoveInfo>): MoveInfo => ({
  id: 1, identifier: "m", nameKo: "기술", typeId: 1, power: 80, pp: 10, accuracy: 100, priority: 0, damageClass: "physical", target: 10, metaCategory: 0,
  ailment: 0, ailmentChance: 0, flinchChance: 0, statChance: 0, drain: 0, healing: 0, critRate: 0, minHits: null, maxHits: null, statChanges: [], ...over,
});
const W = mv({ id: 10, identifier: "surf", typeId: 11, power: 90, damageClass: "special" });
const N = mv({ id: 11, identifier: "body", typeId: 1, power: 85, damageClass: "physical" });
const G = mv({ id: 12, identifier: "razor", typeId: 12, power: 55, accuracy: 95, damageClass: "special" });
const T = mv({ id: 13, identifier: "growl", typeId: 1, power: null, damageClass: "status" });
const F = mv({ id: 14, identifier: "quick", typeId: 1, power: 40, priority: 1 });
const table = new Map([W, N, G, T, F].map((m) => [m.id, m]));
const chart = { "11": { "10": 2, "11": 0.5, "12": 0.5 }, "12": { "11": 2, "10": 0.5, "12": 0.5 }, "1": {} } as Record<string, Record<string, number>>;
const bd = { move: (id: number) => table.get(id), typeChart: chart };
const stats = { hp: 300, atk: 200, def: 150, spa: 200, spd: 150, spe: 100 };
const mon = (types: number[], moveIds: number[], hp = 300): Mon =>
  makeMon({ speciesId: 1, nameKo: "시험", level: 80, types, stats: { ...stats, hp }, moves: moveIds.map((id) => ({ moveId: id, pp: 10, maxPp: 10 })), hp });
const rngOf = (v: number) => ({ int: (n: number) => Math.min(v, n - 1) });

describe("리그 행동 선택(AI)", () => {
  it("타입 상성을 따진다: 불 타입 상대에게는 물 기술(2배)을 고르고, 물 타입 상대에게는 풀 기술을 고른다", () => {
    const me = mon([13], [11, 10, 12]); // (자속 없는 전기 타입) 무속성 몸통박치기·물·풀
    expect(chooseSmartSlot(me, mon([10], [11], 400), bd, rngOf(0))).toBe(1); // vs 불: 물(2배)
    expect(chooseSmartSlot(me, mon([11], [11], 400), bd, rngOf(0))).toBe(2); // vs 물: 풀(2배) > 몸통박치기
  });
  it("확실히 쓰러뜨릴 수 있는 기술이 있으면(상대 체력이 낮을 때) 그 기술을, 우선도·명중이 높은 것부터", () => {
    const me = mon([13], [10, 11, 14]);
    const weak = mon([10], [11], 5); // 체력 5: 어떤 공격이든 쓰러뜨린다 → 우선도 +1 인 기술
    expect(chooseSmartSlot(me, weak, bd, rngOf(0))).toBe(2);
    const half = mon([13], [10, 11, 14], 300);
    // 체력이 넉넉하면 예상 피해가 가장 큰 기술(물 vs 무속성 상대: 90 특수 vs 85 물리 중 계산이 큰 쪽)
    const pick = chooseSmartSlot(half, mon([1], [11], 1000), bd, rngOf(0));
    const dmg = [10, 11, 14].map((id) => expectedDamage(half, mon([1], [11], 1000), table.get(id)!, bd) * (table.get(id)!.accuracy! / 100));
    expect(pick).toBe(dmg.indexOf(Math.max(...dmg)));
  });
  it("변화 기술은 고르지 않고, PP 없는 기술은 건너뛴다, 공격 기술이 없으면 PP 남은 기술", () => {
    const me = mon([13], [13, 11]);
    expect(chooseSmartSlot(me, mon([1], [11]), bd, rngOf(0))).toBe(1);
    me.moves[1]!.pp = 0;
    expect(chooseSmartSlot(me, mon([1], [11]), bd, rngOf(0))).toBe(0); // 변화 기술뿐이면 그 기술
    me.moves.forEach((m) => (m.pp = 0));
    expect(chooseSmartSlot(me, mon([1], [11]), bd, rngOf(0))).toBe(0); // PP 전부 없음: 엔진이 발버둥
  });
  it("기술 점수: 위력×명중×자속, 스스로 쓰러지는 기술은 0", () => {
    expect(moveScore(mv({ power: 100, accuracy: 100, typeId: 11 }), [11])).toBe(150);
    expect(moveScore(mv({ power: 100, accuracy: 50, typeId: 11 }), [1])).toBe(50);
    expect(moveScore(mv({ identifier: "explosion", power: 250 }), [1])).toBe(0);
    expect(moveScore(mv({ power: null }), [1])).toBe(0);
  });
});
