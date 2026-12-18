import { describe, expect, it } from "vitest";
import { FALL_IN_MS, FALL_OUT_MS, WARP_IN_MS, WARP_OUT_MS, fieldExitHint, warpAt, warpContinuation, warpFrame, type WarpCell } from "./warp";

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

describe("fieldExitHint", () => {
  const maps = [
    { id: "plaza", name: "광장", section: "none", x: 0, y: 0, w: 40, h: 30 },
    { id: "jh-windpond-trail", name: "바람못들길", section: "27", x: 50, y: 0, w: 28, h: 32 },
    { id: "jh-windpond", name: "바람못마을", section: "town", x: 80, y: 0, w: 24, h: 14 },
  ];
  const exits: WarpCell[] = [
    { x: 26, y: 0, toX: 63, toY: 30, dir: "up" },
    { x: 63, y: 31, toX: 26, toY: 1, dir: "down" },
    { x: 63, y: 0, toX: 90, toY: 12, dir: "up" },
    { x: 90, y: 13, toX: 63, toY: 1, dir: "down" },
    { x: 34, y: 0, toX: 90, toY: 12, dir: "up" },
  ];
  it("들길 네 출구는 그쪽을 바라볼 때만 표시하며 역방향·옆·다른 길에는 표시하지 않는다", () => {
    expect(fieldExitHint(maps, exits, 26, 1, "up")).toBe("↑ 바람못들길");
    expect(fieldExitHint(maps, exits, 63, 30, "down")).toBe("↓ 광장");
    expect(fieldExitHint(maps, exits, 63, 1, "up")).toBe("↑ 바람못마을");
    expect(fieldExitHint(maps, exits, 90, 12, "down")).toBe("↓ 바람못들길");
    expect(fieldExitHint(maps, exits, 63, 30, "up")).toBeNull();
    expect(fieldExitHint(maps, exits, 90, 12, "up")).toBeNull();
    expect(fieldExitHint(maps, exits, 26, 1, "left")).toBeNull();
    expect(fieldExitHint(maps, exits, 26, 2, "up")).toBeNull();
    expect(fieldExitHint(maps, exits, 34, 1, "up")).toBeNull();
  });
  it("기존 동굴은 시선에 관계없이 인접한 연결 조각의 본 지도 이름을 쓴다", () => {
    const cave = [
      { id: "jh-4-low", name: "아래층", section: "19", x: 0, y: 0, w: 4, h: 4 },
      { id: "tc-3-link", name: "연결 조각", section: "3", x: 5, y: 0, w: 4, h: 4 },
      { id: "tc-3", name: "산기슭", section: "3", x: 9, y: 0, w: 4, h: 4 },
    ];
    expect(fieldExitHint(cave, [{ x: 2, y: 1, toX: 6, toY: 1, dir: "right" }], 1, 1, "left")).toBe("→ 산기슭");
  });
  it("금빛 남문 ↔ 광장만 제대로 마주 봤을 때 안내한다", () => {
    const south = [...maps, { id: "jh-goldenrod", name: "금빛시티", section: "town", x: 110, y: 0, w: 82, h: 54 }];
    const linked: WarpCell[] = [
      { x: 34, y: 0, toX: 167, toY: 52, dir: "up" },
      { x: 167, y: 53, toX: 34, toY: 1, dir: "down" },
      { x: 167, y: 6, toX: 24, toY: 10, dir: "up", via: "gateNorth" },
    ];
    expect(fieldExitHint(south, linked, 34, 1, "up")).toBe("↑ 금빛시티 남문");
    expect(fieldExitHint(south, linked, 34, 1, "down")).toBeNull();
    expect(fieldExitHint(south, linked, 167, 52, "down")).toBe("↓ 광장");
    expect(fieldExitHint(south, linked, 167, 52, "up")).toBeNull();
    expect(fieldExitHint(south, linked, 167, 7, "up")).toBeNull();
  });
});

describe("이동 키를 누른 채 맵을 넘을 때 (warpContinuation)", () => {
  const arrival: WarpCell = { x: 42, y: 67, toX: 2, toY: 2, dir: "down" };
  const exit: WarpCell = { x: 2, y: 1, toX: 42, toY: 68, dir: "down" };
  const world = { collision: ["#####", "#...#", "#...#", "#...#", "#####"] };

  it("다음 칸이 일반 길이면 도착 방향과 달라도 누른 방향으로 그대로 간다", () => {
    expect(warpContinuation(world, [], arrival, "up", () => false)).toBe("up");
    expect(warpContinuation(world, [], { ...arrival, dir: "right" }, "up", () => false)).toBe("up");
  });

  it("다음 칸이 되돌아가는 워프면 멈추고 방향을 바꾸지 않는다", () => {
    expect(warpContinuation(world, [exit], arrival, "up", () => false)).toBeNull();
  });

  it("막힌 곳이나 새 문으로 저절로 들어가지 않는다", () => {
    expect(warpContinuation(world, [], { ...arrival, toY: 3 }, "down", () => false)).toBeNull();
    expect(warpContinuation(world, [], arrival, "down", (x, y) => x === 2 && y === 3)).toBeNull();
  });

  it("구멍에 떨어진 뒤에는 걷지 않는다", () => {
    expect(warpContinuation(world, [], { ...arrival, fall: true }, "up", () => false)).toBeNull();
  });
});
