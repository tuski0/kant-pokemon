import { describe, expect, it } from "vitest";
import { advance, cameraOrigin, otherRender, currentDir, drawnBeforePlayer, heroCell, initialWalk, JUMP_MS, padCovered, pressDir, releaseDir, renderPos, STEP_MS, TURN_MS, type WalkInput, type WalkWorld } from "../src/walk.js";

// 5x5: 가운데 줄 오른쪽에 막힘(#), 아래쪽에 턱(v)
const world: WalkWorld = {
  collision: [
    ".....",
    "..#..",
    ".....",
    ".vvv.",
    ".....",
  ].map((r) => r),
};
const none: WalkInput = { dir: null, run: false, bike: false };
const hold = (dir: WalkInput["dir"], extra: Partial<WalkInput> = {}): WalkInput => ({ ...none, dir, ...extra });

describe("걷기", () => {
  it("방향을 누르고 있으면 한 칸 가는 데 0.22초", () => {
    let s = initialWalk(0, 0, "right");
    s = advance(s, world, hold("right"), 100);
    expect(s.move).not.toBeNull();
    expect(s.x).toBe(0);
    s = advance(s, world, hold("right"), STEP_MS.walk - 100);
    expect(s.x).toBe(1);
    expect(s.move?.toX ?? 1).toBeGreaterThanOrEqual(1);
  });
  it("누르고 있으면 쉬지 않고 계속 간다", () => {
    let s = initialWalk(0, 0, "right");
    s = advance(s, world, hold("right"), STEP_MS.walk * 2 + 10);
    expect(s.x).toBe(2);
    expect(s.move?.fromX).toBe(2);
  });
  it("키를 놓으면 한 칸을 마저 가고 선다", () => {
    let s = initialWalk(0, 0, "right");
    s = advance(s, world, hold("right"), 50);
    s = advance(s, world, none, 1000);
    expect(s.x).toBe(1);
    expect(s.move).toBeNull();
  });
  it("달리기 0.13초, 자전거 0.067초", () => {
    let r = advance(initialWalk(0, 0, "right"), world, hold("right", { run: true }), STEP_MS.run);
    expect(r.x).toBe(1);
    let b = advance(initialWalk(0, 0, "right"), world, hold("right", { bike: true, run: true }), STEP_MS.bike);
    expect(b.x).toBe(1);
    b = advance(b, world, hold("right", { bike: true }), STEP_MS.bike * 2);
    expect(b.x).toBe(3);
    r = advance(r, world, hold("right", { run: true }), 1);
    expect(r.move?.mode).toBe("run");
  });
  it("막힌 칸으로는 가지 않고 그쪽을 본다", () => {
    let s = initialWalk(1, 1, "down");
    s = advance(s, world, hold("right"), 1000);
    expect(s).toMatchObject({ x: 1, y: 1, facing: "right", move: null });
  });
  it("다른 방향을 짧게 누르면 그 자리에서 방향만 바꾼다", () => {
    let s = initialWalk(0, 0, "down");
    s = advance(s, world, hold("right"), TURN_MS - 20);
    s = advance(s, world, none, 10);
    expect(s).toMatchObject({ x: 0, y: 0, facing: "right", move: null });
  });
  it("방향을 바꿔 계속 누르고 있으면 방향을 바꾼 뒤 걷는다", () => {
    let s = initialWalk(0, 0, "down");
    s = advance(s, world, hold("right"), TURN_MS + STEP_MS.walk);
    expect(s.x).toBe(1);
    expect(s.y).toBe(0);
  });
  it("걷는 도중 방향을 바꾸면 멈칫 없이 바로 꺾는다", () => {
    let s = initialWalk(0, 0, "right");
    s = advance(s, world, hold("right"), STEP_MS.walk);
    s = advance(s, world, hold("down"), STEP_MS.walk);
    expect(s).toMatchObject({ x: 1, y: 1 });
  });
  it("턱은 아래로만 뛰어내리고(두 칸) 위·옆에서는 막힌다", () => {
    let s = initialWalk(2, 2, "down");
    s = advance(s, world, hold("down"), 10);
    expect(s.move).toMatchObject({ jump: true, toX: 2, toY: 4 });
    s = advance(s, world, none, JUMP_MS);
    expect(s).toMatchObject({ x: 2, y: 4, move: null });
    // 아래에서 위로
    expect(advance(initialWalk(2, 4, "up"), world, hold("up"), 500)).toMatchObject({ x: 2, y: 4 });
    // 옆에서
    expect(advance(initialWalk(0, 3, "right"), world, hold("right"), 500)).toMatchObject({ x: 0, y: 3 });
  });
  it("그릴 위치는 진행 정도로 계산하고 점프하면 떠오른다", () => {
    let s = advance(initialWalk(0, 0, "right"), world, hold("right"), STEP_MS.walk / 2);
    expect(renderPos(s).x).toBeCloseTo(0.5);
    expect(renderPos(s).hop).toBe(0);
    s = advance(initialWalk(2, 2, "down"), world, hold("down"), JUMP_MS / 2);
    expect(renderPos(s).y).toBeCloseTo(3);
    expect(renderPos(s).hop).toBeGreaterThan(0.5);
  });
  it("그림 칸: 방향별 행, 걷는 동안 발이 바뀐다", () => {
    expect(heroCell(initialWalk(0, 0, "down"))).toEqual({ row: 0, col: 0 });
    expect(heroCell(initialWalk(0, 0, "up")).row).toBe(3);
    const s1 = advance(initialWalk(0, 0, "right"), world, hold("right"), 10);
    expect(heroCell(s1)).toEqual({ row: 2, col: 1 });
    const s2 = advance(s1, world, hold("right"), STEP_MS.walk - 10 + 10);
    expect(heroCell(s2).col).toBe(3);
  });
});

describe("카메라·키", () => {
  it("주인공이 화면 가운데에 온다", () => {
    const c = cameraOrigin(10, 8, 24, 384, 288);
    expect(c.x + 384 / 2).toBe(10.5 * 24);
    expect(c.y + 288 / 2).toBe(8.5 * 24);
    // 걷는 도중(소수 칸)에도 가운데
    const m = cameraOrigin(10.25, 8, 24, 378, 267);
    expect(m.x + 378 / 2).toBeCloseTo(10.75 * 24);
  });
  it("가장 나중에 누른 방향이 이긴다", () => {
    let st = pressDir([], "left");
    st = pressDir(st, "up");
    expect(currentDir(st)).toBe("up");
    st = releaseDir(st, "up");
    expect(currentDir(st)).toBe("left");
    expect(currentDir(releaseDir(st, "left"))).toBeNull();
  });
  it("오브젝트 그리는 순서와 테두리 넓히기", () => {
    expect(drawnBeforePlayer(5, 5)).toBe(true);
    expect(drawnBeforePlayer(6, 5)).toBe(false);
    const p = padCovered([[true]], 2);
    expect(p.length).toBe(5);
    expect(p[2]![2]).toBe(true);
    expect(p[0]![0]).toBe(false);
  });
});

describe("otherRender", () => {
  const o = { fromX: 4, fromY: 4, toX: 5, toY: 4, dir: "right" as const, mode: "walk" as const, t0: 1000, ms: 270, leg: 0 as const };
  it("interpolates between tiles and picks the step frame", () => {
    const a = otherRender(o, 1000);
    expect([a.x, a.col, a.moving, a.row]).toEqual([4, 1, true, 2]);
    const b = otherRender(o, 1135);
    expect(b.x).toBeCloseTo(4.5);
    expect(b.col).toBe(0);
    const c = otherRender(o, 1400);
    expect([c.x, c.col, c.moving]).toEqual([5, 0, false]);
  });
  it("stands still when ms is 0", () => {
    const s = otherRender({ ...o, fromX: 5, ms: 0 }, 99999);
    expect([s.x, s.moving, s.col]).toEqual([5, false, 0]);
  });
});
