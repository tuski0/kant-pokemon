import { describe, expect, it } from "vitest";
import { eventAt, kstYear } from "./index.js";

// 한국 시간(UTC+9) 기준 시각 → ms
const kst = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h - 9, mi, s);

describe("이벤트 기간(KST)", () => {
  it("크리스마스: 12/24 00:00 ~ 12/25 23:59:59", () => {
    expect(eventAt(kst(2026, 12, 23, 23, 59, 59))).toBeNull();
    expect(eventAt(kst(2026, 12, 24, 0, 0, 0))).toBe("christmas");
    expect(eventAt(kst(2026, 12, 25, 23, 59, 59))).toBe("christmas");
    expect(eventAt(kst(2026, 12, 26, 0, 0, 0))).toBeNull();
  });
  it("새해: 1/1 하루만", () => {
    expect(eventAt(kst(2026, 12, 31, 23, 59, 59))).toBeNull();
    expect(eventAt(kst(2027, 1, 1, 0, 0, 0))).toBe("newyear");
    expect(eventAt(kst(2027, 1, 1, 23, 59, 59))).toBe("newyear");
    expect(eventAt(kst(2027, 1, 2, 0, 0, 0))).toBeNull();
  });
  it("UTC 자정이 아니라 한국 시간 자정이 기준이다", () => {
    // UTC 12/23 15:00 = KST 12/24 00:00
    expect(eventAt(Date.UTC(2026, 11, 23, 15, 0, 0))).toBe("christmas");
    expect(eventAt(Date.UTC(2026, 11, 23, 14, 59, 59))).toBeNull();
    // UTC 12/31 15:00 = KST 1/1 00:00 (해도 KST 로 바뀐다)
    expect(kstYear(Date.UTC(2026, 11, 31, 14, 59, 59))).toBe(2026);
    expect(kstYear(Date.UTC(2026, 11, 31, 15, 0, 0))).toBe(2027);
  });
  it("평소 날은 없다", () => {
    expect(eventAt(kst(2026, 7, 15, 12))).toBeNull();
    expect(eventAt(kst(2026, 12, 1, 12))).toBeNull();
  });
});
