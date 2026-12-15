import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mapToScene, parseMap, stepOnGrid, validateMap, validateWorld, type Dir, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

// 연두 유니온동굴(2026-12-01): 원작 HGSS 유니온동굴 1F·B1F·B2F 그림 그대로. 지도 넷(B1F 는 서로 떨어진 두 구역이라 둘로 나눔)과
// 32번도로·알프의 유적 갈색 산 동굴 문에 워프로 이어진다.
const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const real: GridMap[] = readdirSync(mapsDir)
  .filter((f) => f.endsWith(".map") && !f.startsWith("_"))
  .map((f) => parseMap(readFileSync(join(mapsDir, f), "utf8")));
const byId = (id: string) => real.find((m) => m.id === id)!;
const UNION = ["jh-union-1f", "jh-union-b1f", "jh-union-b1f-s", "jh-union-b2f"];
const cols = new Map<string, { col: string[]; heights?: number[][] }>();
const colOf = (id: string) => {
  let c = cols.get(id);
  if (!c) {
    const scene = mapToScene(byId(id));
    c = { col: buildCollision(scene), heights: scene.heights };
    cols.set(id, c);
  }
  return c;
};
const DIRS: Dir[] = ["up", "down", "left", "right"];
const key = (id: string, x: number, y: number) => `${id}:${x},${y}`;

/** 걸음과 워프(워프 칸에 걸어 들어가면 도착 칸으로)로 닿는 (지도, 칸) 모음. surf 면 물 칸도 걷는다(비전머신 파도타기). 문·연결은 따지지 않는다. */
function explore(startId: string, sx: number, sy: number, surf: boolean): Set<string> {
  const seen = new Set<string>([key(startId, sx, sy)]);
  const queue: [string, number, number][] = [[startId, sx, sy]];
  while (queue.length) {
    const [id, x, y] = queue.shift()!;
    const { col, heights } = colOf(id);
    for (const d of DIRS) {
      const n = stepOnGrid(col, x, y, d, heights, surf);
      if (!n) continue;
      const w = byId(id).warps.find((q) => q.x === n.x && q.y === n.y);
      const next: [string, number, number] = w ? [w.target, w.to.x, w.to.y] : [id, n.x, n.y];
      const k = key(...next);
      if (seen.has(k)) continue;
      seen.add(k);
      if (w) seen.add(key(id, n.x, n.y));
      queue.push(next);
    }
  }
  return seen;
}

describe("유니온동굴 지도", () => {
  it("지도 넷이 있고 원작 그림(bg)을 바닥으로 쓴다: 1F 34x60, B1F 위 36x40·아래 띠 36x10(같은 그림), B2F 40x46", () => {
    const sizes = UNION.map((id) => [id, byId(id).rows[0]!.length, byId(id).rows.length]);
    expect(sizes).toEqual([["jh-union-1f", 34, 60], ["jh-union-b1f", 36, 40], ["jh-union-b1f-s", 36, 10], ["jh-union-b2f", 40, 46]]);
    expect(byId("jh-union-1f").bg).toEqual({ file: "maps/hgss/jh-union-1f-clean.png", sx: 0, sy: 1 });
    expect(byId("jh-union-b1f").bg).toEqual({ file: "maps/hgss/jh-union-b1f-clean.png", sx: 0, sy: 0 });
    expect(byId("jh-union-b1f-s").bg).toEqual({ file: "maps/hgss/jh-union-b1f-clean.png", sx: 0, sy: 672 });
    expect(byId("jh-union-b2f").bg).toEqual({ file: "maps/hgss/jh-union-b2f-clean.png", sx: 0, sy: 8 });
    expect(UNION.every((id) => byId(id).section === (id === "jh-union-b2f" ? "14" : "13") && byId(id).surf)).toBe(true);
  });
  it("각 지도 검증과 월드 검증(워프 짝·시작 칸끼리 이어짐)을 통과한다", () => {
    for (const id of [...UNION, "jh-2", "jh-3"]) expect(validateMap(byId(id)), id).toEqual([]);
    expect(validateWorld(real)).toEqual([]);
  });
  it("동굴 바닥은 어디서나 야생이 나온다(걸을 수 있는 칸은 풀숲 글자 ',' 이고 워프·문 칸만 맨땅)", () => {
    for (const id of UNION) {
      const m = byId(id);
      const warpKeys = new Set(m.warps.map((w) => `${w.x},${w.y}`));
      const doorKeys = new Set(m.doors.map((d) => `${d.x},${d.y}`));
      let grass = 0;
      m.rows.forEach((row, y) => [...row].forEach((c, x) => {
        if (c === ",") grass++;
        if (c === "." && !warpKeys.has(`${x},${y}`) && !doorKeys.has(`${x},${y}`)) throw new Error(`${id} (${x},${y}) 맨땅`);
      }));
      expect(grass, id).toBeGreaterThan(20);
    }
  });
  it("원작 아이템볼 자리는 고정 줍기(계정당 한 번)로 바뀌었고 이 게임에 있는 아이템이다. 바위깨기 바위는 B1F 하나", () => {
    const all = UNION.flatMap((id) => byId(id).pickups.map((p) => ({ ...p, map: id })));
    expect(all.map((p) => p.id).sort()).toEqual([
      "union-1f-antidote", "union-1f-awakening", "union-1f-great-ball", "union-1f-potion",
      "union-b1f-revive", "union-b1f-super-potion", "union-b2f-full-heal", "union-b2f-hyper-potion",
    ]);
    expect(all.every((p) => ["potion", "great-ball", "antidote", "awakening", "revive", "super-potion", "full-heal", "hyper-potion"].includes(p.item) && p.qty === 1)).toBe(true);
    expect(byId("jh-union-b1f").rocks).toEqual([{ x: 8, y: 12 }]);
    expect(byId("jh-union-1f").rocks.length + byId("jh-union-b1f-s").rocks.length + byId("jh-union-b2f").rocks.length).toBe(0);
  });
  it("1F: 통로 옆에 그려진 석순 위에는 설 수 없다", () => {
    const { col } = colOf("jh-union-1f");
    for (const [x, y] of [[7, 4], [9, 4], [8, 10], [30, 17], [19, 44], [28, 49]] as const) {
      expect(col[y]![x]).toBe("#");
    }
  });
  it("B1F: 바위 턱은 아래로 뛰어내릴 수 있지만 역방향으로는 통과하지 못한다", () => {
    const { col, heights } = colOf("jh-union-b1f");
    for (const x of [13, 14, 15]) {
      expect(stepOnGrid(col, x, 12, "down", heights)).toEqual({ x, y: 14 });
      expect(stepOnGrid(col, x, 14, "up", heights)).toBeNull();
      const blockedLanding = col.map((row, y) => y === 14 ? row.slice(0, x) + "#" + row.slice(x + 1) : row);
      expect(stepOnGrid(blockedLanding, x, 12, "down", heights)).toBeNull();
    }
  });
  it("1F 남쪽 출구(원작 33번도로 쪽)는 33번도로(jh-r33)로 이어진다(2026-12-07): 문 칸 없이 워프", () => {
    const m = byId("jh-union-1f");
    expect(m.doors).toEqual([]);
    expect(m.warps.filter((w) => w.target === "jh-r33")).toEqual([{ x: 28, y: 57, target: "jh-r33", to: { x: 18, y: 11 }, dir: "down" }]);
  });
});

describe("유니온동굴 연결(원작대로)", () => {
  it("32번도로(jh-2) 동굴 문 ↔ 1F 북쪽 입구(빛 칸 아래 (28,19))", () => {
    expect(byId("jh-2").warps.filter((w) => w.target === "jh-union-1f")).toEqual([{ x: 16, y: 116, target: "jh-union-1f", to: { x: 28, y: 18 }, dir: "up" }]);
    expect(byId("jh-union-1f").warps.filter((w) => w.target === "jh-2")).toEqual([{ x: 28, y: 19, target: "jh-2", to: { x: 16, y: 117 }, dir: "down" }]);
  });
  it("알프의 유적 갈색 산 동굴 문 둘 ↔ B1F 위 덩어리의 왼쪽 가운데 계단·오른쪽 아래 계단", () => {
    const toUnion = byId("jh-3").warps.map((w) => `${w.x},${w.y}->${w.target} ${w.to.x},${w.to.y}`);
    expect(toUnion).toEqual(expect.arrayContaining(["8,27->jh-union-b1f 4,11", "8,43->jh-union-b1f 31,35"]));
    const back = byId("jh-union-b1f").warps.filter((w) => w.target === "jh-3").map((w) => `${w.x},${w.y}->${w.to.x},${w.to.y}`);
    expect(back).toEqual(["3,11->8,28", "3,12->8,28", "32,34->8,44", "32,35->8,44", "32,36->8,44"]);
  });
  it("층 사이 계단은 왕복하면 같은 계단 앞에 선다(도착 칸이 맞은편 워프 칸 바로 옆)", () => {
    for (const id of UNION) {
      for (const w of byId(id).warps) {
        if (!UNION.includes(w.target)) continue;
        const back = byId(w.target).warps.filter((b) => b.target === id && Math.abs(b.x - w.to.x) + Math.abs(b.y - w.to.y) <= 3);
        expect(back.length, `${id} (${w.x},${w.y}) -> ${w.target} (${w.to.x},${w.to.y}) 의 맞은편 계단`).toBeGreaterThan(0);
        // 맞은편 계단으로 돌아오면 처음 계단 옆(워프 칸 바로 옆)에 선다
        const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= 3; // 계단이 두 줄이라 도착 칸이 계단 앞 한두 칸이다
        expect(back.some((b) => near(b.to, w)), `${id} (${w.x},${w.y}) 왕복`).toBe(true);
      }
    }
  });
  it("걸어서(파도타기 없이): 32번도로 입구 → 1F → 왼쪽 위 계단 → B1F → 알프 갈색 산 동굴(북쪽 문 앞)까지 닿는다", () => {
    const walk = explore("jh-union-1f", 28, 18, false);
    expect(walk.has(key("jh-union-b1f", 4, 4))).toBe(true);
    expect(walk.has(key("jh-3", 8, 28))).toBe(true);
    // 물 건너 계단·오른쪽 아래 계단은 파도타기가 있어야 한다
    expect(walk.has(key("jh-union-b1f-s", 4, 5))).toBe(false);
    expect(walk.has(key("jh-union-b2f", 4, 4))).toBe(false);
  });
  it("알프 쪽: 동굴에서 나온 문 앞 (8,28)·(8,44) 에서 알프 시작 칸까지 걸어 닿고(지도 충돌만 본다), 두 문 앞은 서로 닿는다", () => {
    const from = explore("jh-3", 8, 28, true);
    const start = byId("jh-3").start;
    expect(from.has(key("jh-3", start.x, start.y))).toBe(true);
    expect(from.has(key("jh-3", 8, 44))).toBe(true);
  });
  it("파도타기가 있으면: 1F 호수 뒤 계단 → B1F 아래 띠 → B2F, B1F 오른쪽 아래 계단 → 알프 남쪽 문 앞까지 닿는다", () => {
    const surf = explore("jh-union-1f", 28, 18, true);
    for (const k of [key("jh-union-b1f-s", 4, 5), key("jh-union-b1f-s", 4, 6), key("jh-union-b2f", 4, 4), key("jh-3", 8, 28), key("jh-3", 8, 44)]) expect(surf.has(k), k).toBe(true);
    // B2F 아이템과 B1F 바위깨기 바위 자리, 1F 아이템 넷, 호수 안 작은 땅 모두 닿는다
    for (const [id, p] of UNION.flatMap((id) => byId(id).pickups.map((q) => [id, q] as const))) expect(surf.has(key(id, p.x, p.y)), `${id} ${p.id}`).toBe(true);
    expect(surf.has(key("jh-union-b1f", 8, 12))).toBe(true);
  });
  it("닫아 둔 1F 남쪽 출구 문 앞(28,56)은 걸어서 닿고 문 칸을 밟으면 안내가 뜬다", () => {
    const walk = explore("jh-union-1f", 28, 18, false);
    expect(walk.has(key("jh-union-1f", 28, 56))).toBe(true);
    expect(walk.has(key("jh-union-1f", 28, 57))).toBe(true);
  });
});
