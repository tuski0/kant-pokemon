import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mapToScene, parseMap, stepOnGrid, type Dir } from "../src/gridmap.js";
import { rockClimbMove } from "../src/rockclimb.js";
import { buildCollision } from "../src/town.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const dirs: Dir[] = ["up", "down", "left", "right"];

/** 지도 하나 안에서 시작 칸에서 걸어(+ 암벽오르기로) 닿는 칸. 워프는 따라가지 않는다. */
function reachable(id: string, climb: boolean): { cells: Set<string>; pickups: { id: string; x: number; y: number }[] } {
  const m = parseMap(readFileSync(join(mapsDir, `${id}.map`), "utf8"));
  const scene = mapToScene(m);
  const col = buildCollision(scene);
  const walkable = (x: number, y: number) => ".g".includes(col[y]?.[x] ?? "#");
  // 시작 칸과, 다른 지도의 워프가 이 지도 안으로 내려 주는 칸(입구)에서 출발한다
  const starts = [{ x: m.start.x, y: m.start.y }];
  for (const f of readdirSync(mapsDir).filter((n) => n.endsWith(".map"))) {
    const o = parseMap(readFileSync(join(mapsDir, f), "utf8"));
    for (const w of o.warps) if (w.target === id) starts.push({ x: w.to.x, y: w.to.y });
  }
  const seen = new Set<string>(starts.map((p) => `${p.x},${p.y}`));
  const queue = [...starts];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i]!;
    const push = (x: number, y: number) => {
      if (!seen.has(`${x},${y}`)) {
        seen.add(`${x},${y}`);
        queue.push({ x, y });
      }
    };
    for (const d of dirs) {
      const n = stepOnGrid(col, c.x, c.y, d, scene.heights);
      if (n) push(n.x, n.y);
      if (climb) {
        const mv = rockClimbMove(m.rockClimbs, walkable, { x: c.x, y: c.y, facing: d });
        if (mv) push(mv.toX, mv.toY);
      }
    }
  }
  return { cells: seen, pickups: m.pickups };
}

describe("몰타르산 아래층(jh-4-low): 암벽오르기", () => {
  it("암벽오르기 없이는 못 닿는 칸이 있고, 암벽오르기로 가면 줍기 아이템이 모두 닿는다", () => {
    const without = reachable("jh-4-low", false);
    const withClimb = reachable("jh-4-low", true);
    // 대각선 돌계단(난간 있는 비탈)을 걸어서 오르내릴 수 있게 열었으므로(2026-12-14) 줍기 아이템 중에는 암벽오르기 전용이 없을 수 있다. 암벽 위 칸이 있다는 것만 본다.
    const onlyCells = [...withClimb.cells].filter((c) => !without.cells.has(c));
    expect(onlyCells.length).toBeGreaterThan(0);
    for (const p of withClimb.pickups) expect(withClimb.cells.has(`${p.x},${p.y}`), `${p.id} (${p.x},${p.y})`).toBe(true);
  });
});
