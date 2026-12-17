import { expect, it } from "vitest";
import { INTERIORS, interiorCollision, npcInFront, signInFront } from "@kant/shared";
import { enterNorthGate, exitNorthGate } from "./goldenrodGate";
import type { WarpCell } from "./warp";

// 월드 칸을 섞은 경우에도 .map 파일 순서가 아닌 걸어 들어간 열을 사용한다.
const warps: WarpCell[] = [2, 0, 1].flatMap((lane): WarpCell[] => [
  { x: 80 + lane, y: 8, toX: 30 + lane, toY: 49, dir: "up", via: "gateNorth" },
  { x: 30 + lane, y: 50, toX: 80 + lane, toY: 9, dir: "down", via: "gateNorth" },
]);

it("북문 중앙 세 열은 전부 양방향으로 열려 있고 출구 매트의 열을 따른다", () => {
  const room = INTERIORS.gateNorth;
  const grid = interiorCollision(room);
  for (let lane = 0; lane < 3; lane++) {
    const up = warps.find(w => w.x === 80 + lane)!;
    const down = warps.find(w => w.x === 30 + lane)!;
    const x = 4 + lane;
    expect(enterNorthGate(warps, up)?.arrive).toEqual({ x, y: 6, dir: "up" });
    expect(enterNorthGate(warps, down)?.arrive).toEqual({ x, y: 2, dir: "down" });
    for (let y = 1; y <= 7; y++) expect(grid[y]![x]).toBe(".");
    expect(exitNorthGate(warps, { x, y: 1 })).toBe(up);
    expect(exitNorthGate(warps, { x, y: 7 })).toBe(down);
    expect(exitNorthGate(warps, { x, y: 2 })).toBeUndefined();
  }
  expect(npcInFront(room, 2, 5, "up")?.line).toContain("35번도로");
  expect(signInFront(room, 7, 4, "right")?.text).toContain("금빛시티");
});
