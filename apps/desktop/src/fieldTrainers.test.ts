import { readFileSync } from "node:fs";
import { buildCollision, mapToScene, parseMap, stepOnGrid } from "@kant/field";
import { describe, expect, it } from "vitest";
import { approachCells, dirToward, isTalker, sightedFieldTrainer, trainerInFront, type FieldTrainer } from "./fieldTrainers";

const T = (over: Partial<FieldTrainer>): FieldTrainer => ({ id: "a", x: 5, y: 5, dir: "down", sheet: "trainer", nameKo: "t", line: "l", afterLine: "al", ...over });
// 11x11 평지(테두리 벽)
const COL = Array.from({ length: 11 }, (_, y) => Array.from({ length: 11 }, (_, x) => (x === 0 || y === 0 || x === 10 || y === 10 ? "#" : ".")).join(""));

describe("필드 트레이너 시야", () => {
  const none = new Set<string>();
  it("보는 방향 직선 4칸 안에서 걸리고 5칸이면 안 걸린다", () => {
    expect(sightedFieldTrainer([T({})], none, COL, 5, 9)?.distance).toBe(4);
    expect(sightedFieldTrainer([T({})], none, COL, 5, 7)?.distance).toBe(2);
    expect(sightedFieldTrainer([T({ y: 1 })], none, COL, 5, 6)).toBeNull();
  });
  it("옆이나 뒤는 안 걸린다", () => {
    expect(sightedFieldTrainer([T({})], none, COL, 6, 6)).toBeNull();
    expect(sightedFieldTrainer([T({})], none, COL, 5, 3)).toBeNull();
  });
  it("이긴 트레이너와 말만 하는 사람은 시야를 쓰지 않는다", () => {
    expect(sightedFieldTrainer([T({})], new Set(["a"]), COL, 5, 7)).toBeNull();
    expect(sightedFieldTrainer([T({ id: "npc-x" })], none, COL, 5, 7)).toBeNull();
    expect(isTalker(T({ id: "npc-x" }))).toBe(true);
  });
  it("사이에 벽·다른 트레이너가 있으면 안 걸리고, 여럿이면 가까운 쪽", () => {
    const wall = COL.map((r, y) => (y === 6 ? r.slice(0, 5) + "#" + r.slice(6) : r));
    expect(sightedFieldTrainer([T({})], none, wall, 5, 8)).toBeNull();
    const a = T({ id: "a", y: 3 });
    const b = T({ id: "b", y: 5 });
    expect(sightedFieldTrainer([a, b], none, COL, 5, 8)?.trainer.id).toBe("b");
    expect(sightedFieldTrainer([a, b], none, COL, 5, 4)?.trainer.id).toBe("a");
    expect(sightedFieldTrainer([a, T({ id: "c", y: 5, dir: "up" })], none, COL, 5, 8)).toBeNull(); // 가운데 c 가 시야를 막고, c 는 위를 본다
  });
  it("talk-only 는 시야를 끄고 말 걸기로는 도전할 수 있으며 다른 트레이너의 자동 도전은 유지된다", () => {
    const optional = T({ talkOnly: true });
    expect(sightedFieldTrainer([optional], none, COL, 5, 6)).toBeNull();
    expect(isTalker(optional)).toBe(false);
    expect(trainerInFront([optional], { x: 5, y: 6, facing: "up" })).toBe(optional);
    expect(sightedFieldTrainer([T({})], none, COL, 5, 6)?.distance).toBe(1);
  });
  it("다가오는 칸과 말 걸 트레이너", () => {
    expect(approachCells(T({}), 4)).toEqual([{ x: 5, y: 6 }, { x: 5, y: 7 }, { x: 5, y: 8 }]);
    expect(approachCells(T({}), 1)).toEqual([]);
    expect(trainerInFront([T({})], { x: 5, y: 6, facing: "up" })?.id).toBe("a");
    expect(trainerInFront([T({})], { x: 5, y: 6, facing: "down" })).toBeNull();
    expect(dirToward(5, 8, 5, 5)).toBe("up");
  });
});

it("1.14.0 앱이 talkOnly 를 모른 채 새 맵을 받아도 35번도로 주 산책로는 시야에 걸리지 않는다", () => {
  const map = parseMap(readFileSync(new URL("../../../packages/field/maps/jh-r35.map", import.meta.url), "utf8"));
  const col = buildCollision(mapToScene(map));
  const legacy = map.trainers.map(({ talkOnly, ...t }) => t);
  const blocked = new Set([...map.trainers, ...map.berries, ...map.pickups, ...map.warps].map(({ x, y }) => `${x},${y}`));
  const seen = new Map([["17,28", { x: 17, y: 28 }]]);
  for (const [id, p] of seen) {
    expect(sightedFieldTrainer(legacy, new Set(), col, p.x, p.y), id).toBeNull();
    for (const dir of ["left", "right", "up", "down"] as const) {
      const n = stepOnGrid(col, p.x, p.y, dir);
      if (n && col[n.y]![n.x] === ".") {
        const next = `${n.x},${n.y}`;
        if (!blocked.has(next) && !seen.has(next)) seen.set(next, n);
      }
    }
  }
  expect(seen.size).toBeGreaterThan(200);
  for (const stop of ["8,19", "17,4", "22,6"]) expect(seen.has(stop), stop).toBe(true);
});
