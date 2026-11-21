import { describe, expect, it } from "vitest";
import { INTERIORS, type InteriorDef } from "@kant/shared";
import { approachPath, faceToward, isChallengeable, orderHint, sightedBy } from "./gymSight";

const gym = INTERIORS.gym;
// 1번 tc-gym-1 (9,12) 왼쪽, 2번 tc-gym-2 (2,7) 오른쪽, 관장 (5,1) 아래
const ONE = ["tc-gym-1"];

describe("체육관 트레이너 시야", () => {
  it("보는 방향 직선 4칸 안이면 걸린다(2번은 오른쪽: x 3~6, 이긴 목록에 1번이 있을 때)", () => {
    expect(sightedBy(gym, ONE, 3, 7)?.npc.trainerId).toBe("tc-gym-2");
    expect(sightedBy(gym, ONE, 6, 7)?.distance).toBe(4);
    expect(sightedBy(gym, ONE, 7, 7)).toBeNull(); // 5칸
  });
  it("방향이 다르면 안 걸린다(2번의 왼쪽·위·아래, 1번의 오른쪽)", () => {
    expect(sightedBy(gym, ONE, 1, 7)).toBeNull();
    expect(sightedBy(gym, ONE, 2, 8)).toBeNull();
    expect(sightedBy(gym, ONE, 2, 6)).toBeNull();
    expect(sightedBy(gym, [], 10, 12)).toBeNull();
    expect(sightedBy(gym, [], 8, 12)?.npc.trainerId).toBe("tc-gym-1"); // 1번은 왼쪽: x 5~8
    expect(sightedBy(gym, [], 5, 12)?.distance).toBe(4);
  });
  it("이긴 트레이너는 제외, 관장은 시야가 없다", () => {
    expect(sightedBy(gym, ONE, 8, 12)).toBeNull();
    expect(sightedBy(gym, ["tc-gym-1", "tc-gym-2"], 4, 7)).toBeNull();
    expect(sightedBy(gym, [], 5, 2)).toBeNull();
    expect(sightedBy(gym, [], 5, 3)).toBeNull();
  });
  it("도전 순서가 안 된 트레이너는 시야에 들어와도 반응하지 않는다", () => {
    expect(sightedBy(gym, [], 3, 7)).toBeNull(); // 2번은 1번을 이기기 전엔 잠김
    expect(sightedBy(gym, ["tc-gym-2"], 3, 7)).toBeNull();
  });
  it("사이에 막힌 칸이 있으면 안 걸린다", () => {
    const def: InteriorDef = { ...gym, rows: gym.rows.map((r, y) => (y === 7 ? r.slice(0, 5) + "P" + r.slice(6) : r)) }; // (5,7) 자갈(막힘)
    expect(sightedBy(def, ONE, 4, 7)?.npc.trainerId).toBe("tc-gym-2");
    expect(sightedBy(def, ONE, 6, 7)).toBeNull();
    const blocked: InteriorDef = { ...gym, npcs: [...gym.npcs, { x: 4, y: 7, sheet: "guide", facing: "down", opens: null, nameKo: "x" }] }; // NPC 가 길을 막음
    expect(sightedBy(blocked, ONE, 5, 7)).toBeNull();
  });
  it("걸어오는 길과 마주 보는 방향", () => {
    const s = sightedBy(gym, ONE, 6, 7)!;
    expect(approachPath(s)).toEqual([{ x: 3, y: 7 }, { x: 4, y: 7 }, { x: 5, y: 7 }]);
    expect(faceToward(s)).toBe("left");
    expect(approachPath(sightedBy(gym, ONE, 3, 7)!)).toEqual([]);
  });
});

describe("체육관 도전 순서", () => {
  const npc = (id: string) => gym.npcs.find((n) => n.trainerId === id)!;
  it("도전 가능 계산: 1번 → 2번 → 관장", () => {
    const can = (d: string[]) => ["tc-gym-1", "tc-gym-2", "tc-gym-leader"].filter((id) => isChallengeable(npc(id), d));
    expect(can([])).toEqual(["tc-gym-1"]);
    expect(can(["tc-gym-1"])).toEqual(["tc-gym-2"]);
    expect(can(["tc-gym-1", "tc-gym-2"])).toEqual(["tc-gym-leader"]);
    expect(can(["tc-gym-1", "tc-gym-2", "tc-gym-leader"])).toEqual([]);
  });
  it("안내 문구(조사 포함)", () => {
    expect(orderHint(gym, npc("tc-gym-1"), [])).toBeNull();
    expect(orderHint(gym, npc("tc-gym-2"), [])).toBe("먼저 입구 쪽 스카우트부터 쓰러뜨리고 와라!");
    expect(orderHint(gym, npc("tc-gym-2"), ["tc-gym-1"])).toBeNull();
    expect(orderHint(gym, npc("tc-gym-leader"), [])).toBe("먼저 스카우트와 등산가를 차례로 쓰러뜨리고 와라!");
    expect(orderHint(gym, npc("tc-gym-leader"), ["tc-gym-1"])).toBe("먼저 등산가를 쓰러뜨리고 와라!");
    expect(orderHint(gym, npc("tc-gym-leader"), ["tc-gym-1", "tc-gym-2"])).toBeNull();
  });
});
