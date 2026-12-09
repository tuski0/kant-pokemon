import { describe, expect, it } from "vitest";
import { tintFor } from "./timePeriod";

describe("필드 색 덧씌움", () => {
  it("아침은 주황 18%, 밤은 푸른 어둠 45%, 낮은 없음", () => {
    expect(tintFor("morning", false).opacity).toBeCloseTo(0.18);
    expect(tintFor("night", false).opacity).toBeCloseTo(0.45);
    expect(tintFor("day", false).opacity).toBe(0);
  });
  it("동굴·지하층(indoor)은 시간대와 상관없이 그대로", () => {
    expect(tintFor("night", true).opacity).toBe(0);
    expect(tintFor("morning", true).opacity).toBe(0);
  });
});
