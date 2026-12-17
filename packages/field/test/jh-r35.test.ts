import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { boardSurfStep, buildCollision, initialWalk, mapToScene, parseMap, resumeFieldCell, stepOnGrid, validateMap, type GridMap } from "../src/index.js";

const load = (id: string) => parseMap(readFileSync(fileURLToPath(new URL(`../maps/${id}.map`, import.meta.url)), "utf8"));
const city = load("jh-goldenrod");
const road = load("jh-r35");
const col = buildCollision(mapToScene(road));
const cityCol = buildCollision(mapToScene(city));
const resume = (map: GridMap, grid: string[], x: number, y: number) =>
  resumeFieldCell(grid, { x, y }, { occupied: (p) => map.warps.some(w => p.x === w.x && p.y === w.y) });

describe("금빛 북문과 35번도로", () => {
  it.each([0, 1, 2])("세로 통로 %i: 워프·재접속 모두 문턱이 아닌 안쪽 칸, 같은 방향으로 계속 걷는다", (lane) => {
    const x = 16 + lane, gx = 57 + lane;
    expect(city.warps).toContainEqual({ x: gx, y: 6, to: { x, y: 28 }, target: road.id, dir: "up", via: "gateNorth" });
    expect(road.warps).toContainEqual({ x, y: 29, to: { x: gx, y: 7 }, target: city.id, dir: "down", via: "gateNorth" });
    expect(resume(road, col, x, 29)).toEqual({ x, y: 28 });
    expect(resume(city, cityCol, gx, 6)).toEqual({ x: gx, y: 7 });
    expect(stepOnGrid(cityCol, gx, 7, "down")).toEqual({ x: gx, y: 8 });
    expect(stepOnGrid(col, x, 28, "up")).toEqual({ x, y: 27 });
  });

  it("낚시터는 걸어서 들어가지 못하며 파도타기와 하차는 된다", () => {
    const water = { x: 8, y: 18 };
    expect(road.surf).toBe(true);
    expect(stepOnGrid(col, 8, 19, "up")).toBeNull();
    expect(boardSurfStep(initialWalk(8, 19, "up"), { collision: col }, water)?.move).toMatchObject({ toX: 8, toY: 18 });
    expect(stepOnGrid(col, 8, 18, "down", undefined, true)).toEqual({ x: 8, y: 19 });
  });

  it("동쪽 여섯 칸은 남쪽으로만 뛰고, 나무·울타리·표지판·문 옆은 막혀 있다", () => {
    for (let x = 24; x <= 29; x++) {
      expect(stepOnGrid(col, x, 14, "down")).toEqual({ x, y: 16 });
      expect(stepOnGrid(col, x, 16, "up")).toBeNull();
    }
    for (const sign of road.signs) expect(col[sign.y]![sign.x]).toBe("#");
    expect(stepOnGrid(col, 19, 10, "right")).toBeNull();
    expect(stepOnGrid(col, 15, 16, "left")).toBeNull();
    expect(stepOnGrid(col, 16, 28, "left")).toBeNull();
    expect(stepOnGrid(col, 18, 28, "right")).toBeNull();
  });

  it("두 트레이너와 보상을 피해도 모든 육지·풀숲을 왕복하고, 야생 없이 북쪽 쉼터와 연못을 걷는다", () => {
    expect(validateMap(road)).toEqual([]);
    expect(road.section).toBe("26");
    const key = ({ x, y }: { x: number; y: number }) => `${x},${y}`;
    const blocked = new Set([...road.berries, ...road.warps, ...road.trainers, ...road.pickups].map(key));
    const cells = col.flatMap((row, y) => [...row].flatMap((c, x) =>
      ".g".includes(c) && !blocked.has(key({ x, y })) ? [{ x, y }] : []));
    const links = cells.flatMap(p => (["left", "right", "up", "down"] as const).flatMap(dir => {
      const next = stepOnGrid(col, p.x, p.y, dir);
      return next && !blocked.has(key(next)) ? [{ a: key(p), b: key(next), grass: col[next.y]![next.x] === "g" }] : [];
    }));
    function reach(backwards = false, dry = false) {
      const graph = new Map<string, string[]>();
      for (const { a, b, grass } of links) {
        if (dry && grass) continue;
        const [from, to] = backwards ? [b, a] as const : [a, b] as const;
        if (!graph.has(from)) graph.set(from, []);
        graph.get(from)!.push(to);
      }
      const seen = new Set(["17,28"]);
      for (const id of seen) for (const next of graph.get(id) ?? []) seen.add(next);
      return seen;
    }
    const all = new Set(cells.map(key));
    expect(reach()).toEqual(all);
    expect(reach(true)).toEqual(all);
    const safe = reach(false, true);
    for (const p of ["8,19", "16,4", "22,6", "20,21", "20,4", "17,4", "9,5"]) expect(safe.has(p), p).toBe(true);
    expect(road.start).toEqual({ x: 17, y: 24 });
    expect(road.pin).toEqual({ x: 144, y: 140 });
    expect(road.trainers.map(t => [t.id, t.talkOnly])).toEqual([["jh-r35-angler", true], ["jh-r35-naturalist", true]]);
    expect(road.pickups).toEqual([{ id: "r35-meadow-supply", x: 29, y: 8, item: "great-ball", qty: 3 }]);
    expect(all.has("29,9")).toBe(true); // 보상을 바라볼 수 있다.
    expect(safe.has("29,9")).toBe(false); // 관찰길 풀숲을 한 번 이상 지나야 한다.
    for (const [x, y] of [[13, 5], [7, 4], [20, 3]]) expect(col[y!]![x!]).toBe("#"); // 분수, 양쪽 벤치
    expect(road.connects).toEqual([]);
    expect(road.warps.every(w => w.target === "jh-goldenrod")).toBe(true); // 아직 공원·36번도로 출구 없음
    for (const p of ["25,9", "25,19"]) expect(all.has(p) && !safe.has(p), p).toBe(true);
  });
});
