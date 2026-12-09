import { describe, expect, it } from "vitest";
import { formatGameClock, tintFor } from "./timePeriod";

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

describe("게임 시계", () => {
  it("게임 1분 = 실제 1초, 하루 24분", () => {
    expect(formatGameClock(0)).toBe("00:00");
    expect(formatGameClock(1000)).toBe("00:01");
    expect(formatGameClock(60_000)).toBe("01:00");
    expect(formatGameClock(23 * 60_000 + 59_000)).toBe("23:59");
    expect(formatGameClock(24 * 60_000)).toBe("00:00");
    expect(formatGameClock(5 * 24 * 60_000 + 12 * 60_000 + 34_000)).toBe("12:34");
  });
});
