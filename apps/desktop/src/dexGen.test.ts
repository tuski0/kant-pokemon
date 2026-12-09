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

import { claimableStages, rewardNotice, hasClaimable, rewardOfTab, visibleRows } from "./dexGen";
import type { DexGenReward } from "@kant/shared";

const rw = (g: number, o: Partial<DexGenReward> = {}): DexGenReward => ({ generation: g, total: 10, caught: 5, half: { claimed: false, claimable: true }, full: { claimed: false, claimable: false }, ...o });

describe("세대 완성 보상 순수 함수", () => {
  it("rewardOfTab: 전체 탭이나 서버가 안 보낸 경우는 null, 세대 탭은 그 세대", () => {
    expect(rewardOfTab([rw(1), rw(2)], 0)).toBeNull();
    expect(rewardOfTab(undefined, 1)).toBeNull();
    expect(rewardOfTab([rw(1), rw(2)], 2)?.generation).toBe(2);
    expect(rewardOfTab([rw(1)], 3)).toBeNull();
  });
  it("claimableStages: 받을 수 있는 단계만 절반 → 완성 순", () => {
    expect(claimableStages(null)).toEqual([]);
    expect(claimableStages(rw(1))).toEqual(["half"]);
    expect(claimableStages(rw(1, { full: { claimed: false, claimable: true } }))).toEqual(["half", "full"]);
    expect(claimableStages(rw(1, { half: { claimed: true, claimable: false } }))).toEqual([]);
  });
  it("hasClaimable: 어느 세대든 받을 보상이 있으면 true", () => {
    expect(hasClaimable(undefined)).toBe(false);
    expect(hasClaimable([rw(1, { half: { claimed: true, claimable: false } }), rw(2, { half: { claimed: false, claimable: false } })])).toBe(false);
    expect(hasClaimable([rw(1, { half: { claimed: true, claimable: false } }), rw(2)])).toBe(true);
  });
  it("visibleRows: 보이는 줄 수, 못 재면 10", () => {
    expect(visibleRows(0, 0, 3)).toBe(10);
    expect(visibleRows(280, 25, 3)).toBe(10);
    expect(visibleRows(100, 25, 3)).toBe(3);
    expect(visibleRows(10, 25, 3)).toBe(1);
  });
  it("rewardNotice: 입력과 물건을 한 문장으로", () => {
    expect(rewardNotice({ generation: 2, stage: "half", alreadyClaimed: false, input: 2000, items: [], balance: 0 })).toBe("2세대 절반 보상: 입력 2,000회을(를) 받았다!");
    expect(rewardNotice({ generation: 1, stage: "full", alreadyClaimed: false, input: 10000, items: [{ item: "ultra-ball", nameKo: "하이퍼볼", qty: 10 }], balance: 0 })).toContain("하이퍼볼 10개");
  });
});
