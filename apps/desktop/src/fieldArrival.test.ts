import { describe, expect, it } from "vitest";
import { advanceFrame, initialWalk, JUMP_MS } from "@kant/field";
import { blockOccupied } from "./fieldBlock";
import { warpAt } from "./warp";

describe("필드의 턱과 도착 이벤트", () => {
  it("점프 착지에 다른 플레이어나 장애물이 있으면 멈추고, 비면 워프 칸에 먼저 착지한다", () => {
    const grid = [".>..#."];
    const state = initialWalk(0, 0, "right");
    const held = { dir: "right" as const, bike: true, run: false };
    const warps = [{ x: 2, y: 0, toX: 5, toY: 0, dir: "left" as const }];
    const pause = (x: number, y: number) => !!warpAt(warps, x, y);
    const occupied = blockOccupied(grid, [{ x: 2, y: 0 }], [state]);
    expect(advanceFrame(state, { collision: occupied }, held, 50, pause).state.move).toBeNull();
    const jump = advanceFrame(state, { collision: grid }, held, 50, pause).state;
    expect(jump.move).toMatchObject({ dir: "right", toX: 2, jump: true });
    const arrival = advanceFrame(jump, { collision: grid }, held, JUMP_MS - 40, pause).state;
    expect(arrival).toMatchObject({ x: 2, y: 0, move: null });
    expect(warpAt(warps, arrival.x, arrival.y)).toMatchObject({ toX: 5, toY: 0, dir: "left" });
  });
});
