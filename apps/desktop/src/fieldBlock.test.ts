import { describe, expect, it } from "vitest";
import { advance, initialWalk, type OtherWalker } from "@kant/field";
import { blockOccupied, blockedCells, occupiedCells } from "./fieldBlock";

const COL = ["#####", "#...#", "#...#", "#...#", "#####"];
const other = (toX: number, toY: number): OtherWalker => ({ fromX: toX, fromY: toY, toX, toY, dir: "down", mode: "walk", t0: 0, ms: 0, leg: 0 });
const walkFrom = (x: number, y: number, dir: "up" | "down" | "left" | "right", others: OtherWalker[]) => {
  const st = initialWalk(x, y, dir);
  const mine = [{ x: st.x, y: st.y }];
  const collision = blockOccupied(COL, occupiedCells(others), mine);
  return advance(st, { collision }, { dir, run: false, bike: false }, 50);
};

describe("플레이어끼리 길 막기", () => {
  it("목표 칸에 상대가 있으면 거부한다", () => {
    const s = walkFrom(1, 2, "right", [other(2, 2)]);
    expect(s.move).toBeNull();
    expect({ x: s.x, y: s.y }).toEqual({ x: 1, y: 2 });
  });
  it("상대가 없으면 허용한다", () => {
    expect(walkFrom(1, 2, "right", [other(3, 3)]).move).not.toBeNull();
  });
  it("같은 칸에 겹쳐 있으면 어느 방향으로든 빠져나간다", () => {
    for (const d of ["up", "down", "left", "right"] as const) {
      expect(walkFrom(2, 2, d, [other(2, 2)]).move).not.toBeNull();
    }
  });
  it("걷는 중인 상대는 도착 칸 기준이다", () => {
    const moving: OtherWalker = { ...other(2, 2), fromX: 3, fromY: 2, ms: 200, t0: 0 };
    expect(walkFrom(1, 2, "right", [moving]).move).toBeNull();
    expect(walkFrom(3, 1, "down", [moving]).move).not.toBeNull(); // 출발 칸은 비어 있다고 본다(3,2 는 비어 있음)
  });
  it("월드 좌표가 다르면(다른 지도 같은 로컬 좌표) 막지 않는다", () => {
    expect(walkFrom(1, 2, "right", [other(2 + 100, 2 + 100)]).move).not.toBeNull();
  });
  it("방향만 바꾸는 것은 막지 않는다", () => {
    const s = walkFrom(1, 2, "up", [other(2, 2)]);
    expect(s.move).not.toBeNull();
    const t = advance(initialWalk(1, 2, "down"), { collision: blockOccupied(COL, occupiedCells([other(2, 2)]), [{ x: 1, y: 2 }]) }, { dir: "right", run: false, bike: false }, 20);
    expect(t.facing).toBe("right");
    expect(t.move).toBeNull();
  });
  it("아이템볼 칸은 막히고, 내 칸이면 안 막히고, 볼이 사라지면 지나간다", () => {
    const walk = (balls: { x: number; y: number }[], x: number, y: number, dir: "up" | "down" | "left" | "right") => {
      const st = initialWalk(x, y, dir);
      const collision = blockOccupied(COL, blockedCells([], balls), [{ x: st.x, y: st.y }]);
      return advance(st, { collision }, { dir, run: false, bike: false }, 50);
    };
    expect(walk([{ x: 2, y: 2 }], 1, 2, "right").move).toBeNull();
    for (const d of ["up", "down", "left", "right"] as const) expect(walk([{ x: 2, y: 2 }], 2, 2, d).move).not.toBeNull();
    expect(walk([], 1, 2, "right").move).not.toBeNull();
  });
  it("풀베기 나무 칸도 막히고, 베어 내 목록에서 빠지면 지나간다", () => {
    const walk = (trees: { x: number; y: number }[]) => {
      const st = initialWalk(1, 2, "right");
      const collision = blockOccupied(COL, blockedCells([], [], trees), [{ x: st.x, y: st.y }]);
      return advance(st, { collision }, { dir: "right", run: false, bike: false }, 50);
    };
    expect(walk([{ x: 2, y: 2 }]).move).toBeNull();
    expect(walk([]).move).not.toBeNull();
    expect(blockedCells([other(3, 3)], [{ x: 1, y: 1 }], [{ x: 2, y: 2 }])).toEqual([{ x: 3, y: 3 }, { x: 1, y: 1 }, { x: 2, y: 2 }]);
  });
  it("원본 충돌 지도를 바꾸지 않는다", () => {
    const copy = COL.slice();
    blockOccupied(COL, [{ x: 2, y: 2 }], []);
    expect(COL).toEqual(copy);
  });
});
