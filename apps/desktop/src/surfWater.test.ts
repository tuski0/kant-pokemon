import { describe, expect, it } from "vitest";
import { dismounts, isWaterCell, surfErrorText, surfSuccessText, waterInFront } from "./surfWater";

const col = ["..~~", "..~~", "####"];

describe("파도타기", () => {
  it("바라보는 바로 앞 칸이 물일 때만 그 칸을 돌려준다", () => {
    expect(waterInFront(col, { x: 1, y: 0, facing: "right" })).toEqual({ x: 2, y: 0 });
    expect(waterInFront(col, { x: 1, y: 0, facing: "down" })).toBeNull();
    expect(waterInFront(col, { x: 1, y: 0, facing: "left" })).toBeNull();
    expect(waterInFront(col, { x: 2, y: 0, facing: "right" })).toEqual({ x: 3, y: 0 }); // 물 위에서 앞이 물
    expect(waterInFront(col, { x: 3, y: 1, facing: "right" })).toBeNull(); // 지도 밖
  });
  it("물 칸이 아닌 곳에 도착하면 내린다", () => {
    expect(isWaterCell(col, 2, 0)).toBe(true);
    expect(dismounts(col, 2, 0)).toBe(false);
    expect(dismounts(col, 1, 0)).toBe(true);
  });
  it("오류 코드별 안내 문구와 성공 대사", () => {
    expect(surfErrorText("no_badge")).toContain("뱃지가 없어");
    expect(surfErrorText("no_move_pokemon")).toContain("파도타기를 쓸 수 있는 포켓몬");
    for (const c of ["battle_active", "duel_active", "trade_active"]) expect(surfErrorText(c)).toBe("지금은 쓸 수 없다.");
    expect(surfErrorText("xyz")).toBe("서버에 연결할 수 없습니다");
    expect(surfSuccessText("물이")).toBe("물이의 파도타기!");
  });
});
