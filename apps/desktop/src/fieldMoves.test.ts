import { describe, expect, it } from "vitest";
import { boulderCells, boulderInFront, boulderPushTarget, fallErrorText, fallMove, strengthErrorText } from "./fieldMoves";

const col = ["#####", "#...#", "#.g~#", "#...#", "#####"];
const flat = col.map((r) => r.split("").map(() => 0));

describe("괴력 바위", () => {
  it("밀어 옮긴 자리를 합쳐 지금 서 있는 칸을 돌려준다", () => {
    const moved = new Map([["2,2", { x: 3, y: 2 }]]);
    expect(boulderCells([{ x: 2, y: 2 }, { x: 1, y: 1 }], moved)).toEqual([{ x: 3, y: 2 }, { x: 1, y: 1 }]);
  });
  it("바로 앞 칸의 바위를 찾는다(옮겨진 바위는 옮겨진 자리에서)", () => {
    const moved = new Map([["2,2", { x: 3, y: 2 }]]);
    expect(boulderInFront([{ x: 2, y: 2 }], moved, { x: 2, y: 2, facing: "right" })).toEqual({ origin: { x: 2, y: 2 }, at: { x: 3, y: 2 } });
    expect(boulderInFront([{ x: 2, y: 2 }], moved, { x: 1, y: 2, facing: "right" })).toBeNull();
  });
  it("뒤 칸이 땅이고 비어 있고 높이가 같으면 한 칸 밀린다", () => {
    expect(boulderPushTarget({ x: 1, y: 1 }, "right", col, flat, [])).toEqual({ x: 2, y: 1 });
    expect(boulderPushTarget({ x: 1, y: 1 }, "down", col, flat, [])).toEqual({ x: 1, y: 2 });
  });
  it("벽·물·다른 것이 있으면 안 밀린다", () => {
    expect(boulderPushTarget({ x: 3, y: 1 }, "right", col, flat, [])).toBeNull(); // 벽
    expect(boulderPushTarget({ x: 2, y: 2 }, "right", col, flat, [])).toBeNull(); // 물
    expect(boulderPushTarget({ x: 1, y: 1 }, "right", col, flat, [{ x: 2, y: 1 }])).toBeNull(); // 다른 것
  });
  it("높이가 다른 칸으로는 안 밀린다", () => {
    const h = flat.map((r) => r.slice());
    h[1]![2] = 1;
    expect(boulderPushTarget({ x: 1, y: 1 }, "right", col, h, [])).toBeNull();
  });
  it("오류 문구", () => {
    expect(strengthErrorText("no_badge")).toContain("뱃지");
    expect(strengthErrorText("x")).toBe("서버에 연결할 수 없습니다");
  });
});

describe("폭포오르기", () => {
  const falls = [{ x0: 4, y0: 10, x1: 8, y1: 14 }];
  it("아래 물에서 위를 보면 오른다(도착 = 위 줄 바로 위)", () => {
    expect(fallMove(falls, { x: 6, y: 15, facing: "up" })).toEqual({ kind: "climb", toX: 6, toY: 9, dir: "up" });
  });
  it("위 물에서 아래를 보면 내려간다(도착 = 아래 줄 바로 아래)", () => {
    expect(fallMove(falls, { x: 6, y: 9, facing: "down" })).toEqual({ kind: "descend", toX: 6, toY: 15, dir: "down" });
  });
  it("폭포 폭 밖이거나 방향이 다르면 null", () => {
    expect(fallMove(falls, { x: 9, y: 15, facing: "up" })).toBeNull();
    expect(fallMove(falls, { x: 6, y: 15, facing: "down" })).toBeNull();
    expect(fallMove(falls, { x: 6, y: 16, facing: "up" })).toBeNull();
    expect(fallMove(undefined, { x: 6, y: 15, facing: "up" })).toBeNull();
  });
  it("오류 문구", () => {
    expect(fallErrorText("no_move_pokemon")).toContain("폭포오르기");
  });
});
