import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mapToScene, parseMap, stepOnGrid, validateMap, validateWorld, type Dir, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

// 새 던전과 길(2026-12-07, 앱 1.3.0 준비): 몰타르산 안(위·아래·지하)·어둠의동굴·33번도로. 원작 HGSS 그림을 바닥으로 쓴 지도(bg).
const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const real: GridMap[] = readdirSync(mapsDir)
  .filter((f) => f.endsWith(".map") && !f.startsWith("_"))
  .map((f) => parseMap(readFileSync(join(mapsDir, f), "utf8")));
const byId = (id: string) => real.find((m) => m.id === id)!;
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

/** 걸음과 워프로 닿는 (지도, 칸) 모음. surf 면 물 칸도 걷는다. */
function explore(startId: string, sx: number, sy: number): Set<string> {
  const seen = new Set<string>([key(startId, sx, sy)]);
  const queue: [string, number, number][] = [[startId, sx, sy]];
  while (queue.length) {
    const [id, x, y] = queue.shift()!;
    const { col, heights } = colOf(id);
    // 폭포오르기: 파도타기 중 폭포 위·아래 물 줄은 이어진다
    for (const f of byId(id).waterfalls) {
      if (x < f.x0 || x > f.x1) continue;
      const to = y === f.y0 - 1 ? f.y1 + 1 : y === f.y1 + 1 ? f.y0 - 1 : null;
      if (to !== null && !seen.has(key(id, x, to))) { seen.add(key(id, x, to)); queue.push([id, x, to]); }
    }
    for (const d of DIRS) {
      const n = stepOnGrid(col, x, y, d, heights, true);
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

/** 지도 묶음 안의 모든 워프는 왕복하면 같은 문·계단 앞에 선다(도착 칸이 맞은편 워프 칸 바로 옆). */
function roundTrips(ids: string[]): void {
  for (const id of ids) {
    for (const w of byId(id).warps) {
      if (!ids.includes(w.target)) continue;
      const back = byId(w.target).warps.filter((b) => b.target === id && Math.abs(b.x - w.to.x) + Math.abs(b.y - w.to.y) === 1 && Math.abs(b.to.x - w.x) + Math.abs(b.to.y - w.y) === 1);
      expect(back.length, `${id} (${w.x},${w.y}) -> ${w.target} (${w.to.x},${w.to.y}) 왕복`).toBe(1);
    }
  }
}

const MORTAR = ["jh-4-cave", "jh-4-up", "jh-4-low", "jh-4-base"];

describe("몰타르산 안(위층·아래층·지하)", () => {
  it("지도 셋이 있고 원작 그림(bg)을 바닥으로 쓴다: 위 57x41, 아래 75x67, 지하 60x59", () => {
    const sizes = ["jh-4-up", "jh-4-low", "jh-4-base"].map((id) => [id, byId(id).rows[0]!.length, byId(id).rows.length, byId(id).section]);
    expect(sizes).toEqual([["jh-4-up", 57, 41, "19"], ["jh-4-low", 75, 67, "19"], ["jh-4-base", 60, 59, "20"]]);
    expect(byId("jh-4-low").bg).toEqual({ file: "maps/hgss/jh-4-low-clean.png", sx: 0, sy: 8 });
  });
  it("각 지도 검증과 월드 검증(시작 칸끼리·워프 짝)을 통과한다", () => {
    for (const id of MORTAR) expect(validateMap(byId(id)), id).toEqual([]);
    expect(validateWorld(real)).toEqual([]);
  });
  it("층 사이 문·계단·사다리는 왕복하면 같은 곳 앞에 선다", () => roundTrips(MORTAR));
  it("입구 방: 아래 빛 넷은 42번도로(서·가운데·동·북쪽 위쪽 출구), 아치 셋과 서·동 사다리는 아래층, 위 아치는 위층, 가운데 섬 사다리는 지하다(원작 HGSS 공략 10편)", () => {
    const entrance = byId("jh-4-cave").warps;
    const to = (x: number, y: number) => entrance.find((w) => w.x === x && w.y === y);
    expect(entrance.filter((w) => w.target === "jh-4").length).toBe(4);
    expect(entrance.filter((w) => w.target === "jh-4-up").length).toBe(1);
    expect(entrance.filter((w) => w.target === "jh-4-low").length).toBe(5); // 아치 3 + 사다리 2(원작 Bulbapedia: 서남·동남 사다리 = 1F back)
    expect(entrance.filter((w) => w.target === "jh-4-base").length).toBe(1); // 가운데 섬 사다리 = B1F
    // 서쪽 입구로 들어가 북쪽 아치로 아래층(공략 10편), 가운데 입구는 물길(파도타기·폭포오르기), 위쪽 출구는 북쪽 단상 동굴
    expect([to(15, 44), to(40, 47), to(54, 47), to(65, 44)].map((w) => w && `${w.target} ${w.to.x},${w.to.y}`)).toEqual(["jh-4 17,10", "jh-4 45,14", "jh-4 74,10", "jh-4 47,3"]);
    expect([to(29, 32), to(51, 32), to(76, 29)].map((w) => w?.target)).toEqual(["jh-4-low", "jh-4-low", "jh-4-low"]);
    const north = byId("jh-4").warps.find((w) => w.x === 47 && w.y === 2);
    expect(north && `${north.target} ${north.to.x},${north.to.y}`).toBe("jh-4-cave 65,43");
    for (const id of ["jh-4-up", "jh-4-low", "jh-4-base"]) expect(byId(id).warps.some((w) => w.target === "jh-4"), `${id} 에서 42번도로로 바로 나가는 문이 없다`).toBe(false);
  });
  it("42번도로에서 시작해 걸어서(파도타기 포함) 위·아래·지하 시작 칸에 모두 닿는다", () => {
    const j4 = byId("jh-4");
    const seen = explore("jh-4", j4.start.x, j4.start.y);
    for (const id of ["jh-4-up", "jh-4-low", "jh-4-base"]) expect(seen.has(key(id, byId(id).start.x, byId(id).start.y)), id).toBe(true);
  });
  it("원작 아이템볼 자리는 고정 줍기(계정당 한 번)이고 이 게임에 있는 아이템이다", () => {
    const all = ["jh-4-up", "jh-4-low", "jh-4-base"].flatMap((id) => byId(id).pickups.map((p) => ({ ...p, map: id })));
    expect(all.length).toBe(20);
    expect(new Set(all.map((p) => p.id)).size).toBe(20);
    expect(all.every((p) => p.qty === 1)).toBe(true);
  });
});

const DARK = ["jh-dark-1", "jh-dark-2"];
describe("어둠의동굴(31번도로 쪽만)", () => {
  it("지도 둘이 있고 원작 그림(bg)을 바닥으로 쓴다: 1층 68x52, 2층 68x50", () => {
    expect(DARK.map((id) => [id, byId(id).rows[0]!.length, byId(id).rows.length, byId(id).section])).toEqual([["jh-dark-1", 68, 52, "21"], ["jh-dark-2", 68, 50, "21"]]);
    expect(byId("jh-dark-2").bg).toEqual({ file: "maps/hgss/jh-dark-2-clean.png", sx: 0, sy: 0 });
  });
  it("각 지도 검증과 월드 검증을 통과하고, 층 사이 계단은 왕복하면 같은 곳 앞에 선다", () => {
    for (const id of ["jh-1", ...DARK]) expect(validateMap(byId(id)), id).toEqual([]);
    expect(validateWorld(real)).toEqual([]);
    roundTrips(["jh-1", ...DARK]);
  });
  it("31번도로 동굴 문(52,12) ↔ 1층 왼쪽 아래 빛(7,23). 안에서 31번도로로 나가는 곳은 이 하나뿐이다", () => {
    expect(byId("jh-1").warps.filter((w) => w.target === "jh-dark-1")).toEqual([{ x: 52, y: 12, target: "jh-dark-1", to: { x: 7, y: 22 }, dir: "up" }]);
    expect(byId("jh-dark-1").warps.filter((w) => w.target === "jh-1")).toEqual([{ x: 7, y: 23, target: "jh-1", to: { x: 52, y: 13 }, dir: "down" }]);
    expect(byId("jh-dark-2").warps.every((w) => w.target === "jh-dark-1")).toBe(true);
  });
  it("31번도로에서 걸어서 1·2층 시작 칸에 닿는다", () => {
    const j1 = byId("jh-1");
    const seen = explore("jh-1", j1.start.x, j1.start.y);
    for (const id of DARK) expect(seen.has(key(id, byId(id).start.x, byId(id).start.y)), id).toBe(true);
  });
  it("2층 북동쪽 입구에서 같은 층 복도로 걷거나 1층으로 돌아갈 수 있다", () => {
    const entry = byId("jh-dark-1").warps.find((w) => w.x === 57 && w.y === 48)!;
    const floor = byId("jh-dark-2");
    const { col, heights } = colOf(floor.id);
    expect(entry.to).toEqual(floor.start);
    expect(stepOnGrid(col, entry.to.x, entry.to.y, "left", heights)).toEqual({ x: 60, y: 5 });
    const back = stepOnGrid(col, entry.to.x, entry.to.y, "right", heights)!;
    expect(floor.warps.find((w) => w.x === back.x && w.y === back.y)?.target).toBe("jh-dark-1");
  });
  it("2층 남쪽 호수: 높은 왼쪽 단은 물과 왕복할 수 없고 남쪽 계단으로만 오르내린다", () => {
    const { col, heights } = colOf("jh-dark-2");
    for (let x = 43; x <= 48; x++) {
      expect(col[31]![x]).toBe("~");
      expect(col[32]![x]).toBe(".");
      expect(stepOnGrid(col, x, 31, "down", heights, true)).toBeNull();
      expect(stepOnGrid(col, x, 32, "up", heights, true)).toBeNull();
    }
    for (const x of [47, 48]) {
      expect(stepOnGrid(col, x, 34, "down", heights)).toEqual({ x, y: 35 });
      expect(stepOnGrid(col, x, 35, "down", heights)).toEqual({ x, y: 36 });
      expect(stepOnGrid(col, x, 36, "up", heights)).toEqual({ x, y: 35 });
      expect(stepOnGrid(col, x, 35, "up", heights)).toEqual({ x, y: 34 });
    }
    expect(stepOnGrid(col, 49, 31, "left", heights, true)).toEqual({ x: 48, y: 31 });
    expect(stepOnGrid(col, 48, 31, "right", heights, true)).toEqual({ x: 49, y: 31 });
  });
  it("2층 서쪽의 낮은 턱 두 줄은 아래로만 뛰어내릴 수 있다", () => {
    const { col, heights } = colOf("jh-dark-2");
    for (const y of [21, 24]) {
      for (let x = 9; x <= 12; x++) {
        expect(stepOnGrid(col, x, y - 1, "down", heights)).toEqual({ x, y: y + 1 });
        expect(stepOnGrid(col, x, y + 1, "up", heights)).toBeNull();
      }
    }
  });
  it("2층 서쪽의 계단은 왕복할 수 있고 계단 옆 절벽은 통과할 수 없다", () => {
    const floor = byId("jh-dark-2");
    const { col, heights } = colOf(floor.id);
    for (const [y, left, right] of [[18, 10, 11], [25, 17, 18]] as const) {
      for (const x of [left, right]) {
        expect(stepOnGrid(col, x, y - 1, "down", heights)).toEqual({ x, y });
        expect(stepOnGrid(col, x, y, "down", heights)).toEqual({ x, y: y + 1 });
        expect(stepOnGrid(col, x, y + 1, "up", heights)).toEqual({ x, y });
        expect(stepOnGrid(col, x, y, "up", heights)).toEqual({ x, y: y - 1 });
      }
      for (const x of [left - 1, right + 1]) {
        expect(col[y]![x]).toBe("#");
        expect(stepOnGrid(col, x, y - 1, "down", heights)).toBeNull();
        expect(stepOnGrid(col, x, y + 1, "up", heights)).toBeNull();
      }
    }
    expect(stepOnGrid(col, 7, 26, "right", heights)).toEqual({ x: 8, y: 26 });
    expect(stepOnGrid(col, 8, 26, "right", heights)).toEqual({ x: 9, y: 26 });
    expect(stepOnGrid(col, 9, 26, "left", heights)).toEqual({ x: 8, y: 26 });
    expect(stepOnGrid(col, 8, 26, "left", heights)).toEqual({ x: 7, y: 26 });
    expect(stepOnGrid(col, 7, 17, "left", heights)).toBeNull();
    const seen = explore(floor.id, floor.start.x, floor.start.y);
    expect(stepOnGrid(col, 8, 46, "down", heights)).toEqual({ x: 8, y: 47 });
    for (const [x, y] of [[10, 18], [11, 18], [17, 25], [18, 25], [8, 26], [8, 46]] as const) {
      expect(seen.has(key(floor.id, x, y)), `reachable ${x},${y}`).toBe(true);
    }
  });
  it("2층 남서쪽 세로 턱은 동쪽에서 서쪽으로만 넘고 석순은 막힌다", () => {
    const floor = byId("jh-dark-2");
    const { col, heights } = colOf(floor.id);
    for (const y of [42, 43, 44]) {
      expect(stepOnGrid(col, 14, y, "left", heights)).toEqual({ x: 12, y });
      expect(stepOnGrid(col, 12, y, "right", heights)).toBeNull();
    }
    for (const x of [10, 11, 21]) expect(col[43]![x]).toBe("#");
    const seen = explore(floor.id, floor.start.x, floor.start.y);
    expect(seen.has(key(floor.id, 8, 46))).toBe(true);
    expect(seen.has(key(floor.id, 14, 42))).toBe(true);
  });
  it("원작 아이템볼 자리는 고정 줍기로 바뀌었다(1층 5·2층 2)", () => {
    expect(byId("jh-dark-1").pickups.length).toBe(5);
    expect(byId("jh-dark-2").pickups.length).toBe(2);
  });
});

describe("33번도로(유니온동굴 남쪽 출구)", () => {
  it("지도가 있고 원작 그림(bg)을 바닥으로 쓴다: 32x28, 구간 22", () => {
    const m = byId("jh-r33");
    expect([m.rows[0]!.length, m.rows.length, m.section, m.region]).toEqual([32, 28, "22", "yd"]);
    expect(m.bg).toEqual({ file: "maps/hgss/jh-r33-clean.png", sx: 8, sy: 3 });
  });
  it("지도 검증·월드 검증을 통과하고, 유니온동굴 1F 남쪽 출구와 왕복한다", () => {
    for (const id of ["jh-union-1f", "jh-r33"]) expect(validateMap(byId(id)), id).toEqual([]);
    expect(validateWorld(real)).toEqual([]);
    roundTrips(["jh-union-1f", "jh-r33"]);
  });
  it("진달래마을 쪽(서쪽 끝)은 표지판과 막힌 칸으로 막혀 있어 지도 밖으로 나가는 문이 없다", () => {
    const m = byId("jh-r33");
    expect(m.signs).toEqual([{ x: 3, y: 18, text: "← 진달래마을 방면. 아직 갈 수 없다." }]);
    expect(m.warps.map((w) => w.target)).toEqual(["jh-union-1f"]);
    expect(m.doors).toEqual([]);
  });
  it("유니온동굴 1F 에서 걸어서 33번도로 시작 칸에 닿는다", () => {
    const seen = explore("jh-union-1f", byId("jh-union-1f").start.x, byId("jh-union-1f").start.y);
    expect(seen.has(key("jh-r33", byId("jh-r33").start.x, byId("jh-r33").start.y))).toBe(true);
  });
});
