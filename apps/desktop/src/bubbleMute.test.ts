import { describe, expect, it } from "vitest";
import { muteRow, remainingMinutes } from "./bubbleMute";

describe("말풍선 끄기 문구", () => {
  it("꺼져 있지 않으면 '1시간 끄기'", () => {
    expect(muteRow(0, 1000)).toEqual({ label: "말풍선 1시간 끄기" });
    expect(muteRow(500, 1000)).toEqual({ label: "말풍선 1시간 끄기" }); // 끝난 시각이 지났다
  });
  it("꺼져 있으면 '다시 켜기'와 남은 분(올림)", () => {
    const now = 1_000_000;
    expect(muteRow(now + 60 * 60000, now)).toEqual({ label: "말풍선 다시 켜기", note: "남은 60분" });
    expect(muteRow(now + 61000, now).note).toBe("남은 2분");
    expect(remainingMinutes(now + 1, now)).toBe(1);
  });
});
