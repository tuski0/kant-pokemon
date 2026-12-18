import { describe, expect, it } from "vitest";
import { INTERIORS, interiorKindOfDoor, npcInFront, interiorCollisionNow, type DexGenReward } from "@kant/shared";
import { dexLabClaims, dexLabSummary } from "./dexLabText";

const rw = (generation: number, caught: number, over: Partial<DexGenReward> = {}): DexGenReward => ({
  generation, total: 150, caught,
  half: { claimed: false, claimable: false }, full: { claimed: false, claimable: false }, ...over,
});

describe("태초 연구소 도감 상담 문장", () => {
  it("받을 수 있는 보상이 없으면 세대별 잡은 수와 보상 안내만 한다", () => {
    const t = dexLabSummary([rw(1, 12), rw(2, 0)], 12);
    expect(t).toContain("1세대 12/150마리");
    expect(t).toContain("2세대 0/150마리");
    expect(t).not.toContain("받을 수 있는 보상이 있네");
    expect(dexLabClaims([rw(1, 12)])).toEqual([]);
  });
  it("받을 보상은 세대 순·절반 → 완성 순으로 모으고 문장에 적는다", () => {
    const rewards = [rw(1, 150, { half: { claimed: true, claimable: false }, full: { claimed: false, claimable: true } }), rw(2, 80, { half: { claimed: false, claimable: true } })];
    expect(dexLabClaims(rewards)).toEqual([{ generation: 1, stage: "full" }, { generation: 2, stage: "half" }]);
    expect(dexLabSummary(rewards, 230)).toContain("1세대 완성, 2세대 절반");
  });
  it("옛 서버(보상 정보 없음)는 전체 잡은 수만 말한다", () => {
    expect(dexLabSummary(undefined, 7)).toContain("7마리");
  });
});

describe("태초마을 실내 3곳", () => {
  it("문 id 로 열린다", () => {
    expect(interiorKindOfDoor("주민 집", "tc-town-house-1")).toBe("tcHouse1");
    expect(interiorKindOfDoor("주민 집", "tc-town-house-2")).toBe("tcHouse2");
    expect(interiorKindOfDoor("연구소", "tc-town-lab")).toBe("tcLab");
  });
  it("연구원은 컴퓨터 의자 (4,3), 아래 (4,4)에서 위를 보고 말을 건다. 조수는 말만 한다", () => {
    const d = INTERIORS.tcLab;
    const n = npcInFront(d, 4, 4, "up");
    expect(n?.action).toBe("dexLab");
    expect(d.npcs.filter((m) => m.action).length).toBe(1);
    expect(d.npcs.find((m) => m.x === 10 && m.y === 7)?.action).toBeUndefined();
    expect(interiorCollisionNow(d, {})[4]![4]).toBe(".");
  });
  it("주민 집 두 채는 1·2층이 계단으로 오가고, 두 번째 집은 좌우로 뒤집힌 모양이다", () => {
    for (const [a, b] of [["tcHouse1", "tcHouse1Up"], ["tcHouse2", "tcHouse2Up"]] as const) {
      expect(INTERIORS[a].links?.[0]?.to).toBe(b);
      expect(INTERIORS[b].links?.[0]?.to).toBe(a);
    }
    for (const [a, b] of [["tcHouse1", "tcHouse2"], ["tcHouse1Up", "tcHouse2Up"]] as const) {
      const flipped = INTERIORS[a].rows.map((r) => [...r].reverse().join("").replace(/[UD]/g, "\0"));
      expect(INTERIORS[b].rows.map((r) => r.replace(/[UD]/g, "\0"))).toEqual(flipped);
    }
  });
});
