import { describe, expect, it } from "vitest";
import { objectOpacity } from "./fieldOcclusion";

describe("게이트 통과 중 가림 처리", () => {
  const gate = { x: 93, y: 40, passage: { x: 3, y: 0, w: 1, h: 8 } };
  it("통로 전체와 걸어 들어가는 중에는 게이트를 투명하게 한다", () => {
    for (let y = 40; y <= 47; y++) expect(objectOpacity(gate, 96, y)).toBe(0.35);
    expect(objectOpacity(gate, 96, 47.4)).toBe(0.35);
    expect(objectOpacity(gate, 96, 39.6)).toBe(0.35);
  });
  it("통로 밖이나 일반 물체는 불투명하게 그린다", () => {
    expect(objectOpacity(gate, 96, 48)).toBe(1);
    expect(objectOpacity(gate, 96, 39)).toBe(1);
    expect(objectOpacity(gate, 95, 44)).toBe(1);
    expect(objectOpacity({ x: 93, y: 40 }, 96, 44)).toBe(1);
  });
});
