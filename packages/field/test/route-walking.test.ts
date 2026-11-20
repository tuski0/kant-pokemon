import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { layoutWorld, mapToScene, mergeScenes, parseMap, stepOnGrid, type Dir } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
import { advance, initialWalk, type WalkInput } from "../src/walk.js";

const maps = ["plaza", "tc-1", "tc-town", "tc-2-link-h", "tc-2-link-v", "tc-2", "tc-3-link", "tc-3", "tc-4-link-a", "tc-4-link-h", "tc-4-link-b", "tc-4"].map((id) => parseMap(readFileSync(fileURLToPath(new URL(`../maps/${id}.map`, import.meta.url)), "utf8")));
const layout = layoutWorld(maps);
const merged = mergeScenes(maps.map((m) => ({ scene: mapToScene(m), origin: layout.origins.get(m.id)! })));
const world = { collision: buildCollision(merged.scene), heights: merged.scene.heights };
const point = (id: string, x: number, y: number) => {
  const origin = layout.origins.get(id)!;
  return { x: origin.x + x - merged.offset.x, y: origin.y + y - merged.offset.y };
};
const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;
const directions: Dir[] = ["up", "down", "left", "right"];

function findRoute(from: { x: number; y: number }, to: { x: number; y: number }): Dir[] {
  const queue = [from];
  const previous = new Map<string, { from: string; dir: Dir } | null>([[key(from), null]]);
  for (let i = 0; i < queue.length && !previous.has(key(to)); i++) {
    const current = queue[i]!;
    for (const dir of directions) {
      const next = stepOnGrid(world.collision, current.x, current.y, dir, world.heights);
      if (!next || previous.has(key(next))) continue;
      previous.set(key(next), { from: key(current), dir });
      queue.push(next);
    }
  }
  const result: Dir[] = [];
  let at = key(to);
  while (at !== key(from)) {
    const step = previous.get(at);
    if (!step) throw new Error(`걸을 수 있는 경로가 없다: ${key(from)} -> ${key(to)}`);
    result.push(step.dir);
    at = step.from;
  }
  return result.reverse();
}

describe("광장과 태초마을의 실제 걷기 로직", () => {
  for (const [fromId, from, toId, to] of [
    ["plaza", { x: 11, y: 29 }, "tc-town", { x: 14, y: 0 }],
    ["tc-town", { x: 14, y: 0 }, "plaza", { x: 11, y: 29 }],
    ["tc-town", { x: 0, y: 12 }, "tc-3", { x: 10, y: 31 }],
    ["tc-3", { x: 10, y: 31 }, "tc-town", { x: 0, y: 12 }],
    ["tc-town", { x: 0, y: 12 }, "tc-3", { x: 90, y: 6 }],
    ["tc-3", { x: 90, y: 6 }, "tc-4", { x: 19, y: 4 }],
    ["tc-4", { x: 19, y: 4 }, "tc-3", { x: 90, y: 6 }],
    ["tc-3", { x: 90, y: 6 }, "tc-4", { x: 19, y: 17 }],
    ["tc-4", { x: 19, y: 17 }, "tc-3", { x: 90, y: 6 }],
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
        state = advance(state, world, { ...released, dir }, 120);
        state = advance(state, world, released, 1000);
      }
      expect({ x: state.x, y: state.y, move: state.move }).toEqual({ ...end, move: null });
    });
  }
});
