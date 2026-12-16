import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { layoutAll, mapToScene, mergeScenes, parseMap, stepOnGrid, type Dir } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

const directory = new URL("../maps/", import.meta.url);
const maps = readdirSync(directory)
  .filter((name) => name.endsWith(".map") && !name.startsWith("_"))
  .sort()
  .map((name) => parseMap(readFileSync(fileURLToPath(new URL(name, directory)), "utf8")));
const layout = layoutAll(maps, "tc-town");
const merged = mergeScenes(maps.map((m) => ({ scene: mapToScene(m), origin: layout.origins.get(m.id)! })));
const grid = buildCollision(merged.scene);
const movement = {
  v: { dx: 0, dy: 1, dir: "down", reverse: "up" },
  "<": { dx: -1, dy: 0, dir: "left", reverse: "right" },
  ">": { dx: 1, dy: 0, dir: "right", reverse: "left" },
} as const satisfies Record<string, { dx: number; dy: number; dir: Dir; reverse: Dir }>;
type Ledge = keyof typeof movement;

describe("전체 필드 지도의 단방향 턱", () => {
  for (const map of maps) {
    const origin = layout.origins.get(map.id)!;
    const startX = origin.x - merged.offset.x;
    const startY = origin.y - merged.offset.y;
    const ledges: { x: number; y: number; tile: Ledge }[] = [];
    for (let y = startY; y < startY + map.rows.length; y++) {
      for (let x = startX; x < startX + map.rows[0]!.length; x++) {
        const tile = grid[y]?.[x];
        if (tile && Object.hasOwn(movement, tile)) ledges.push({ x, y, tile: tile as Ledge });
      }
    }
    if (!ledges.length) continue;
    it(`${map.id}: 그림에 지정된 턱 ${ledges.length}칸은 정방향에서만 두 칸을 이동한다`, () => {
      for (const { x, y, tile } of ledges) {
        const { dx, dy, dir, reverse } = movement[tile];
        const msg = `${map.id} (${x - startX},${y - startY}) ${tile}`;
        expect(stepOnGrid(grid, x - dx, y - dy, dir, merged.scene.heights), msg).toMatchObject({ x: x + dx, y: y + dy });
        expect(stepOnGrid(grid, x + dx, y + dy, reverse, merged.scene.heights), msg).toBeNull();
      }
    });
  }
});
