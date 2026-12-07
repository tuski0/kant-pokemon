import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FISH_BITE_WINDOW_MS, FISH_CAST_MS, FISH_WAIT_MIN_MS, startFishing } from "./fishing";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const make = () => {
  const phases: string[] = [];
  const ends: string[] = [];
  const run = startFishing({ onPhase: (p) => phases.push(p), onEnd: (r) => ends.push(r), random: () => 0, setT: (f, ms) => setTimeout(f, ms), clearT: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) });
  return { run, phases, ends };
};

describe("낚시 흐름", () => {
  it("던짐은 키 없이 저절로 기다림 → 입질로 넘어간다", () => {
    const { phases } = make();
    expect(phases).toEqual(["cast"]);
    vi.advanceTimersByTime(FISH_CAST_MS);
    expect(phases).toEqual(["cast", "wait"]);
    vi.advanceTimersByTime(FISH_WAIT_MIN_MS);
    expect(phases).toEqual(["cast", "wait", "bite"]);
  });
  it("던지는 중 끌어올리기 키는 무시", () => {
    const { run, ends } = make();
    run.reel();
    expect(ends).toEqual([]);
    expect(run.phase()).toBe("cast");
  });
  it("입질 전에 누르면 너무 빨라 실패", () => {
    const { run, ends } = make();
    vi.advanceTimersByTime(FISH_CAST_MS + 10);
    run.reel();
    expect(ends).toEqual(["early"]);
    vi.advanceTimersByTime(10000);
    expect(ends).toEqual(["early"]);
  });
  it("입질 중 누르면 성공, 한 번만", () => {
    const { run, ends } = make();
    vi.advanceTimersByTime(FISH_CAST_MS + FISH_WAIT_MIN_MS);
    run.reel();
    run.reel();
    expect(ends).toEqual(["hit"]);
  });
  it("입질 뒤 2초 넘게 지나도 아직 누를 수 있고, 창이 끝나면 놓침", () => {
    const { run, ends } = make();
    vi.advanceTimersByTime(FISH_CAST_MS + FISH_WAIT_MIN_MS);
    vi.advanceTimersByTime(2000);
    expect(ends).toEqual([]);
    vi.advanceTimersByTime(FISH_BITE_WINDOW_MS - 2000);
    expect(ends).toEqual(["missed"]);
    run.reel();
    expect(ends).toEqual(["missed"]);
  });
  it("취소하면 아무 일도 없다", () => {
    const { run, ends } = make();
    run.cancel();
    vi.advanceTimersByTime(20000);
    expect(ends).toEqual([]);
  });
});
