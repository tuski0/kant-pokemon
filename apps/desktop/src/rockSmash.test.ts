import { describe, expect, it } from "vitest";
import { pickupErrorText, pickupInFront, pickupSuccessText, rockErrorText, rockSuccessText, standingPickups } from "./rockSmash";

const all = [
  { id: "a", item: "potion", qty: 1, x: 10, y: 5 },
  { id: "b", item: "great-ball", qty: 2, x: 20, y: 7 },
];

describe("줍기 아이템", () => {
  it("주운 아이템은 놓인 목록에서 빠진다", () => {
    expect(standingPickups(all, new Set())).toEqual(all);
    expect(standingPickups(all, new Set(["a"]))).toEqual([all[1]]);
    expect(standingPickups(undefined, new Set())).toEqual([]); // 옛 서버 파일에는 pickups 가 없다
  });
  it("바로 앞 칸의 아이템만 찾는다", () => {
    expect(pickupInFront(all, { x: 10, y: 6, facing: "up" })).toEqual(all[0]);
    expect(pickupInFront(all, { x: 10, y: 6, facing: "down" })).toBeNull();
    expect(pickupInFront(all, { x: 19, y: 7, facing: "right" })).toEqual(all[1]);
    expect(pickupInFront(all, { x: 10, y: 5, facing: "up" })).toBeNull();
  });
  it("문구", () => {
    expect(pickupSuccessText("상처약", 1)).toBe("상처약을(를) 주웠다!");
    expect(pickupSuccessText("슈퍼볼", 2)).toBe("슈퍼볼 2개을(를) 주웠다!");
    expect(pickupErrorText("already_taken")).toContain("이미 주운");
    expect(pickupErrorText("xyz")).toBe("서버에 연결할 수 없습니다");
  });
});

describe("바위깨기 문구", () => {
  it("오류 코드별 안내와 성공 대사", () => {
    expect(rockErrorText("no_badge")).toContain("뱃지가 없어");
    expect(rockErrorText("no_move_pokemon")).toContain("바위깨기를 쓸 수 있는 포켓몬");
    for (const c of ["battle_active", "duel_active", "trade_active"]) expect(rockErrorText(c)).toBe("지금은 쓸 수 없다.");
    expect(rockErrorText("xyz")).toBe("서버에 연결할 수 없습니다");
    expect(rockSuccessText("알통몬")).toBe("알통몬의 바위깨기!");
  });
});
