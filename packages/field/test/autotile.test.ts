import { describe, expect, it } from "vitest";
import { autotileQuarters, neighborsFrom, quarterCell } from "../src/autotile.js";

const all = (v: boolean) => neighborsFrom(() => v);

describe("autotileQuarters", () => {
  it("사방이 같은 땅이면 가운데 조각", () => {
    expect(autotileQuarters(all(true))).toEqual([27, 28, 33, 34]);
  });
  it("외톨이면 네 모서리가 모두 바깥쪽", () => {
    expect(autotileQuarters(all(false))).toEqual([13, 18, 43, 48]);
  });
  it("대각선 하나만 다르면 그 모서리만 안쪽 모서리 조각", () => {
    const n = { ...all(true), upLeft: false };
    expect(autotileQuarters(n)).toEqual([5, 28, 33, 34]);
    expect(autotileQuarters({ ...all(true), downRight: false })).toEqual([27, 28, 33, 12]);
  });
  it("가로로만 이어진 띠", () => {
    const n = neighborsFrom((dx, dy) => dy === 0);
    expect(autotileQuarters(n)).toEqual([15, 16, 45, 46]);
  });
  it("세로로만 이어진 띠", () => {
    const n = neighborsFrom((dx) => dx === 0);
    expect(autotileQuarters(n)).toEqual([25, 30, 31, 36]);
  });
  it("왼쪽 위 모서리 칸(오른쪽·아래만 같음)", () => {
    const n = neighborsFrom((dx, dy) => dx >= 0 && dy >= 0);
    expect(autotileQuarters(n)).toEqual([13, 16, 31, 34]);
  });
  it("조각 번호 -> 위치", () => {
    expect(quarterCell(1)).toEqual({ col: 0, row: 0 });
    expect(quarterCell(27)).toEqual({ col: 2, row: 4 });
    expect(quarterCell(48)).toEqual({ col: 5, row: 7 });
  });
});
