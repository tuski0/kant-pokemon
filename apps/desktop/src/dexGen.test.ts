import { describe, expect, it } from "vitest";
import type { DexEntry } from "@kant/shared";
import { countGen, cycleTab, filterGen, genOf, genTabs } from "./dexGen";

const e = (id: number, status: DexEntry["status"] = "unseen", shinyCaught = false): DexEntry => ({ id, status, shinyCaught });

describe("세대 나누기", () => {
  it("경계 번호", () => {
    expect([1, 151, 152, 251, 252, 386, 387, 493, 494, 649].map(genOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    expect(genOf(0)).toBe(0);
    expect(genOf(650)).toBe(0);
  });
  it("탭은 들어 있는 가장 높은 세대까지", () => {
    expect(genTabs([e(1), e(200)])).toEqual([0, 1, 2]);
    expect(genTabs([e(1), e(649)])).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("거르기와 세기", () => {
    const all = [e(1, "caught", true), e(2, "seen"), e(3), e(152, "caught")];
    expect(filterGen(all, 0)).toHaveLength(4);
    expect(filterGen(all, 1).map((x) => x.id)).toEqual([1, 2, 3]);
    expect(countGen(filterGen(all, 1))).toEqual({ seen: 2, caught: 1, shinyCaught: 1, total: 3 });
    expect(countGen(filterGen(all, 2))).toEqual({ seen: 1, caught: 1, shinyCaught: 0, total: 1 });
  });
  it("탭 돌리기", () => {
    expect(cycleTab(0, 3, 1)).toBe(1);
    expect(cycleTab(2, 3, 1)).toBe(0);
    expect(cycleTab(0, 3, -1)).toBe(2);
  });
});
