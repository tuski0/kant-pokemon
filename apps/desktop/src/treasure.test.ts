import { describe, expect, it } from "vitest";
import { TREASURE_CLUES, TREASURE_SPOTS } from "@kant/shared";
import { sparkleCell, treasureCells, treasureError, treasureInFront, treasureMapEntries, treasureText } from "./treasure";

const maps = TREASURE_SPOTS.map((s, i) => ({ id: s.map, x: 1000 * (i + 1), y: 500 })).filter((m, i, a) => a.findIndex((n) => n.id === m.id) === i);

describe("보물찾기 앱 도우미", () => {
  it("바라보는 앞 칸이 조사 칸일 때만 번호를 돌려준다(방향·칸 일치)", () => {
    const c = treasureCells(maps)[1]!;
    expect(treasureInFront(maps, { x: c.x, y: c.y + 1, facing: "up" })).toBe(1);
    expect(treasureInFront(maps, { x: c.x - 1, y: c.y, facing: "right" })).toBe(1);
    expect(treasureInFront(maps, { x: c.x, y: c.y + 1, facing: "down" })).toBeNull();
    expect(treasureInFront(maps, { x: c.x, y: c.y, facing: "down" })).toBe(1); // 칸 위에 올라서서 눌러도 된다
    expect(treasureInFront(maps, { x: 0, y: 0, facing: "up" })).toBeNull();
    expect(treasureInFront(undefined, { x: 0, y: 0, facing: "up" })).toBeNull();
  });
  it("nothing 은 반응 없음, found·again 은 단서 문장, 보상이면 입력·알 안내를 덧붙인다", () => {
    expect(treasureText({ status: "nothing", spot: 3 })).toBeNull();
    expect(treasureText({ status: "found", spot: 0 })).toBe(TREASURE_CLUES[0]);
    expect(treasureText({ status: "again", spot: 2 })).toBe(TREASURE_CLUES[2]);
    expect(treasureText({ status: "again", spot: 6 })).toContain("이미 찾았다");
    expect(treasureText({ status: "found", spot: 6, reward: { mew: { speciesId: 151, level: 5, shiny: false }, shinyEgg: true } })).toContain("뮤 Lv.5");
  });
  it("오류 문구와 가방 지도 줄(찾은 단서만, 보물 칸 제외)", () => {
    expect(treasureError("too_far")).toContain("가까이");
    expect(treasureError("x")).toBe("서버에 연결할 수 없습니다");
    expect(treasureMapEntries(0)).toEqual([]);
    expect(treasureMapEntries(3).map((e) => e.desc)).toEqual(TREASURE_CLUES.slice(0, 3));
    expect(treasureMapEntries(7)).toHaveLength(6);
  });
  it("반짝임 칸: 지금 차례(1~6번)이고 5칸 이내일 때만(경계 포함), 0번·끝·멀면 없음", () => {
    const c = treasureCells(maps)[2]!;
    expect(sparkleCell(maps, 2, { x: c.x + 5, y: c.y })).toEqual(c);
    expect(sparkleCell(maps, 2, { x: c.x + 3, y: c.y + 2 })).toEqual(c);
    expect(sparkleCell(maps, 2, { x: c.x + 6, y: c.y })).toBeNull();
    expect(sparkleCell(maps, 2, { x: c.x + 3, y: c.y + 3 })).toBeNull(); // 맨해튼 6
    const s0 = treasureCells(maps)[0]!;
    expect(sparkleCell(maps, 0, s0)).toBeNull(); // 표지판은 반짝임 없음
    const last = treasureCells(maps)[6]!;
    expect(sparkleCell(maps, 6, last)).toEqual(last);
    expect(sparkleCell(maps, 7, last)).toBeNull(); // 끝났으면 없음
    expect(sparkleCell(maps, 3, c)).not.toEqual(c); // 차례가 바뀌면 다음 칸으로 옮겨 간다
    expect(sparkleCell(undefined, 2, c)).toBeNull();
  });
});
