import { describe, expect, it } from "vitest";
import { RAIN_CYCLE_MS, RAIN_LENGTH_MS, rainAmount } from "@kant/shared";
import { weatherAmount } from "./weather";

describe("날씨 주기", () => {
  it("비: 주기 앞 6분만 오고 서서히 세졌다 약해진다", () => {
    expect(rainAmount(0)).toBe(0);
    expect(rainAmount(7500)).toBeCloseTo(0.5);
    expect(rainAmount(60_000)).toBe(1);
    expect(rainAmount(RAIN_LENGTH_MS - 7500)).toBeCloseTo(0.5);
    expect(rainAmount(RAIN_LENGTH_MS)).toBe(0);
    expect(rainAmount(RAIN_LENGTH_MS + 1000)).toBe(0);
    expect(rainAmount(RAIN_CYCLE_MS - 1)).toBe(0);
    expect(rainAmount(RAIN_CYCLE_MS + 60_000)).toBe(1); // 다음 주기
  });
  it("서버 시각이 같으면 누구나 같은 날씨", () => {
    const ms = 1_800_000_123_000;
    expect(weatherAmount("rain-cycle", ms)).toBe(weatherAmount("rain-cycle", ms));
    expect(weatherAmount("snow", ms)).toBe(1);
    expect(weatherAmount("fog", ms)).toBe(1);
  });
});
