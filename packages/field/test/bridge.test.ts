import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { advance, initialWalk, renderLayer } from "../src/walk.js";
import { bridgeCellAt, bridgeLayerOf, mapToScene, parseMap, stepOnBridge, validateMap, type Dir, type Layer } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

const testMap = () => parseMap(readFileSync(fileURLToPath(new URL("../maps/_bridge-test.map", import.meta.url)), "utf8"));
const map = testMap();
const col = buildCollision(mapToScene(map));
const bridges = map.bridges;

/** 방향을 차례로 눌러 한 칸씩 걷는다. 중간에 막히면 null. */
function walkPath(x: number, y: number, layer: Layer, dirs: Dir[]) {
  const trail: { x: number; y: number; layer: Layer }[] = [];
  for (const d of dirs) {
    const n = stepOnBridge(col, x, y, layer, d, undefined, false, bridges);
    if (!n) return { trail, blockedAt: { x, y, layer, dir: d } };
    ({ x, y, layer } = n);
    trail.push({ x, y, layer });
  }
  return { trail, blockedAt: null };
}

describe("다리 지도 형식", () => {
  it("시험 지도가 검증을 통과하고 다리 둘을 읽는다", () => {
    expect(validateMap(map).filter((e) => !e.includes("연결·출구가 아니다"))).toEqual([]);
    expect(bridges).toEqual([
      { axis: "h", x1: 4, y1: 3, x2: 7, y2: 3 },
      { axis: "v", x1: 10, y1: 2, x2: 10, y2: 8 },
    ]);
  });
  it("끝 칸은 널빤지 바닥이 되고 가운데 칸은 원래 바닥(물·길)이 남는다", () => {
    const scene = mapToScene(map);
    expect(scene.ground[3]![4]).toBe("bridgeBoardsH");
    expect(scene.ground[3]![7]).toBe("bridgeBoardsH");
    expect(scene.ground[2]![10]).toBe("bridgeBoardsV");
    expect(col[3]![5]).toBe("~"); // 가운데 칸 밑은 물
    expect(bridgeCellAt(bridges, 4, 3)?.kind).toBe("end");
    expect(bridgeCellAt(bridges, 5, 3)?.kind).toBe("deck");
    expect(bridgeCellAt(bridges, 3, 3)).toBeNull();
  });
  it("잘못된 다리는 오류를 낸다", () => {
    const bad = (extra: string) => validateMap(parseMap(readFileSync(fileURLToPath(new URL("../maps/_bridge-test.map", import.meta.url)), "utf8").replace("bridge: h 4,3-7,3", extra))).join("\n");
    expect(bad("bridge: h 4,3-5,3")).toContain("3칸 이상");
    expect(bad("bridge: h 4,3-7,4")).toContain("한 줄");
    expect(bad("bridge: h 4,3-7,3\nbridge: v 5,2-5,4")).toContain("겹친다");
    expect(bad("bridge: h 1,3-5,3")).toContain("끝 칸 바깥 칸"); // 왼쪽 바깥 (0,3) 은 울타리
  });
  it("다리가 없는 지도는 예전과 같다", () => {
    expect(stepOnBridge(col, 2, 5, 0, "right", undefined, false, [])).toEqual({ x: 3, y: 5, layer: 0 });
    expect(stepOnBridge(col, 2, 5, 0, "up", undefined, false, undefined)).toEqual({ x: 2, y: 4, layer: 0 });
  });
});

describe("다리 위(1층)", () => {
  it("끝 칸에서 다리 방향으로 들어서면 위층이고, 건너편 끝 칸에서 땅으로 내려선다", () => {
    const r = walkPath(3, 3, 0, ["right", "right", "right", "right", "right", "right"]);
    expect(r.blockedAt).toBeNull();
    expect(r.trail.map((t) => `${t.x}:${t.layer}`)).toEqual(["4:0", "5:1", "6:1", "7:0", "8:0", "9:0"]);
  });
  it("위층에서는 옆(난간)으로 못 나간다", () => {
    expect(walkPath(4, 3, 0, ["right", "up"]).blockedAt).toMatchObject({ x: 5, y: 3, layer: 1, dir: "up" });
    expect(walkPath(4, 3, 0, ["right", "down"]).blockedAt).toMatchObject({ x: 5, y: 3, dir: "down" });
  });
  it("위층에서 돌아서 같은 끝 칸으로 나올 수 있다", () => {
    const r = walkPath(4, 3, 0, ["right", "left"]);
    expect(r.trail.map((t) => `${t.x}:${t.layer}`)).toEqual(["5:1", "4:0"]);
  });
  it("세로 다리도 같다", () => {
    const r = walkPath(10, 1, 0, ["down", "down", "down", "down", "down", "down", "down", "down"]);
    expect(r.blockedAt).toBeNull();
    expect(r.trail.map((t) => `${t.y}:${t.layer}`)).toEqual(["2:0", "3:1", "4:1", "5:1", "6:1", "7:1", "8:0", "9:0"]);
  });
  it("가운데 칸에 다른 플레이어가 서 있으면('#') 못 들어선다", () => {
    const blocked = col.map((r, y) => (y === 3 ? r.slice(0, 6) + "#" + r.slice(7) : r));
    expect(stepOnBridge(blocked, 5, 3, 1, "right", undefined, false, bridges)).toBeNull();
    expect(stepOnBridge(col, 5, 3, 1, "right", undefined, false, bridges)).toEqual({ x: 6, y: 3, layer: 1 });
  });
});

describe("다리 아래(0층)", () => {
  it("가로 길이 세로 다리 밑을 지나간다(옆에서 들어서면 아래층)", () => {
    const r = walkPath(9, 5, 0, ["right", "right"]);
    expect(r.trail).toEqual([{ x: 10, y: 5, layer: 0 }, { x: 11, y: 5, layer: 0 }]);
  });
  it("아래층에서는 다리 방향으로 못 간다(기둥)", () => {
    expect(walkPath(9, 5, 0, ["right", "up"]).blockedAt).toMatchObject({ x: 10, y: 5, layer: 0, dir: "up" });
  });
  it("위층과 아래층이 같은 칸 (10,5) 에서 서로 다른 길을 막는다", () => {
    expect(stepOnBridge(col, 10, 5, 1, "right", undefined, false, bridges)).toBeNull(); // 위: 난간
    expect(stepOnBridge(col, 10, 5, 0, "right", undefined, false, bridges)).toEqual({ x: 11, y: 5, layer: 0 }); // 아래: 지나감
    expect(stepOnBridge(col, 10, 5, 1, "down", undefined, false, bridges)).toEqual({ x: 10, y: 6, layer: 1 });
    expect(stepOnBridge(col, 10, 5, 0, "down", undefined, false, bridges)).toBeNull();
  });
  it("밑이 물이면 걸어서는 못 지난다(파도타기면 지난다)", () => {
    expect(stepOnBridge(col, 5, 2, 0, "down", undefined, false, bridges)).toBeNull(); // 옆에서 들어서면 아래층: 밑이 물이라 걸어서는 못 간다
    expect(stepOnBridge(col, 5, 2, 0, "down", undefined, true, bridges)).toEqual({ x: 5, y: 3, layer: 0 }); // 파도타기면 다리 밑을 지난다
  });
});

describe("advance 로 걷기(층 상태·그림 층)", () => {
  it("층이 걸음마다 바뀌고 renderLayer 는 걸음 절반을 넘기면 도착 층이다", () => {
    let st = initialWalk(3, 3, "right");
    const world = { collision: col, bridges };
    const input = { dir: "right" as const, run: false, bike: false };
    st = advance(st, world, input, 1); // 4 로 가는 걸음 시작
    expect(st.move?.toX).toBe(4);
    st = advance(st, world, input, 230); // (4,3) 도착, 다음 걸음 시작
    expect(st).toMatchObject({ x: 4, layer: 0 });
    st = advance(st, world, input, 230); // (5,3) 도착: 위층
    expect(st).toMatchObject({ x: 5, layer: 1 });
    expect(renderLayer(st)).toBe(1);
    st = advance(st, world, input, 1);
    expect(renderLayer(st)).toBe(1);
    st = advance(st, world, input, 230); // (6,3)
    st = advance(st, world, input, 112); // (7,3) 로 가는 걸음의 절반 넘김
    expect(st.move?.toX).toBe(7);
    expect(st.layer).toBe(1);
    expect(renderLayer(st)).toBe(0); // 도착 층(땅)으로 그린다
  });
  it("다리 없는 월드의 걸음 상태는 층 0 이다", () => {
    let st = initialWalk(2, 5, "right");
    st = advance(st, { collision: col }, { dir: "right", run: false, bike: false }, 230);
    expect(st.layer ?? 0).toBe(0);
  });
});

describe("다른 플레이어의 층 추정", () => {
  it("가운데 칸에서 다리 방향으로 걸어 들어왔으면 위층, 옆에서 왔으면 아래층", () => {
    expect(bridgeLayerOf(bridges, 5, 3, "right")).toBe(1);
    expect(bridgeLayerOf(bridges, 10, 5, "right")).toBe(0);
    expect(bridgeLayerOf(bridges, 10, 5, "down")).toBe(1);
    expect(bridgeLayerOf(bridges, 4, 3, "right")).toBe(0); // 끝 칸은 땅
    expect(bridgeLayerOf(bridges, 2, 5, "right")).toBe(0);
  });
});
