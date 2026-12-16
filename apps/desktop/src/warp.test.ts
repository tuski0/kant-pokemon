import { describe, expect, it } from "vitest";
import { FALL_IN_MS, FALL_OUT_MS, WARP_IN_MS, WARP_OUT_MS, warpAt, warpContinuation, warpFrame, type WarpCell } from "./warp";

const warps: WarpCell[] = [
  { x: 100, y: 15, toX: 139, toY: 52, dir: "up" },
  { x: 138, y: 53, toX: 100, toY: 17, dir: "up" },
];

describe("warpAt", () => {
  it("워프 칸에 도착하면 그 워프를 돌려준다", () => {
    expect(warpAt(warps, 100, 15)).toEqual(warps[0]);
    expect(warpAt(warps, 138, 53)).toEqual(warps[1]);
  });
  it("워프 칸이 아니거나 워프 목록이 없으면 null", () => {
    expect(warpAt(warps, 100, 16)).toBeNull();
    expect(warpAt(undefined, 100, 15)).toBeNull();
    expect(warpAt([], 100, 15)).toBeNull();
  });
});

describe("warpFrame", () => {
  it("처음에는 투명하고 어두워지는 중이며 아직 옮기지 않는다", () => {
    expect(warpFrame(0)).toEqual({ stage: "out", opacity: 0, teleport: false });
    expect(warpFrame(WARP_OUT_MS / 2)).toEqual({ stage: "out", opacity: 0.5, teleport: false });
  });
  it("가장 어두운 때 옮기고 밝아지기 시작한다", () => {
    expect(warpFrame(WARP_OUT_MS)).toEqual({ stage: "in", opacity: 1, teleport: true });
    expect(warpFrame(WARP_OUT_MS + WARP_IN_MS / 2)).toEqual({ stage: "in", opacity: 0.5, teleport: true });
  });
  it("약 0.4초 뒤에 끝난다", () => {
    expect(WARP_OUT_MS + WARP_IN_MS).toBe(400);
    expect(warpFrame(WARP_OUT_MS + WARP_IN_MS)).toEqual({ stage: "done", opacity: 0, teleport: true });
    expect(warpFrame(10_000).stage).toBe("done");
  });
  it("음수 시간은 0으로 본다", () => {
    expect(warpFrame(-5).opacity).toBe(0);
  });
  it("불투명도는 항상 0~1 이고 teleport 는 한 번 true 가 되면 계속 true", () => {
    let seen = false;
    for (let t = 0; t <= 500; t += 10) {
      const f = warpFrame(t);
      expect(f.opacity).toBeGreaterThanOrEqual(0);
      expect(f.opacity).toBeLessThanOrEqual(1);
      if (seen) expect(f.teleport).toBe(true);
      seen ||= f.teleport;
    }
  });
});

describe("warpFrame (구멍 낙하)", () => {
  it("fall 이면 더 천천히 어두워졌다 밝아진다", () => {
    expect(warpFrame(FALL_OUT_MS / 2, true)).toEqual({ stage: "out", opacity: 0.5, teleport: false });
    expect(warpFrame(FALL_OUT_MS, true).teleport).toBe(true);
    expect(warpFrame(FALL_OUT_MS + FALL_IN_MS, true).stage).toBe("done");
    expect(warpFrame(WARP_OUT_MS + WARP_IN_MS, true).stage).toBe("in"); // 일반 워프 길이로는 아직 안 끝남
  });
});

describe("이동 키를 누른 채 맵을 넘을 때", () => {
  const arrival: WarpCell = { x: 42, y: 67, toX: 2, toY: 2, dir: "down" };
  const exit: WarpCell = { x: 2, y: 1, toX: 42, toY: 68, dir: "down" };
  const world = { collision: ["#####", "#...#", "#...#", "#...#", "#####"] };

  it("다음 위 칸이 복귀 워프이면 정지하고 아래로 키 방향을 바꾸지 않는다", () => {
    expect(warpContinuation(world, [exit], arrival, "up", () => false)).toBeNull();
  });

  it("다음 칸이 일반 길이면 도착 방향과 달라도 누른 방향으로 그대로 간다", () => {
    expect(warpContinuation(world, [], arrival, "up", () => false)).toBe("up");
  });

  it("도착 방향이 옆이어도 키를 누른 방향이 열린 길이면 화면 기준의 같은 방향으로 간다", () => {
    expect(warpContinuation(world, [], { ...arrival, dir: "right" }, "up", () => false)).toBe("up");
  });

  it("막힌 곳이나 새 문으로 자동 진입하지 않는다", () => {
    expect(warpContinuation(world, [exit], arrival, "up", (x, y) => x === 2 && y === 3)).toBeNull();
    expect(warpContinuation({ collision: ["#####", "#...#", "#...#", "#####"] }, [exit], arrival, "up", () => false)).toBeNull();
  });

  it("낙하하거나 진행 방향 자체가 벽인 경우에는 도착점에서 멈춘다", () => {
    expect(warpContinuation(world, [exit], { ...arrival, fall: true }, "up", () => false)).toBeNull();
    expect(warpContinuation(world, [exit], arrival, "left", (x, y) => x === 1 && y === 2)).toBeNull();
  });
});
