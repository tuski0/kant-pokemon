import { describe, expect, it } from "vitest";
import { timePeriodAt } from "./index.js";

// KST = UTC+9. 2026-12-09 00:00 KST = 2026-12-08T15:00Z
const kst = (h: number, m = 0) => Date.UTC(2026, 11, 8, 15, 0) + (h * 60 + m) * 60_000;

describe("시간대(KST)", () => {
  it("경계: 04:00 아침 시작, 10:00 낮, 20:00 밤, 03:59 밤", () => {
    expect(timePeriodAt(kst(3, 59))).toBe("night");
    expect(timePeriodAt(kst(4))).toBe("morning");
    expect(timePeriodAt(kst(9, 59))).toBe("morning");
    expect(timePeriodAt(kst(10))).toBe("day");
    expect(timePeriodAt(kst(19, 59))).toBe("day");
    expect(timePeriodAt(kst(20))).toBe("night");
    expect(timePeriodAt(kst(0))).toBe("night");
  });
  it("UTC 가 아니라 한국 시간 기준(UTC 01:00 = KST 10:00 낮)", () => {
    expect(timePeriodAt(Date.UTC(2026, 11, 9, 1, 0))).toBe("day");
    expect(timePeriodAt(Date.UTC(2026, 11, 9, 19, 0))).toBe("morning"); // KST 04:00
  });
});
