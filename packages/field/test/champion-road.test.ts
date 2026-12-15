import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap, mapToScene, type GridMap } from "../src/gridmap.js";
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
function reach(from: { id: string; x: number; y: number }, banBoulders = false): Set<string> {
  const key = (id: string, x: number, y: number) => `${id}:${x},${y}`;
  const seen = new Set([key(from.id, from.x, from.y)]);
  const stack = [from];
  const boulder = new Set(ids.flatMap((id) => byId(id).boulders.map((b) => key(id, b.x, b.y))));
  while (stack.length) {
    const { id, x, y } = stack.pop()!;
    const w = warpAt(id, x, y);
    if (w && col.has(w.target)) {
      const k = key(w.target, w.to.x, w.to.y);
      if (!seen.has(k)) { seen.add(k); stack.push({ id: w.target, x: w.to.x, y: w.to.y }); }
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy, k = key(id, nx, ny);
      if (seen.has(k) || !walkable(id, nx, ny) || (banBoulders && boulder.has(k))) continue;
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
      let n = 0, un = 0;
      for (let y = 0; y < c.length; y++) for (let x = 0; x < c[0]!.length; x++) if (walkable(id, x, y)) { n++; if (!r.has(`${id}:${x},${y}`)) un++; }
      expect(un, `${id} 닿지 않는 걷는 칸 (총 ${n})`).toBe(0);
    }
    // 큰 바위를 길로 보지 않아도(밀지 않고도) 출구까지 간다: 바위는 길을 막는 퍼즐이 아니라 원작 그림 자리에 둔 것
    expect(reach({ id: "champion-road-1", x: 34, y: 46 }, true).has("champion-road-3:38,6")).toBe(true);
  });

  it("출구(38,6)는 석영고원(indigo-plateau)으로 가는 워프이고 문은 없다", () => {
    expect(f3.doors).toEqual([]);
    expect(warpAt("champion-road-3", 38, 6)).toMatchObject({ target: "indigo-plateau", to: { x: 14, y: 20 } });
    expect(walkable("champion-road-3", 38, 6)).toBe(true);
    expect(walkable("champion-road-3", 38, 7)).toBe(true);
  });

  it("큰 바위 5개(1F 셋·2F 둘)는 걸을 수 있는 칸에 서고 밀 수 있는 방향이 하나 이상 있다", () => {
    expect(f1.boulders).toEqual([{ x: 12, y: 15 }, { x: 13, y: 16 }, { x: 31, y: 41 }]);
    expect(f2.boulders).toEqual([{ x: 10, y: 12 }, { x: 51, y: 14 }]);
    expect(f3.boulders).toEqual([]);
    for (const id of ids) for (const b of byId(id).boulders) {
      expect(walkable(id, b.x, b.y), `${id} (${b.x},${b.y})`).toBe(true);
      const pushable = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dy]) => walkable(id, b.x + dx, b.y + dy) && walkable(id, b.x - dx, b.y - dy));
      expect(pushable, `${id} (${b.x},${b.y}) 밀 수 있는 방향`).toBe(true);
    }
  });
  it("3F 바위깨기 바위 일곱은 걸을 수 있는 칸에 선다", () => {
    expect(f3.rocks.length).toBe(7);
    for (const r of f3.rocks) expect(walkable("champion-road-3", r.x, r.y), `(${r.x},${r.y})`).toBe(true);
  });

  it("hole: 형식이 틀리면 오류, 맞으면 방향 down·fall 로 읽는다", () => {
    const base = "id: t\nname: t\n";
    const tail = "ground:\n..\nend\n";
    expect(() => parseMap(`${base}hole: 1,2 champion-road-2 3,4\n${tail}`)).toThrow(/hole 형식 오류/);
    const m = parseMap(`${base}hole: 1,2 -> champion-road-2 3,4\n${tail}`);
    expect(m.warps).toEqual([{ x: 1, y: 2, target: "champion-road-2", to: { x: 3, y: 4 }, dir: "down", fall: true }]);
  });
});
