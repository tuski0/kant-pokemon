import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { layoutAll, mapToScene, mergeScenes, parseMap, stepOnGrid, type Dir } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
import { advance, initialWalk, type WalkInput } from "../src/walk.js";

const maps = ["jh-1", "jh-2", "jh-3", "jh-4", "jh-4-cave", "jh-4-up", "jh-4-low", "jh-4-base", "jh-dark-1", "jh-dark-2", "jh-goldenrod", "jh-r33", "jh-5", "jh-5-up", "jh-r28", "jh-5-top", "jh-5-cave-1f", "jh-5-cave-2f", "jh-5-cave-3f", "jh-5-cave-belt", "jh-5-cave-moltres", "jh-town", "jh-union-1f", "jh-union-b1f", "jh-union-b1f-s", "jh-union-b2f", "jh-windpond", "plaza", "tc-1", "tc-town", "tc-2-link-h", "tc-2-link-v", "tc-2", "tc-3-link", "tc-3", "tc-4-link-a", "tc-4-link-h", "tc-4-link-b", "tc-4", "tc-cave-1", "champion-road-1", "champion-road-2", "champion-road-3", "indigo-plateau"].map((id) => parseMap(readFileSync(fileURLToPath(new URL(`../maps/${id}.map`, import.meta.url)), "utf8")));
const layout = layoutAll(maps, "tc-town");
const merged = mergeScenes(maps.map((m) => ({ scene: mapToScene(m), origin: layout.origins.get(m.id)! })));
const world = { collision: buildCollision(merged.scene), heights: merged.scene.heights };
const point = (id: string, x: number, y: number) => {
  const origin = layout.origins.get(id)!;
  return { x: origin.x + x - merged.offset.x, y: origin.y + y - merged.offset.y };
};
const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;
const directions: Dir[] = ["up", "down", "left", "right"];

// 워프: 월드 좌표. 워프 칸에 도착하면 도착 칸으로 옮겨 선다.
const warpMap = new Map<string, { x: number; y: number }>(
  maps.flatMap((m) => m.warps.map((w) => [key(point(m.id, w.x, w.y)), point(w.target, w.to.x, w.to.y)] as const)),
);
type Step = Dir | { warpTo: { x: number; y: number } };

/** 걸음과 워프로 이어진 경로(BFS). 워프 칸으로 걸어 들어가면 그 도착 칸이 다음 걸음의 출발점이다. */
function findRoute(from: { x: number; y: number }, to: { x: number; y: number }): Step[] {
  const queue = [from];
  const previous = new Map<string, { from: string; step: Step } | null>([[key(from), null]]);
  for (let i = 0; i < queue.length && !previous.has(key(to)); i++) {
    const current = queue[i]!;
    for (const dir of directions) {
      let next = stepOnGrid(world.collision, current.x, current.y, dir, world.heights);
      if (!next || previous.has(key(next))) continue;
      previous.set(key(next), { from: key(current), step: dir });
      const dest = warpMap.get(key(next));
      if (dest) {
        if (previous.has(key(dest))) continue;
        previous.set(key(dest), { from: key(next), step: { warpTo: dest } });
        next = dest;
      }
      queue.push(next);
    }
  }
  const result: Step[] = [];
  let at = key(to);
  while (at !== key(from)) {
    const step = previous.get(at);
    if (!step) throw new Error(`걸을 수 있는 경로가 없다: ${key(from)} -> ${key(to)}`);
    result.push(step.step);
    at = step.from;
  }
  return result.reverse();
}

describe("광장과 태초마을의 실제 걷기 로직(동굴 워프 포함)", () => {
  for (const [fromId, from, toId, to] of [
    ["plaza", { x: 11, y: 29 }, "tc-town", { x: 14, y: 0 }],
    ["tc-town", { x: 14, y: 0 }, "plaza", { x: 11, y: 29 }],
    ["tc-town", { x: 0, y: 12 }, "tc-3", { x: 10, y: 31 }],
    ["tc-3", { x: 10, y: 31 }, "tc-town", { x: 0, y: 12 }],
    ["tc-town", { x: 0, y: 12 }, "tc-3", { x: 90, y: 6 }],
    // 동굴 입구(워프) -> 동굴 -> 출구(워프) -> ④, 그리고 반대로
    ["tc-3", { x: 90, y: 7 }, "tc-cave-1", { x: 50, y: 1 }],
    ["tc-cave-1", { x: 50, y: 1 }, "tc-3", { x: 90, y: 7 }],
    ["tc-3", { x: 90, y: 7 }, "tc-4", { x: 19, y: 4 }],
    ["tc-4", { x: 19, y: 4 }, "tc-3", { x: 90, y: 7 }],
    ["tc-3", { x: 90, y: 7 }, "tc-4", { x: 19, y: 17 }],
    ["tc-4", { x: 19, y: 17 }, "tc-3", { x: 90, y: 7 }],
    ["plaza", { x: 20, y: 21 }, "tc-4", { x: 19, y: 17 }],
    ["tc-4", { x: 19, y: 17 }, "plaza", { x: 20, y: 21 }],
    ["tc-town", { x: 0, y: 12 }, "tc-3", { x: 85, y: 11 }],
    ["tc-3", { x: 90, y: 6 }, "tc-town", { x: 0, y: 12 }],
    ...([[15,17], [13,24], [85,23]] as const).flatMap(([x, y]) => [
      ["tc-town", { x: 0, y: 12 }, "tc-3", { x, y: y - 1 }] as const,
      ["tc-town", { x: 0, y: 12 }, "tc-3", { x, y: y + 1 }] as const,
    ]),
  ] as const) {
    it(`${fromId}에서 ${toId}까지 끊김 없이 걷는다`, () => {
      const start = point(fromId, from.x, from.y);
      const end = point(toId, to.x, to.y);
      const route = findRoute(start, end);
      expect(route.length).toBeGreaterThan(20);
      let state = initialWalk(start.x, start.y);
      const released: WalkInput = { dir: null, run: false, bike: false };
      for (const dir of route) {
        if (typeof dir !== "string") {
          state = initialWalk(dir.warpTo.x, dir.warpTo.y);
          continue;
        }
        state = advance(state, world, { ...released, dir }, 120);
        state = advance(state, world, released, 1000);
      }
      expect({ x: state.x, y: state.y, move: state.move }).toEqual({ ...end, move: null });
    });
  }
});

describe("32번도로 동쪽 절벽 아래의 줍기", () => {
  it("도라지시티에서 절벽을 통과하지 않고 슈퍼볼 옆까지 걸어갈 수 있다", () => {
    const route32 = maps.find((m) => m.id === "jh-2")!;
    const ball = route32.pickups.find((p) => p.id === "jh2-great-ball")!;
    const approach = point("jh-2", ball.x - 1, ball.y);
    const target = point("jh-2", ball.x, ball.y);
    expect(findRoute(point("jh-town", 45, 68), approach).length).toBeGreaterThan(30);
    expect(stepOnGrid(world.collision, approach.x, approach.y, "right", world.heights)).toEqual(target);
    const cliffEdge = point("jh-2", 31, 34);
    expect(stepOnGrid(world.collision, cliffEdge.x, cliffEdge.y, "down", world.heights)).toBeNull();
  });
});
