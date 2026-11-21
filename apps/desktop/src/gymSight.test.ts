import { describe, expect, it } from "vitest";
import { INTERIORS, type InteriorDef } from "@kant/shared";
import { approachPath, faceToward, sightedBy } from "./gymSight";

const gym = INTERIORS.gym;
// 트레이너 A (2,7) 오른쪽, B (9,12) 왼쪽, 관장 (5,1) 아래

describe("체육관 트레이너 시야", () => {
  it("보는 방향 직선 4칸 안이면 걸린다(A 는 오른쪽: x 3~6)", () => {
    expect(sightedBy(gym, [], 3, 7)?.npc.trainerId).toBe("tc-gym-1");
    expect(sightedBy(gym, [], 6, 7)?.distance).toBe(4);
    expect(sightedBy(gym, [], 7, 7)).toBeNull(); // 5칸
  });
  it("방향이 다르면 안 걸린다(A 의 왼쪽·위·아래, B 의 오른쪽)", () => {
    expect(sightedBy(gym, [], 1, 7)).toBeNull();
    expect(sightedBy(gym, [], 2, 8)).toBeNull();
    expect(sightedBy(gym, [], 2, 6)).toBeNull();
    expect(sightedBy(gym, [], 10, 12)).toBeNull();
    expect(sightedBy(gym, [], 8, 12)?.npc.trainerId).toBe("tc-gym-2"); // B 는 왼쪽: x 5~8
    expect(sightedBy(gym, [], 5, 12)?.distance).toBe(4);
  });
  it("이긴 트레이너는 제외, 관장은 시야가 없다", () => {
    expect(sightedBy(gym, ["tc-gym-1"], 4, 7)).toBeNull();
    expect(sightedBy(gym, ["tc-gym-1"], 8, 12)?.npc.trainerId).toBe("tc-gym-2");
    expect(sightedBy(gym, [], 5, 2)).toBeNull();
    expect(sightedBy(gym, [], 5, 3)).toBeNull();
  });
  it("사이에 막힌 칸이 있으면 안 걸린다", () => {
    const def: InteriorDef = { ...gym, rows: gym.rows.map((r, y) => (y === 7 ? r.slice(0, 5) + "P" + r.slice(6) : r)) }; // (5,7) 자갈(막힘)
    expect(sightedBy(def, [], 4, 7)?.npc.trainerId).toBe("tc-gym-1");
    expect(sightedBy(def, [], 6, 7)).toBeNull();
    const blocked: InteriorDef = { ...gym, npcs: [...gym.npcs, { x: 4, y: 7, sheet: "guide", facing: "down", opens: null, nameKo: "x" }] }; // NPC 가 길을 막음
    expect(sightedBy(blocked, [], 5, 7)).toBeNull();
  });
  it("걸어오는 길과 마주 보는 방향", () => {
    const s = sightedBy(gym, [], 6, 7)!;
    expect(approachPath(s)).toEqual([{ x: 3, y: 7 }, { x: 4, y: 7 }, { x: 5, y: 7 }]);
    expect(faceToward(s)).toBe("left");
    expect(approachPath(sightedBy(gym, [], 3, 7)!)).toEqual([]);
  });
});
