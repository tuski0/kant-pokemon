import { describe, expect, it } from "vitest";
import { BALL_MULTIPLIER, catchValue, statusMultiplier, throwBall } from "../src/index.js";

const fixed = (v: number) => ({ int: (n: number) => Math.min(v, n - 1) });

describe("포획 값", () => {
  it("체력이 낮을수록, 볼이 좋을수록, 상태이상이면 잘 잡힌다", () => {
    const full = catchValue(100, 100, 45, 1, null);
    expect(full).toBe(15);
    expect(catchValue(100, 1, 45, 1, null)).toBeGreaterThan(full);
    expect(catchValue(100, 100, 45, BALL_MULTIPLIER["great-ball"]!, null)).toBeGreaterThan(full);
    expect(catchValue(100, 100, 45, 1, "slp")).toBe(30);
    expect(statusMultiplier("par")).toBe(1.5);
  });
});

describe("볼 던지기", () => {
  it("255 이상이면 반드시 잡힌다", () => {
    expect(throwBall(255, fixed(65535))).toEqual({ shakes: 3, caught: true });
    expect(throwBall(catchValue(100, 100, 3, BALL_MULTIPLIER["master-ball"]!, null), fixed(65535)).caught).toBe(true);
  });
  it("난수가 낮으면 모두 통과해 잡히고, 높으면 첫 흔들림에서 실패", () => {
    expect(throwBall(30, fixed(0))).toEqual({ shakes: 3, caught: true });
    expect(throwBall(30, fixed(65535))).toEqual({ shakes: 0, caught: false });
  });
  it("값이 클수록 한 번 흔들릴 때 통과 확률이 크다", () => {
    const pass = (a: number) => {
      let n = 0;
      for (let r = 0; r < 65536; r += 64) if (throwBall(a, fixed(r)).shakes >= 1) n++;
      return n;
    };
    expect(pass(100)).toBeGreaterThan(pass(10));
  });
});
