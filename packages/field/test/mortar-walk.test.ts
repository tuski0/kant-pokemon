import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mapToScene, parseMap, stepOnGrid, type Dir, type Pt } from "../src/gridmap.js";
import { rockClimbMove } from "../src/rockclimb.js";
import { buildCollision } from "../src/town.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const dirs: Dir[] = ["up", "down", "left", "right"];
const load = (id: string) => {
  const m = parseMap(readFileSync(join(mapsDir, `${id}.map`), "utf8"));
  const scene = mapToScene(m);
  return { m, scene, col: buildCollision(scene) };
};

/** 시작 칸·다른 지도 워프 도착 칸에서 걸어(+파도타기·암벽오르기) 닿는 칸. */
function reach(id: string): Set<string> {
  const { m, scene, col } = load(id);
  const walkable = (x: number, y: number) => ".g".includes(col[y]?.[x] ?? "#");
  const starts: Pt[] = [{ x: m.start.x, y: m.start.y }];
  for (const f of readdirSync(mapsDir).filter((n) => n.endsWith(".map"))) {
    const o = parseMap(readFileSync(join(mapsDir, f), "utf8"));
    for (const w of o.warps) if (w.target === id) starts.push({ x: w.to.x, y: w.to.y });
  }
  const seen = new Set(starts.map((p) => `${p.x},${p.y}`));
  const q = [...starts];
  for (let i = 0; i < q.length; i++) {
    const c = q[i]!;
    const push = (x: number, y: number) => { if (!seen.has(`${x},${y}`)) { seen.add(`${x},${y}`); q.push({ x, y }); } };
    for (const d of dirs) {
      const n = stepOnGrid(col, c.x, c.y, d, scene.heights, true);
      if (n) push(n.x, n.y);
      const mv = rockClimbMove(m.rockClimbs, walkable, { x: c.x, y: c.y, facing: d });
      if (mv) push(mv.toX, mv.toY);
    }
  }
  return seen;
}

describe("몰타르산 4장: 원작에서 닿는 아이템·출구에 모두 닿는다", () => {
  it("아래층의 배경 석순은 막고 지하로 이어지는 통로는 보존한다", () => {
    const { col } = load("jh-4-low");
    expect(col[32]![13]).toBe("#");
    expect(col[57]![67]).toBe("#");
    expect(stepOnGrid(col, 50, 43, "down")).toEqual({ x: 50, y: 44 });
  });
  for (const id of ["jh-4-cave", "jh-4-up", "jh-4-low", "jh-4-base"]) {
    it(`${id}: 줍기·워프 칸이 모두 닿는다`, () => {
      const seen = reach(id);
      const { m } = load(id);
      for (const p of m.pickups) expect(seen.has(`${p.x},${p.y}`), `${id} 줍기 ${p.id} (${p.x},${p.y})`).toBe(true);
      for (const w of m.warps) expect(seen.has(`${w.x},${w.y}`), `${id} 워프 (${w.x},${w.y})`).toBe(true);
    });
  }
});

describe("몰타르산 아래층: 대각선 돌계단(원작 난간 있는 비탈)은 양 끝 바닥을 잇는다", () => {
  const { col } = load("jh-4-low");
  /** 한 칸씩 이어 걸을 수 있는 칸 목록(첫 칸에서 출발해 앞 칸에서 다음 칸으로 한 걸음). */
  const walkPath = (cells: [number, number][]) => {
    for (let i = 0; i + 1 < cells.length; i++) {
      const [x, y] = cells[i]!;
      const [nx, ny] = cells[i + 1]!;
      const d = dirs.find((dd) => { const n = stepOnGrid(col, x, y, dd); return n?.x === nx && n?.y === ny; });
      expect(d, `(${x},${y}) → (${nx},${ny})`).toBeTruthy();
    }
  };
  it("서남쪽 낮은 길 왼쪽 방(10~12,61~64) ↔ 아래 가로 길(15,63) — 사용자가 F2 로 본 곳", () => {
    walkPath([[12, 63], [13, 63], [14, 63], [15, 63]]);
    walkPath([[12, 64], [13, 64], [14, 64], [15, 64]]);
  });
  it("오른쪽 위 비탈: 왼쪽 방(57,22) → 오른쪽 띠(61,21)", () => {
    walkPath([[57, 22], [58, 22], [58, 21], [59, 21], [60, 21], [61, 21]]);
  });
  it("오른쪽 아래 비탈: 왼쪽 방(55,31) → 오른쪽 띠(61,29)", () => {
    walkPath([[55, 31], [56, 31], [57, 31], [57, 30], [58, 30], [59, 30], [59, 29], [60, 29], [61, 29]]);
  });
  it("가운데 왼쪽 비탈: 위 바닥(22,42) → 오른쪽 바닥(26,44)", () => {
    walkPath([[22, 42], [23, 42], [23, 43], [24, 43], [24, 44], [25, 44], [26, 44]]);
  });
  it("가운데 오른쪽 비탈: 왼쪽 바닥(44,42) → 오른쪽 띠(47,43)", () => {
    walkPath([[44, 42], [45, 42], [45, 43], [46, 43], [47, 43]]);
  });
});
