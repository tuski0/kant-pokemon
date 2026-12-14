import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadGameData, loadMoveData } from "@kant/gamedata";
import { ENCOUNTERS, FISHING_ENCOUNTERS, SEA_ENCOUNTERS, TIME_ENCOUNTERS, encounterTable, fishingTable, seaTable } from "../src/wild.js";

// 5세대를 연 뒤(2026-12-07) 야생 출현표의 설계 규칙을 실제 데이터로 검사한다. data/generated 가 없으면(CI 등) 건너뛴다.
const gdPath = fileURLToPath(new URL("../../../data/generated/gamedata.json", import.meta.url));
const mdPath = fileURLToPath(new URL("../../../data/generated/movedata.json", import.meta.url));
const has = existsSync(gdPath) && existsSync(mdPath);

type Table = { id: number; weight: number; min: number; max: number }[];
const all: [string, Table, [number, number]][] = [
  ...Object.entries(ENCOUNTERS).map(([k, t]) => [`풀숲·동굴 section ${k}`, t, [8, Number(k) >= 23 ? 20 : 15]] as [string, Table, [number, number]]), // 23~25 = 챔피언로드(종 다양, 상한 20)
  // 시간대 전용 종을 더한 아침·밤 표에도 같은 규칙을 적용한다(종 수 상한은 기본 표 상한 + 시간대 종 몇 마리)
  ...Object.keys(TIME_ENCOUNTERS).flatMap((k) =>
    (["morning", "night"] as const).map((p) => [`풀숲 section ${k} (${p})`, encounterTable(Number(k), p)!, [8, 15 + 4]] as [string, Table, [number, number]]),
  ),
  ...Object.entries(SEA_ENCOUNTERS).map(([k, t]) => [`바다 section ${k}`, t, [8, 14]] as [string, Table, [number, number]]),
  // 모든 바다·낚시 표에 시간대 종(초라기·랜턴파·총어·대포무노)을 더한 아침·밤 표(종 수 상한은 기본 + 최대 2종)
  ...(["morning", "night"] as const).flatMap((p) => [
    ...Object.keys(SEA_ENCOUNTERS).map((k) => [`바다 section ${k} (${p})`, seaTable(Number(k), p)!, [8, 14 + 2]] as [string, Table, [number, number]]),
    ...Object.keys(FISHING_ENCOUNTERS).map((k) => [`낚시 ${k} (${p})`, fishingTable(k, p)!, [6, 12 + 2]] as [string, Table, [number, number]]),
  ]),
  ...Object.entries(FISHING_ENCOUNTERS).map(([k, t]) => [`낚시 ${k}`, t, [6, 12]] as [string, Table, [number, number]]),
];

describe.skipIf(!has)("야생 출현표(5세대까지, 실제 데이터)", () => {
  const data = has ? loadGameData(gdPath) : null!;
  const moves = has ? loadMoveData(mdPath) : null!;
  // 레벨 진화 요구 레벨: 진화한 모습(to)이 이 레벨 미만으로 나오면 안 된다
  const evoLevel = new Map<number, number>();
  if (has) for (const list of Object.values(moves.evolutions)) for (const e of list) if (e.kind === "level" && e.minLevel) evoLevel.set(e.to, Math.min(evoLevel.get(e.to) ?? 999, e.minLevel));

  // 이 규칙 이전부터 있던 표의 예외(원작 출현 레벨을 그대로 둔 것·친밀도 진화로 만든 규칙 레벨): 피카츄·마릴(친밀도 진화), 슈륙챙이·왕콘치·독파리(원작 연못·바다·낚시 레벨 유지)
  const LEGACY = new Set([25, 183, 61, 119, 73]);
  for (const [name, table, [lo, hi]] of all) {
    it(`${name}: 1~5세대 종만, 전설·환상 없음, 종 ${lo}~${hi}가지, 중복 없음, 진화한 모습은 진화 레벨 이상`, () => {
      const ids = table.map((e) => e.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBeGreaterThanOrEqual(lo);
      expect(ids.length).toBeLessThanOrEqual(hi);
      for (const e of table) {
        const sp = data.speciesById.get(e.id)!;
        expect(sp, `#${e.id}`).toBeTruthy();
        expect(sp.generation, sp.nameKo).toBeLessThanOrEqual(5);
        expect(sp.isLegendary || sp.isMythical, sp.nameKo).toBe(false);
        expect(e.weight).toBeGreaterThan(0);
        expect(e.min).toBeLessThanOrEqual(e.max);
        const need = evoLevel.get(e.id);
        if (need !== undefined && !LEGACY.has(e.id)) expect(e.min, `${sp.nameKo} 은 Lv.${need} 진화형`).toBeGreaterThanOrEqual(need);
      }
    });
  }

  it("풀숲·동굴 표마다 3~5세대 종이 2종 이상 섞여 있다(바다·낚시도 각 1종 이상 3~5세대)", () => {
    const newGen = (t: Table) => t.filter((e) => data.speciesById.get(e.id)!.generation >= 3).length;
    for (const [k, t] of Object.entries(ENCOUNTERS)) expect(newGen(t), `풀숲 ${k}`).toBeGreaterThanOrEqual(2);
    for (const [k, t] of Object.entries(SEA_ENCOUNTERS)) expect(newGen(t), `바다 ${k}`).toBeGreaterThanOrEqual(2);
    for (const [k, t] of Object.entries(FISHING_ENCOUNTERS)) expect(newGen(t), `낚시 ${k}`).toBeGreaterThanOrEqual(1);
  });
});
