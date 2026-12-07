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
  it("다가오는 칸과 말 걸 트레이너", () => {
    expect(approachCells(T({}), 4)).toEqual([{ x: 5, y: 6 }, { x: 5, y: 7 }, { x: 5, y: 8 }]);
    expect(approachCells(T({}), 1)).toEqual([]);
    expect(trainerInFront([T({})], { x: 5, y: 6, facing: "up" })?.id).toBe("a");
    expect(trainerInFront([T({})], { x: 5, y: 6, facing: "down" })).toBeNull();
    expect(dirToward(5, 8, 5, 5)).toBe("up");
  });
});
