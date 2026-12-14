import { describe, expect, it } from "vitest";
import { isRareCell, outdoorMapId, rareCell, rareErrorText, rareIdOf, rarePickText } from "./rareBall";
import { pickupInFront } from "./rockSmash";

describe("희귀 아이템볼(앱)", () => {
  it("볼이 있으면 줍기 아이템 칸 하나(rare: 접두)로 바뀌고, 없으면 빈 목록", () => {
    expect(rareCell(null)).toEqual([]);
    const [c] = rareCell({ id: "abc-1", x: 7, y: 8 });
    expect(c).toMatchObject({ id: "rare:abc-1", x: 7, y: 8 });
    expect(isRareCell(c!)).toBe(true);
    expect(rareIdOf(c!)).toBe("abc-1");
    expect(isRareCell({ id: "alph-potion" })).toBe(false);
  });
  it("바라보고 A: 바로 앞 칸의 볼만 집힌다", () => {
    const cells = rareCell({ id: "x", x: 5, y: 5 });
    expect(pickupInFront(cells, { x: 5, y: 6, facing: "up" })).not.toBeNull();
    expect(pickupInFront(cells, { x: 5, y: 7, facing: "up" })).toBeNull();
  });
  it("실내 지도는 구간으로 치지 않는다", () => {
    const maps = [
      { id: "out", x: 0, y: 0, w: 10, h: 10 },
      { id: "in", x: 10, y: 0, w: 10, h: 10, indoor: true },
    ];
    expect(outdoorMapId(maps, 3, 3)).toBe("out");
    expect(outdoorMapId(maps, 13, 3)).toBeNull();
    expect(outdoorMapId(maps, 50, 3)).toBeNull();
  });
  it("문장", () => {
    expect(rarePickText({ nameKo: "이상한사탕" })).toBe("이상한사탕을 주웠다!");
    expect(rarePickText({ nameKo: "마스터볼" })).toBe("마스터볼을 주웠다!");
    expect(rareErrorText("too_far")).toContain("가까이");
    expect(rareErrorText("???")).toContain("서버");
  });
});
