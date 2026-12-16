import { describe, expect, it } from "vitest";
import { advanceFrame, boardSurfStep, initialWalk, JUMP_MS, resumeFieldCell, STEP_MS, TURN_MS, type WalkInput, type WalkWorld } from "../src/walk.js";

const down: WalkInput = { dir: "down", bike: false, run: false };
const noStop = () => false;

describe("필드 화면에서 도착 칸을 처리하는 순서", () => {
  it("다리 쪽 승선은 옆에서 물로 들어갈 때만 가능하며, 막힌 칸은 거부한다", () => {
    const world: WalkWorld = { collision: ["...", ".~.", "..."], bridges: [{ axis: "h", x1: 0, y1: 1, x2: 2, y2: 1 }] };
    const water = { x: 1, y: 1 };
    expect(boardSurfStep(initialWalk(0, 1, "right"), world, water)).toBeNull();
    expect(boardSurfStep({ ...initialWalk(1, 1), layer: 1 }, world, water)).toBeNull();
    expect(boardSurfStep(initialWalk(1, 0), world, water)?.move).toMatchObject({ toX: 1, toY: 1, toLayer: 0, mode: "surf" });
    expect(boardSurfStep(initialWalk(1, 0), { collision: ["...", ".#."] }, water)).toBeNull();
  });
  it("저장한 계단·물 좌표를 이어 쓰고, 실내에서 종료했다면 문 앞으로 복귀한다", () => {
    const grid = ["^~DDv#", "..g###"];
    expect(resumeFieldCell(grid, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(resumeFieldCell(grid, { x: 1, y: 0 })).toEqual({ x: 1, y: 0 });
    expect(resumeFieldCell(grid, { x: 2, y: 0 })).toEqual({ x: 2, y: 1 });
    for (const x of [3, 4, 5, 6]) expect(resumeFieldCell(grid, { x, y: 0 })).toBeNull();
  });
  it("실내 재접속 시 문 앞에 부활한 괴력 바위와 같은 칸에 서지 않는다", () => {
    const grid = ["##D##", ".....", "#####"];
    const door = { x: 2, y: 0 };
    const occupied = (p: { x: number; y: number }) => p.x === 2 && p.y === 1;
    expect(resumeFieldCell(grid, door, { occupied })).toEqual({ x: 1, y: 1 });
    expect(resumeFieldCell(grid, door, { occupied, heights: [[0,0,0,0,0], [0,1,0,0,0], [0,0,0,0,0]] })).toEqual({ x: 3, y: 1 });
    expect(resumeFieldCell(["##D##", "##.##"], door, { occupied })).toBeNull();
  });
  it("100ms 프레임에도 자전거 출발과 워프 도착을 생략하지 않는다", () => {
    const world = { collision: [".", ".", "."] };
    const bike = { ...down, bike: true };
    const first = advanceFrame(initialWalk(0, 0), world, bike, 100, noStop);
    expect(first.state.move).toMatchObject({ toY: 1, duration: STEP_MS.bike });
    const second = advanceFrame(first.state, world, bike, first.carry + 18, (_x, y) => y === 1);
    expect(second.state).toMatchObject({ y: 1, move: null });
    expect(second.carry).toBe(118 - STEP_MS.bike);
  });
  it("방향을 바꾼 뒤 두 칸을 뛰고, 키를 누른 채로도 착지를 먼저 처리한다", () => {
    const world = { collision: [".", "v", ".", "."] };
    const turn = advanceFrame(initialWalk(0, 0, "left"), world, down, 50, noStop);
    expect(turn.state).toMatchObject({ y: 0, facing: "down", turn: TURN_MS - 50, move: null });
    const jump = advanceFrame(turn.state, world, down, TURN_MS - 50 + 1, noStop);
    expect(jump.state.move).toMatchObject({ jump: true, toY: 2, dir: "down" });
    const landed = advanceFrame(jump.state, world, down, JUMP_MS + 6, noStop);
    expect(landed.state).toMatchObject({ move: null, y: 2, facing: "down" });
    expect(landed.carry).toBe(7);
    expect(advanceFrame(landed.state, world, down, landed.carry, noStop).state.move?.toY).toBe(3);
  });
  it("파도타기 하차 직후에는 다음 물 칸에 바로 올라타지 않는다", () => {
    const world: WalkWorld = { collision: ["~", ".", "~"], surf: true };
    const first = advanceFrame(initialWalk(0, 0), world, down, 1, noStop);
    const landed = advanceFrame(first.state, world, down, STEP_MS.surf + 4, noStop);
    expect(landed.state).toMatchObject({ move: null, y: 1 });
    expect(advanceFrame(landed.state, { ...world, surf: false }, down, landed.carry, noStop).state.move).toBeNull();
  });
});
