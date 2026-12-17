import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap, validateWorld, layoutWorld, mapToScene, stepOnGrid, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const load = (id: string): GridMap => parseMap(readFileSync(join(mapsDir, `${id}.map`), "utf8"));
const ids = ["jh-1", "jh-2", "jh-3", "jh-4", "jh-4-cave", "jh-4-up", "jh-4-low", "jh-4-base", "jh-dark-1", "jh-dark-2", "jh-goldenrod", "jh-r33", "jh-r35", "jh-5", "jh-5-up", "jh-r28", "jh-5-top", "jh-5-cave-1f", "jh-5-cave-2f", "jh-5-cave-3f", "jh-5-cave-belt", "jh-5-cave-moltres", "jh-town", "jh-union-1f", "jh-union-b1f", "jh-union-b1f-s", "jh-union-b2f", "jh-windpond", "jh-windpond-trail", "plaza", "tc-1", "tc-town", "tc-2-link-h", "tc-2-link-v", "tc-2", "tc-3-link", "tc-3", "tc-4-link-a", "tc-4-link-h", "tc-4-link-b", "tc-4", "tc-5", "tc-5-cave-1w", "tc-5-cave-1e", "tc-5-cave-b1", "tc-5-cave-b2", "tc-5-cave-b3", "tc-5-cave-b4", "tc-cave-1", "champion-road-1", "champion-road-2", "champion-road-3", "indigo-plateau"];
const maps = ids.map(load);

describe("태초 지역 ②·③ 지도", () => {
  it("각 지도 검증을 통과한다", () => {
    for (const m of maps) expect(validateMap(m), m.id).toEqual([]);
  });
  it("지도 사이 연결 짝과 월드 배치가 맞다", () => {
    expect(validateWorld(maps)).toEqual([]);
  });
  it("게이트 입구는 2칸 폭이고 두 칸 모두 걸어 지나간다", () => {
    const gates = maps.flatMap((m) => m.buildings.filter((b) => b.id.startsWith("routeGate") && b.id !== "routeGateDoor").map((b) => ({ m, b })));
    expect(gates.length).toBe(5);
    for (const { m, b } of gates) {
      const col = buildCollision(mapToScene(m));
      const [x0, x1] = [b.x + 2, b.x + 3];
      for (const x of [x0, x1]) {
        for (let y = b.y; y < b.y + 3; y++) expect(stepOnGrid(col, x, y, "down"), `${m.id} ${b.id} x${x} y${y}`).toEqual({ x, y: y + 1 });
      }
      expect(stepOnGrid(col, x0, b.y + 1, "right")).toEqual({ x: x1, y: b.y + 1 });
      expect(stepOnGrid(col, x0, b.y + 1, "left")).toBeNull();
      expect(stepOnGrid(col, x1, b.y + 1, "right")).toBeNull();
    }
  });
  it("태초마을 서쪽 → ② → ③ 으로 이어진다", () => {
    const town = load("tc-town");
    const tc2 = load("tc-2");
    const tc3 = load("tc-3");
    expect(town.connects.some((c) => c.dir === "left" && c.target === "tc-2-link-h")).toBe(true);
    expect(tc2.connects.map((c) => c.target).sort()).toEqual(["tc-2-link-v", "tc-3-link"]);
    expect(tc3.connects.map((c) => c.target).sort()).toEqual(["tc-3-link"]); // 동굴 입구는 워프
    expect([...new Set(tc3.warps.map((w) => w.target))]).toEqual(["tc-cave-1", "jh-r28"]);
    const lay = layoutWorld(maps) as unknown as Map<string, { x: number; y: number }> | Record<string, { x: number; y: number }>;
    expect(lay).toBeTruthy();
  });
  it("각 지도에 풀숲과 표지판이 있다", () => {
    for (const id of ["tc-2", "tc-3"]) {
      const m = load(id);
      expect(m.rows.join("")).toContain(",");
      expect(m.signs.length).toBeGreaterThan(0);
    }
  });
});
