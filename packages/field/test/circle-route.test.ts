import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { layoutAll, mapToScene, mergeScenes, parseMap, stepOnGrid, type Dir } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
import { advance, initialWalk, type WalkInput } from "../src/walk.js";

const maps = ["jh-1", "jh-2", "jh-3", "jh-4", "jh-4-cave", "jh-4-up", "jh-4-low", "jh-4-base", "jh-dark-1", "jh-dark-2", "jh-goldenrod", "jh-r33", "jh-r35", "jh-5", "jh-5-up", "jh-r28", "jh-5-top", "jh-5-cave-1f", "jh-5-cave-2f", "jh-5-cave-3f", "jh-5-cave-belt", "jh-5-cave-moltres", "jh-town", "jh-union-1f", "jh-union-b1f", "jh-union-b1f-s", "jh-union-b2f", "jh-windpond", "jh-windpond-trail", "plaza", "tc-1", "tc-town", "tc-2-link-h", "tc-2-link-v", "tc-2", "tc-3-link", "tc-3", "tc-4-link-a", "tc-4-link-h", "tc-4-link-b", "tc-4", "tc-cave-1", "champion-road-1", "champion-road-2", "champion-road-3", "indigo-plateau"].map((id) => parseMap(readFileSync(fileURLToPath(new URL(`../maps/${id}.map`, import.meta.url)), "utf8")));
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


// 큰 원: 광장 -> 태초마을 -> 산기슭 -> 28번도로 -> 은빛산 -> 42번도로 -> 알프 -> 32번도로 -> 도라지 -> 31번도로 -> 광장
const RING: [string, { x: number; y: number }][] = [
  ["plaza", { x: 11, y: 29 }],
  ["tc-town", { x: 14, y: 0 }],
  ["tc-3", { x: 10, y: 31 }],
  ["jh-r28", { x: 5, y: 15 }],
  ["jh-r28", { x: 53, y: 14 }],
  ["jh-5", { x: 5, y: 36 }],
  ["jh-4", { x: 10, y: 12 }],
  ["jh-3", { x: 19, y: 12 }],
  ["jh-2", { x: 25, y: 6 }],
  ["jh-town", { x: 40, y: 44 }],
  ["jh-1", { x: 62, y: 14 }],
  ["plaza", { x: 11, y: 29 }],
];

describe("큰 원을 걸어서 한 바퀴 돈다(28번도로가 원을 닫는다)", () => {
  for (let i = 0; i + 1 < RING.length; i++) {
    const [fromId, from] = RING[i]!;
    const [toId, to] = RING[i + 1]!;
    it(`${fromId} (${from.x},${from.y}) -> ${toId} (${to.x},${to.y})`, () => {
      const start = point(fromId, from.x, from.y);
      const end = point(toId, to.x, to.y);
      const route = findRoute(start, end);
      expect(route.length).toBeGreaterThan(0);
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
  it("태초 ③과 28번도로는 통과한 방향으로 한 칸 더 가도 되돌아가지 않는다", () => {
    const foothill = maps.find(m => m.id === "tc-3")!;
    const route = maps.find(m => m.id === "jh-r28")!;
    const a = foothill.warps.filter(w => w.target === route.id);
    const b = route.warps.filter(w => w.target === foothill.id);
    expect(a).toHaveLength(2);
    expect(b).toHaveLength(3);
    for (const [warps, target, dir, dx] of [[a,route,"right",1],[b,foothill,"left",-1]] as const) {
      const grid = buildCollision(mapToScene(target));
      for (const w of warps) {
        expect(w.dir).toBe(dir);
        const next = stepOnGrid(grid, w.to.x, w.to.y, dir);
        expect(next).toEqual({ x: w.to.x + dx, y: w.to.y });
        expect(target.warps.some(t => t.x === next?.x && t.y === next?.y)).toBe(false);
      }
    }
  });
  it("반대로도 닫힌 원이다: 28번도로 서쪽 끝 <-> 산기슭, 동쪽 끝 <-> 은빛산 아래", () => {
    for (const [a, b] of [
      [point("jh-r28", 1, 12), point("tc-3", 11, 17)],
      [point("tc-3", 11, 17), point("jh-r28", 1, 12)],
      [point("jh-r28", 53, 13), point("jh-5", 2, 34)],
      [point("jh-5", 2, 34), point("jh-r28", 53, 13)],
    ] as const) expect(findRoute(a, b).length).toBeGreaterThan(0);
  });
});
