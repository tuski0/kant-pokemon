import { describe, expect, it } from "vitest";
import { cutErrorText, cutSuccessText, standingTrees, treeInFront, treeKey } from "./cutTree";

const all = [{ x: 10, y: 5 }, { x: 20, y: 7 }];

describe("풀베기 나무", () => {
  it("베어 낸 나무는 서 있는 목록에서 빠진다", () => {
    expect(standingTrees(all, new Set())).toEqual(all);
    expect(standingTrees(all, new Set([treeKey(all[0]!)]))).toEqual([all[1]]);
    expect(standingTrees(undefined, new Set())).toEqual([]); // 옛 서버 파일에는 trees 가 없다
  });
  it("바로 앞 칸의 나무만 찾는다(바라보는 방향)", () => {
    expect(treeInFront(all, { x: 10, y: 6, facing: "up" })).toEqual(all[0]);
    expect(treeInFront(all, { x: 10, y: 6, facing: "down" })).toBeNull();
    expect(treeInFront(all, { x: 9, y: 5, facing: "right" })).toEqual(all[0]);
    expect(treeInFront(all, { x: 10, y: 5, facing: "up" })).toBeNull(); // 같은 칸은 앞이 아니다
    expect(treeInFront([], { x: 10, y: 6, facing: "up" })).toBeNull();
  });
  it("오류 코드별 안내 문구", () => {
    expect(cutErrorText("no_badge")).toContain("뱃지가 없어");
    expect(cutErrorText("no_move_pokemon")).toContain("풀베기를 쓸 수 있는 포켓몬");
    for (const c of ["battle_active", "duel_active", "trade_active"]) expect(cutErrorText(c)).toBe("지금은 쓸 수 없다.");
    expect(cutErrorText("xyz")).toBe("서버에 연결할 수 없습니다");
  });
  it("성공 대사", () => {
    expect(cutSuccessText("나는이")).toBe("나는이의 풀베기!");
  });
});
