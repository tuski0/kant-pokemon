import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap, mapToScene, stepOnGrid, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const load = (id: string): GridMap => parseMap(readFileSync(join(mapsDir, `${id}.map`), "utf8"));
const ids = ["champion-road-1", "champion-road-2", "champion-road-3"];
const [f1, f2, f3] = ids.map(load) as [GridMap, GridMap, GridMap];
const plaza = load("plaza");
const byId = (id: string) => ({ "champion-road-1": f1, "champion-road-2": f2, "champion-road-3": f3, plaza })[id]!;
const col = new Map(["champion-road-1", "champion-road-2", "champion-road-3", "plaza"].map((id) => [id, buildCollision(mapToScene(byId(id)))]));
const walkable = (id: string, x: number, y: number) => {
  const c = col.get(id)?.[y]?.[x];
  return !!c && c !== "#" && c !== "~";
};
const adjacent = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
const warpAt = (id: string, x: number, y: number) => byId(id).warps.find((w) => w.x === x && w.y === y);

/** 걸음과 워프로 갈 수 있는 칸(지도 id:x,y). banBoulders 면 큰 바위 칸을 막힌 칸으로 본다. */
function reach(from: { id: string; x: number; y: number }, banBoulders = false, banRocks = false): Set<string> {
  const key = (id: string, x: number, y: number) => `${id}:${x},${y}`;
  const seen = new Set([key(from.id, from.x, from.y)]);
  const stack = [from];
  const boulder = new Set(ids.flatMap((id) => byId(id).boulders.map((b) => key(id, b.x, b.y))));
  const rocks = new Set(ids.flatMap((id) => byId(id).rocks.map((r) => key(id, r.x, r.y))));
  while (stack.length) {
    const { id, x, y } = stack.pop()!;
    const w = warpAt(id, x, y);
    if (w && col.has(w.target)) {
      const k = key(w.target, w.to.x, w.to.y);
      if (!seen.has(k)) { seen.add(k); stack.push({ id: w.target, x: w.to.x, y: w.to.y }); }
    }
    for (const dir of ["right", "left", "down", "up"] as const) {
      const next = stepOnGrid(col.get(id)!, x, y, dir);
      if (!next) continue;
      const { x: nx, y: ny } = next;
      const k = key(id, nx, ny);
      if (seen.has(k) || (banBoulders && boulder.has(k)) || (banRocks && rocks.has(k))) continue;
      seen.add(k);
      stack.push({ id, x: nx, y: ny });
    }
  }
  return seen;
}

describe("챔피언로드 1F·2F·3F (원작 HGSS 그림 지도)", () => {
  it("지도 id·크기·구간과 원작 그림 배경", () => {
    expect(ids.map((id) => [id, byId(id).rows[0]!.length, byId(id).rows.length, byId(id).section, byId(id).indoor])).toEqual([
      ["champion-road-1", 42, 49, "23", true],
      ["champion-road-2", 67, 31, "24", true],
      ["champion-road-3", 65, 35, "25", true],
    ]);
    for (const m of [f1, f2, f3]) expect(m.bg?.file, m.id).toMatch(/champion-road-[123]f-clean\.png$/);
  });
  it("각 지도 검증과 월드 검증을 통과한다", () => {
    for (const m of [f1, f2, f3]) expect(validateMap(m), m.id).toEqual([]);
    // 월드 전체 검증(워프 짝·월드 배치)은 tc-region·circle-route 시험이 챔피언로드 포함 지도 목록으로 확인한다.
  });

  it("1층 북쪽 석순군은 막고 모이는 길, 계단, 다리와 사다리를 유지한다", () => {
    const grid = col.get(f1.id)!;
    for (const [x, y] of [[18,15],[18,16],[19,16],[20,16],[24,16],[27,16],[11,6],[9,33]]) {
      expect(grid[y!]?.[x!], `석순 (${x},${y})`).toBe("#");
    }
    expect(stepOnGrid(grid, 8, 13, "up")).toEqual({ x: 8, y: 12 });
    expect(stepOnGrid(grid, 9, 13, "up")).toEqual({ x: 9, y: 12 });
    expect(stepOnGrid(grid, 20, 22, "down")).toEqual({ x: 20, y: 23 });
    expect(reach({ id: f1.id, x: 34, y: 46 }, true).has("champion-road-2:8,18")).toBe(true);
  });

  it("1층 남쪽 고정 석순은 못 밟고 남쪽 입구부터 기술 없이 2층까지 걸을 수 있다", () => {
    const grid = col.get(f1.id)!;
    for (const [y, ...xs] of [[36,7,20,26,27],[37,7,19,27,33],[38,7,16,30,31],[39,22,23,26,34,35],[40,30,33,34],[41,15,22,28,30,33],[42,15,16,17,18,21,22,26,27,30,33]]) {
      for (const x of xs) expect(grid[y!]![x], `석순 (${x},${y})`).toBe("#");
    }
    expect(stepOnGrid(grid, 32, 42, "up")).toEqual({ x: 32, y: 41 });
    expect(stepOnGrid(grid, 32, 41, "up")).toEqual({ x: 32, y: 40 });
    expect(walkable(f1.id, 31, 40) && walkable(f1.id, 31, 42)).toBe(true);
    expect(reach({ id: f1.id, x: 34, y: 46 }, true).has("champion-road-2:8,18")).toBe(true);
  });

  it("2층 왼쪽 고정 석순은 막고, 큰 바위를 밀지 않아도 북쪽 사다리로 이어진다", () => {
    for (const [x, y] of [[9,11],[9,12],[10,10],[10,11],[11,12],[16,13],[10,15],[10,20],[7,22]]) {
      expect(col.get(f2.id)?.[y!]?.[x!], `석순 (${x},${y})`).toBe("#");
    }
    const seen = reach({ id: f2.id, x: 8, y: 18 }, true);
    expect(seen.has(`${f2.id}:8,5`)).toBe(true);
    expect(seen.has(`${f3.id}:5,11`)).toBe(true);
  });
  it("2층 서쪽 높은 돌벽은 양방향을 막고 괴력 바위를 밀 칸과 사다리 왕복을 보존한다", () => {
    const grid = col.get(f2.id)!;
    for (let x = 12; x <= 15; x++) {
      expect(stepOnGrid(grid, x, 12, "down")).toBeNull();
      expect(stepOnGrid(grid, x, 14, "up")).toBeNull();
    }
    expect(stepOnGrid(grid, 10, 13, "right")).toEqual({ x: 11, y: 13 });
    expect(warpAt(f2.id, 57, 8)).toMatchObject({ target: f3.id, to: { x: 53, y: 13 }, dir: "left" });
    expect(stepOnGrid(col.get(f3.id)!, 53, 13, "right")).toEqual({ x: 54, y: 13 });
  });

  it("2층 남동쪽 턱은 서쪽으로만 넘고, 주위 고정 석순은 막는다", () => {
    const grid = col.get(f2.id)!;
    for (const y of [26, 27]) {
      expect(grid[y]![52]).toBe("<");
      expect(stepOnGrid(grid, 53, y, "left")).toEqual({ x: 51, y });
      expect(stepOnGrid(grid, 51, y, "right")).toBeNull();
    }
    for (const [x, y] of [[44,25],[44,26],[44,27],[44,28],[45,27],[56,20],[56,21],[56,22],[56,23],[56,24]]) {
      expect(grid[y!]?.[x!], `석순 (${x},${y})`).toBe("#");
    }
    expect(stepOnGrid(grid, 48, 26, "up")).toEqual({ x: 48, y: 25 });
  });

  it("2층 그림의 중앙 벽·계단·하단 턱과 외곽 석순을 구분한다", () => {
    const grid = col.get(f2.id)!;
    for (const y of [15, 17]) {
      expect(stepOnGrid(grid, 21, y, "right")).toBeNull();
      expect(stepOnGrid(grid, 23, y, "left")).toBeNull();
    }
    expect(stepOnGrid(grid, 21, 16, "right")).toEqual({ x: 22, y: 16 });
    expect(stepOnGrid(grid, 23, 16, "left")).toEqual({ x: 22, y: 16 });
    for (let x = 29; x <= 33; x++) {
      expect(stepOnGrid(grid, x, 23, "down")).toEqual({ x, y: 25 });
      expect(stepOnGrid(grid, x, 25, "up")).toBeNull();
    }
    for (const [x, y] of [[3,4],[3,5],[3,6],[4,5],[4,6],[5,3],[5,5],[5,6],[13,4],[15,4],[16,4],[20,5],[20,6],[22,6],[23,5],[23,6],[24,6],[54,7],[59,7],[60,7],[61,8],[62,7],[62,8],[45,14],[60,17],[60,18],[60,19],[6,25],[6,26],[6,27],[7,27],[9,27]]) {
      expect(grid[y!]?.[x!], `석순 (${x},${y})`).toBe("#");
    }
  });

  it("광장 문(19,6)은 문이면서 1F 입구로 가는 워프이고, 1F 입구는 광장 문 앞으로 돌아간다", () => {
    expect(plaza.doors.some((d) => d.x === 19 && d.y === 6 && d.interior === "champion-road-1")).toBe(true);
    expect(warpAt("plaza", 19, 6)).toMatchObject({ target: "champion-road-1", to: { x: 34, y: 46 } });
    expect(warpAt("champion-road-1", 34, 47)).toMatchObject({ target: "plaza", to: { x: 19, y: 7 } });
    expect(walkable("plaza", 19, 7)).toBe(true);
    expect(f1.start).toEqual({ x: 34, y: 46 });
  });

  it("사다리 짝: 1F↔2F(왼쪽)와 2F↔3F 넷은 왕복하면 같은 사다리 앞에 선다", () => {
    const pairs: [string, [number, number], string, [number, number]][] = [
      ["champion-road-1", [7, 7], "champion-road-2", [8, 17]], // 1F 왼쪽 위 사다리 ↔ 2F 왼쪽 구덩이 사다리
      ["champion-road-2", [8, 5], "champion-road-3", [5, 10]], // 2F 왼쪽 위 방 ↔ 3F 왼쪽 위 구덩이
      ["champion-road-2", [57, 8], "champion-road-3", [54, 13]], // 2F 오른쪽 위 방 ↔ 3F 오른쪽 위 구덩이
      ["champion-road-2", [52, 21], "champion-road-3", [49, 26]], // 2F 오른쪽 가운데 ↔ 3F 오른쪽 아래 구덩이
      ["champion-road-2", [28, 27], "champion-road-3", [25, 30]], // 2F 아래 가운데 ↔ 3F 아래 구덩이
    ];
    for (const [ia, [ax, ay], ib, [bx, by]] of pairs) {
      const a = warpAt(ia, ax, ay)!;
      const b = warpAt(ib, bx, by)!;
      expect(a, `${ia} (${ax},${ay})`).toBeTruthy();
      expect(b, `${ib} (${bx},${by})`).toBeTruthy();
      expect([a.target, b.target]).toEqual([ib, ia]);
      expect(adjacent(a.to, { x: bx, y: by }), `${ia}→${ib} 도착 칸은 짝 사다리 앞`).toBe(true);
      expect(adjacent(b.to, { x: ax, y: ay }), `${ib}→${ia} 도착 칸은 짝 사다리 앞`).toBe(true);
      expect(walkable(ib, a.to.x, a.to.y) && walkable(ia, b.to.x, b.to.y)).toBe(true);
      expect(warpAt(ib, a.to.x, a.to.y)).toBeUndefined();
    }
    // 사다리는 모두 이 다섯 짝뿐(3F 의 나머지 워프는 구멍)
    expect(f1.warps.length).toBe(2); // 입구 + 사다리
    expect(f2.warps.length).toBe(5);
  });

  it("3F 구멍 다섯은 2F 착지 칸으로 한 방향만 떨어지고, 착지 칸에서 사다리로 3F 에 다시 올라갈 수 있다", () => {
    const holes: [number, number, number, number][] = [[20, 9, 23, 4], [26, 24, 29, 21], [29, 29, 32, 26], [56, 17, 59, 14], [55, 28, 58, 25]];
    const ladders3 = new Set(["5,10", "54,13", "49,26", "25,30", "38,6"]); // 38,6 은 석영고원 출구 워프
    expect(f3.warps.filter((w) => !ladders3.has(`${w.x},${w.y}`)).map((w) => [w.x, w.y, w.to.x, w.to.y])).toEqual(holes);
    // `hole:` 지시어로 만든 칸만 fall 표시가 붙고, 사다리(warp:)는 붙지 않는다
    expect(f3.warps.filter((w) => w.fall).length).toBe(5);
    expect(f3.warps.filter((w) => ladders3.has(`${w.x},${w.y}`)).every((w) => !w.fall)).toBe(true);
    for (const [hx, hy, lx, ly] of holes) {
      const w = warpAt("champion-road-3", hx, hy)!;
      expect(w.target).toBe("champion-road-2");
      expect(walkable("champion-road-2", lx, ly), `착지 (${lx},${ly})`).toBe(true);
      expect(warpAt("champion-road-2", lx, ly), "착지 칸은 워프가 아니다(되돌아 떨어지지 않음)").toBeUndefined();
      // 착지 칸에서 걸어 2F 사다리(3F 로 올라감)에 닿아 3F 로 되돌아온다
      const r = reach({ id: "champion-road-2", x: lx, y: ly });
      const up = [...r].some((k) => k.startsWith("champion-road-3:"));
      expect(up, `착지 (${lx},${ly}) → 3F`).toBe(true);
    }
    // 2F 의 워프는 사다리 다섯뿐이라 구멍으로 되돌아가는 길은 없다(한 방향)
    expect(f2.warps.map((w) => w.target).sort()).toEqual(["champion-road-1", "champion-road-3", "champion-road-3", "champion-road-3", "champion-road-3"]);
  });

  it("배경에서 확인한 석순은 일반 벽으로 막고 기존 바위와 사다리는 유지한다", () => {
    for (const [id, x, y] of [
      ["champion-road-1", 21, 39], ["champion-road-2", 61, 7], ["champion-road-3", 54, 31],
    ] as const) expect(col.get(id)?.[y]?.[x], id).toBe("#");
  });
  it("입구에서 걸어(괴력 바위 칸은 밀어 열 수 있는 칸으로 본다) 3F 출구 칸까지 닿는다", () => {
    const r = reach({ id: "champion-road-1", x: 34, y: 46 });
    expect(r.has("champion-road-3:38,6")).toBe(true);
    for (const id of ids) {
      const c = col.get(id)!;
      const unreachable: string[] = [];
      for (let y = 0; y < c.length; y++) for (let x = 0; x < c[0]!.length; x++) if (walkable(id, x, y) && !"<v>".includes(c[y]![x]!) && !r.has(`${id}:${x},${y}`)) unreachable.push(`${x},${y}`);
      expect(unreachable, `${id} 닿지 않는 걷는 칸`).toEqual([]);
    }
    // 큰 바위를 길로 보지 않아도(밀지 않고도) 출구까지 간다: 바위는 길을 막는 퍼즐이 아니라 원작 그림 자리에 둔 것
    expect(reach({ id: "champion-road-1", x: 34, y: 46 }, true).has("champion-road-3:38,6")).toBe(true);
  });

  it("3층의 고정 석순은 막고 실제 사다리, 구멍, 출구는 그대로 둔다", () => {
    const grid = col.get(f3.id)!;
    for (const [y, ...xs] of [
      [6,20],
      [7,19,27,40],
      [8,10,13,15,36,40],
      [9,14,15,29,36,40,42,44,45,47,48,49],
      [10,23,29,42],
      [11,26,40,51,57],
      [12,26,36,40,48,51],
      [14,13,21,44,51,54,56,57],
      [15,13,21,40,54,55,56,57],
      [16,49,51],
      [17,51],
      [18,15,51,57],
      [19,15],
      [21,28,29],
      [22,11,48,50],
      [23,48,50],
      [24,32,33,59],
      [25,11,58,59],
      [26,11,59],
      [27,11],
      [29,31,59],
      [30,51,59],
      [31,53,59],
    ]) for (const x of xs) expect(grid[y!]![x]).toBe("#");
    for (const x of [46, 47]) {
      expect(stepOnGrid(grid, x, 18, "down")).toEqual({ x, y: 19 });
      expect(stepOnGrid(grid, x, 19, "down")).toEqual({ x, y: 20 });
      expect(stepOnGrid(grid, x, 20, "up")).toEqual({ x, y: 19 });
    }
    for (const w of f3.warps) expect(walkable(f3.id, w.x, w.y)).toBe(true);
  });

  it("3층 서쪽 높은 단과 중앙 낮은 가로 턱은 다른 규칙을 따른다", () => {
    const grid = col.get(f3.id)!;
    for (let x = 18; x <= 31; x++) {
      expect(grid[22]![x]).toBe("#");
      expect(stepOnGrid(grid, x, 21, "down")).toBeNull();
      expect(stepOnGrid(grid, x, 23, "up")).toBeNull();
    }
    for (const x of [27, 28, 29]) {
      expect(stepOnGrid(grid, x, 15, "down")).toEqual({ x, y: 17 });
      expect(stepOnGrid(grid, x, 17, "up")).toBeNull();
    }
  });

  it("출구(38,6)는 석영고원(indigo-plateau)으로 가는 워프이고 문은 없다", () => {
    expect(f3.doors).toEqual([]);
    expect(warpAt("champion-road-3", 38, 6)).toMatchObject({ target: "indigo-plateau", to: { x: 14, y: 20 } });
    expect(walkable("champion-road-3", 38, 6)).toBe(true);
    expect(walkable("champion-road-3", 38, 7)).toBe(true);
  });

  it("큰 바위 5개(1F 셋·2F 둘)는 걸을 수 있는 칸에 서고 밀 수 있는 방향이 하나 이상 있다", () => {
    expect(f1.boulders).toEqual([{ x: 12, y: 15 }, { x: 13, y: 16 }, { x: 31, y: 41 }]);
    expect(f2.boulders).toEqual([{ x: 10, y: 13 }, { x: 51, y: 14 }]);
    expect(f3.boulders).toEqual([]);
    for (const id of ids) for (const b of byId(id).boulders) {
      expect(walkable(id, b.x, b.y), `${id} (${b.x},${b.y})`).toBe(true);
      const pushable = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dy]) => walkable(id, b.x + dx, b.y + dy) && walkable(id, b.x - dx, b.y - dy));
      expect(pushable, `${id} (${b.x},${b.y}) 밀 수 있는 방향`).toBe(true);
    }
  });
  it("3F 바위깨기 바위 아홉은 걸을 수 있는 칸에 선다", () => {
    expect(f3.rocks.length).toBe(9);
    for (const r of f3.rocks) expect(walkable("champion-road-3", r.x, r.y), `(${r.x},${r.y})`).toBe(true);
  });

  it("3F 남동쪽 사다리 지름길은 돌을 차례로 부순 뒤 왕복할 수 있고 양옆 석순은 남는다", () => {
    const grid = col.get(f3.id)!;
    const withRemaining = (removed: Set<number>) => grid.map((row, y) =>
      f3.rocks.some((r) => r.x === 49 && r.y === y) && !removed.has(y) ? row.slice(0, 49) + "#" + row.slice(50) : row,
    );
    expect(stepOnGrid(withRemaining(new Set()), 49, 21, "down")).toBeNull();
    expect(stepOnGrid(withRemaining(new Set()), 49, 24, "up")).toBeNull();
    expect(stepOnGrid(withRemaining(new Set([22])), 49, 21, "down")).toEqual({ x: 49, y: 22 });
    expect(stepOnGrid(withRemaining(new Set([22])), 49, 22, "down")).toBeNull();
    expect(stepOnGrid(withRemaining(new Set([22, 23])), 49, 22, "down")).toEqual({ x: 49, y: 23 });
    expect(stepOnGrid(grid, 49, 23, "down")).toEqual({ x: 49, y: 24 });
    expect(stepOnGrid(grid, 49, 24, "up")).toEqual({ x: 49, y: 23 });
    expect(stepOnGrid(grid, 49, 23, "up")).toEqual({ x: 49, y: 22 });
    expect(stepOnGrid(grid, 49, 22, "up")).toEqual({ x: 49, y: 21 });
    for (const y of [22, 23]) for (const x of [48, 50]) expect(grid[y]![x]).toBe("#");
    expect(reach({ id: f3.id, x: 49, y: 24 }, true, true).has("champion-road-3:38,6")).toBe(true);
    expect(reach({ id: f1.id, x: 34, y: 46 }, true, true).has("champion-road-3:38,6")).toBe(true);
  });

  it("hole: 형식이 틀리면 오류, 맞으면 방향 down·fall 로 읽는다", () => {
    const base = "id: t\nname: t\n";
    const tail = "ground:\n..\nend\n";
    expect(() => parseMap(`${base}hole: 1,2 champion-road-2 3,4\n${tail}`)).toThrow(/hole 형식 오류/);
    const m = parseMap(`${base}hole: 1,2 -> champion-road-2 3,4\n${tail}`);
    expect(m.warps).toEqual([{ x: 1, y: 2, target: "champion-road-2", to: { x: 3, y: 4 }, dir: "down", fall: true }]);
  });
});
