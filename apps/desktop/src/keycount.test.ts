import { describe, expect, it } from "vitest";
import { createBatcher } from "./keycount";

describe("createBatcher", () => {
  it("묶어서 한 번에 보낸다", () => {
    const sent: number[] = [];
    const timers: Array<() => void> = [];
    const b = createBatcher((n) => sent.push(n), (fn) => void timers.push(fn));
    b.add();
    b.add();
    b.add();
    expect(timers.length).toBe(1);
    expect(sent).toEqual([]);
    timers[0]!();
    expect(sent).toEqual([3]);
  });

  it("보낸 뒤 다음 입력은 새로 예약한다", () => {
    const sent: number[] = [];
    const timers: Array<() => void> = [];
    const b = createBatcher((n) => sent.push(n), (fn) => void timers.push(fn));
    b.add();
    timers.shift()!();
    b.add();
    b.add();
    expect(timers.length).toBe(1);
    timers.shift()!();
    expect(sent).toEqual([1, 2]);
  });

  it("상한보다 많으면 잘라서 보낸다", () => {
    const sent: number[] = [];
    const timers: Array<() => void> = [];
    const b = createBatcher((n) => sent.push(n), (fn) => void timers.push(fn), 50, 50);
    for (let i = 0; i < 120; i++) b.add();
    timers[0]!();
    expect(sent).toEqual([50, 50, 20]);
  });
});
