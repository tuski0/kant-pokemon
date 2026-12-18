import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mapToScene, parseMap, rockClimbRings, stepOnBridge, type GridMap, type Pt } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const IDS = ["jh-5", "jh-5-up", "jh-5-top", "jh-5-cave-1f", "jh-5-cave-2f", "jh-5-cave-3f", "jh-5-cave-belt", "jh-5-cave-moltres"];
const maps = new Map(IDS.map((id) => [id, parseMap(readFileSync(join(mapsDir, `${id}.map`), "utf8"))]));
const cache = new Map<string, { m: GridMap; col: string[]; heights: number[][] | undefined; rings: Set<string>[] }>();
function info(id: string) {
  let c = cache.get(id);
  if (!c) {
    const m = maps.get(id)!;
    const scene = mapToScene(m);
    const col = buildCollision(scene);
    const walk = (x: number, y: number) => ".g".includes(col[y]?.[x] ?? "#") || (!!m.surf && col[y]?.[x] === "~");
    c = { m, col, heights: scene.heights, rings: rockClimbRings(m.rockClimbs, walk) };
    cache.set(id, c);
  }
  return c;
}
const key = (id: string, p: Pt) => `${id}:${p.x},${p.y}`;

/** 한 지도 안에서 걸어(+파도타기·폭포오르기·암벽오르기) 닿는 칸. 워프 칸은 밟으면 넘어가므로 끝으로 본다. */
function reachIn(id: string, from: Pt): Set<string> {
  const { m, col, heights, rings } = info(id);
  const warps = new Set(m.warps.map((w) => `${w.x},${w.y}`));
  const seen = new Set<string>([`${from.x},${from.y}`]);
  const queue: Pt[] = [from];
  const push = (x: number, y: number) => {
    if (seen.has(`${x},${y}`)) return;
    seen.add(`${x},${y}`);
    queue.push({ x, y });
  };
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i]!;
    if (warps.has(`${c.x},${c.y}`)) continue;
    if (m.surf)
      for (const f of m.waterfalls) {
        if (c.x < f.x0 || c.x > f.x1) continue;
        if (c.y === f.y0 - 1) push(c.x, f.y1 + 1);
        if (c.y === f.y1 + 1) push(c.x, f.y0 - 1);
      }
    for (const ring of rings) if (ring.has(`${c.x},${c.y}`)) for (const k of ring) push(...(k.split(",").map(Number) as [number, number]));
    for (const d of ["right", "left", "down", "up"] as const) {
      const n = stepOnBridge(col, c.x, c.y, 0, d, heights, m.surf, m.bridges);
      if (n) push(n.x, n.y);
    }
  }
  return seen;
}

/** 은빛산 지도들 사이를 워프로 오가며 닿는 칸 전체 */
function reachWorld(starts: [string, Pt][]): Set<string> {
  const done = new Set<string>();
  const all = new Set<string>();
  const queue = [...starts];
  for (let i = 0; i < queue.length; i++) {
    const [id, p] = queue[i]!;
    if (done.has(key(id, p))) continue;
    done.add(key(id, p));
    const r = reachIn(id, p);
    for (const k of r) all.add(`${id}:${k}`);
    for (const w of info(id).m.warps) if (r.has(`${w.x},${w.y}`) && maps.has(w.target)) queue.push([w.target, w.to]);
  }
  return all;
}

describe("은빛산 연결(원작 공략 순서)", () => {
  it("지름길이 없다: 아래→위 산허리, 2층→3층, 위 산허리→정상 직행 워프가 없다", () => {
    const targets = (id: string) => new Set(maps.get(id)!.warps.map((w) => w.target));
    expect(targets("jh-5").has("jh-5-up")).toBe(false);
    expect(targets("jh-5-cave-2f").has("jh-5-cave-3f")).toBe(false);
    expect(targets("jh-5-up").has("jh-5-top")).toBe(false);
    expect(targets("jh-5-cave-3f").has("jh-5-top")).toBe(true);
  });
  it("모든 워프는 짝이 있어 되돌아올 수 있다(은빛산 안, 정상 줄 제외)", () => {
    for (const [id, m] of maps)
      for (const w of m.warps) {
        const dest = maps.get(w.target);
        if (!dest || ["jh-5-top"].includes(id)) continue;
        // 도착 칸 이웃(상하좌우) 중 하나가 id 로 돌아오는 워프 칸이어야 한다
        const back = dest.warps.filter((b) => b.target === id && Math.abs(b.x - w.to.x) + Math.abs(b.y - w.to.y) <= 1);
        expect(back.length, `${id} (${w.x},${w.y}) → ${w.target} (${w.to.x},${w.to.y})`).toBeGreaterThan(0);
      }
  });
  it("42번도로 쪽 아래 산허리와 28번도로 쪽 1층 입구 어느 쪽에서 출발해도 정상까지 걸어서 닿는다", () => {
    const top = maps.get("jh-5-top")!;
    for (const start of [["jh-5", maps.get("jh-5")!.start], ["jh-5-cave-1f", maps.get("jh-5-cave-1f")!.start]] as [string, Pt][]) {
      const r = reachWorld([start]);
      for (const need of ["jh-5-cave-1f:32,4", "jh-5-cave-2f:21,23", "jh-5-up:28,4", "jh-5-up:39,34", "jh-5-up:32,42", "jh-5-cave-2f:35,31", "jh-5-up:18,42", "jh-5-up:14,29", "jh-5-cave-3f:34,22", "jh-5-cave-3f:14,4"])
        expect(r.has(need), `${start[0]} 에서 ${need}`).toBe(true);
      expect(r.has(key("jh-5-top", top.start)), `${start[0]} 에서 정상`).toBe(true);
    }
  });
  it("1층 북동 작은 방(56,17)은 막다른 방이다: 거기서 1층 본방으로 걸어 못 간다", () => {
    const r = reachIn("jh-5-cave-1f", { x: 55, y: 17 });
    const start = maps.get("jh-5-cave-1f")!.start;
    expect(r.has(`${start.x},${start.y}`)).toBe(false);
  });
});
