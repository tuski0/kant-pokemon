import { describe, expect, it } from "vitest";
import { GAME_DAY_MS, gameHourAt, timePeriodAt } from "./index.js";

// 하루 = 실제 24분, 게임 1시간 = 실제 1분
const at = (h: number, m = 0) => (h * 60 + m) * 1000 + 5 * GAME_DAY_MS;

describe("시간대(하루 24분)", () => {
  it("하루는 24분, 게임 1시간은 실제 1분", () => {
    expect(GAME_DAY_MS).toBe(24 * 60_000);
    expect(gameHourAt(at(7))).toBe(7);
    expect(gameHourAt(at(23, 59))).toBe(23);
  });
  it("경계: 4시 아침 시작, 10시 낮, 20시 밤, 3시 59분 밤", () => {
    expect(timePeriodAt(at(3, 59))).toBe("night");
    expect(timePeriodAt(at(4))).toBe("morning");
    expect(timePeriodAt(at(9, 59))).toBe("morning");
    expect(timePeriodAt(at(10))).toBe("day");
    expect(timePeriodAt(at(19, 59))).toBe("day");
    expect(timePeriodAt(at(20))).toBe("night");
    expect(timePeriodAt(at(0))).toBe("night");
  });
  it("실제 길이: 아침 6분·낮 10분·밤 8분", () => {
    let n = { morning: 0, day: 0, night: 0 };
    for (let s = 0; s < 24 * 60; s++) n[timePeriodAt(s * 1000)]++;
    expect(n).toEqual({ morning: 360, day: 600, night: 480 });
  });
});
