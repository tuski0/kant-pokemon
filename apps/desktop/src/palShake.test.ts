import { describe, expect, it } from "vitest";
import { createShaker, MAX_SHAKES, SHAKE_WINDOW_MS, shakeDelays } from "./palShake";

describe("친구 창 흔들기 횟수", () => {
  it("받은 횟수만큼, 최대 5번까지", () => {
    expect(shakeDelays(0)).toEqual([]);
    expect(shakeDelays(1)).toEqual([0]);
    expect(shakeDelays(3)).toHaveLength(3);
    expect(shakeDelays(5)).toHaveLength(MAX_SHAKES);
    expect(shakeDelays(20)).toHaveLength(MAX_SHAKES);
  });

  it("이상한 값은 흔들지 않는다", () => {
    expect(shakeDelays(-4)).toEqual([]);
    expect(shakeDelays(NaN)).toEqual([]);
    expect(shakeDelays(Infinity)).toHaveLength(0);
    expect(shakeDelays(2.9)).toHaveLength(2);
  });

  it("묶음 시간 안에 고르게 퍼지고 흔들림 사이는 100ms 이상(초당 20번 이내)", () => {
    for (let n = 1; n <= 20; n++) {
      const d = shakeDelays(n);
      expect(d[0]).toBe(0);
      expect(d.at(-1)!).toBeLessThan(SHAKE_WINDOW_MS);
      for (let i = 1; i < d.length; i++) expect(d[i]! - d[i - 1]!).toBeGreaterThanOrEqual(100);
    }
    expect(shakeDelays(5)).toEqual([0, 100, 200, 300, 400]);
    expect(shakeDelays(2)).toEqual([0, 250]);
  });

  it("새 묶음이 오면 남은 재생을 취소하고 새로 시작한다", () => {
    const calls: string[] = [];
    const pending = new Map<number, { fn: () => void; ms: number }>();
    let id = 0;
    const shake = createShaker(
      () => calls.push("play"),
      (fn, ms) => {
        pending.set(++id, { fn, ms });
        return id;
      },
      (h) => void pending.delete(h as number),
    );
    shake(3); // 바로 1번 + 예약 2번
    expect(calls).toEqual(["play"]);
    expect(pending.size).toBe(2);
    shake(1); // 이전 예약은 버려지고 바로 1번
    expect(pending.size).toBe(0);
    expect(calls).toHaveLength(2);
  });
});
