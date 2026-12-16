import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { layoutAll, layoutWorld, mapToScene, MapSyntaxError, parseMap, stepOnGrid, validateMap, validateWarps, validateWorld, warpAt, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const real = readdirSync(mapsDir)
  .filter((f) => f.endsWith(".map") && !f.startsWith("_"))
  .map((f) => parseMap(readFileSync(join(mapsDir, f), "utf8")));
const byId = (id: string): GridMap => real.find((m) => m.id === id)!;

/** 6x5 방. 가장자리는 울타리. warp 줄을 extra 로 붙인다. 시작 칸 (2,2). */
const room = (id: string, extra: string, rows = ["ffffff", "f....f", "f....f", "f....f", "ffffff"]) =>
  parseMap(`id: ${id}\nname: 방\nregion: tc\nsection: 1\nstart: 2,2\n${extra}ground:\n${rows.join("\n")}\nend\n`);

describe("warp 줄 파서", () => {
  it("칸, 대상 지도, 도착 칸, 바라보는 방향(기본 위)을 읽는다", () => {
    const m = room("a", "warp: 1,1 -> b 3,2 left\nwarp: 2,3 -> b 1,1\n");
    expect(m.warps).toEqual([
      { x: 1, y: 1, target: "b", to: { x: 3, y: 2 }, dir: "left" },
      { x: 2, y: 3, target: "b", to: { x: 1, y: 1 }, dir: "up" },
    ]);
  });
  it("형식이 틀리면 예외", () => {
    expect(() => room("a", "warp: 1,1 -> b\n")).toThrow(MapSyntaxError);
    expect(() => room("a", "warp: 1,1 b 2,2\n")).toThrow(MapSyntaxError);
    expect(() => room("a", "warp: 1,1 -> b 2,2 sideways\n")).toThrow(MapSyntaxError);
  });
  it("warpAt 은 칸으로 워프를 찾는다", () => {
    const a = room("a", "warp: 1,1 -> b 3,2\n");
    expect(warpAt([a], "a", { x: 1, y: 1 })?.target).toBe("b");
    expect(warpAt([a], "a", { x: 2, y: 1 })).toBeNull();
    expect(warpAt([a], "x", { x: 1, y: 1 })).toBeNull();
  });
});

describe("워프 검증", () => {
  it("걸을 수 없는 칸·지도 밖·중복·자기 자신 워프는 오류", () => {
    expect(validateMap(room("a", "warp: 0,0 -> b 1,1\n")).join()).toContain("걸을 수 없다");
    expect(validateMap(room("a", "warp: 9,9 -> b 1,1\n")).join()).toContain("지도 밖");
    expect(validateMap(room("a", "warp: 1,1 -> b 1,1\nwarp: 1,1 -> c 1,1\n")).join()).toContain("둘 이상");
    expect(validateMap(room("a", "warp: 1,1 -> a 2,2\n")).join()).toContain("자기 자신");
  });
  it("가장자리의 걸을 수 있는 워프 칸은 연결·출구가 아니어도 된다", () => {
    const rows = ["ff.fff", "f....f", "f....f", "f....f", "ffffff"];
    expect(validateMap(room("a", "warp: 2,0 -> b 1,1\n", rows))).toEqual([]);
    expect(validateMap(room("a", "", rows)).join()).toContain("연결·출구가 아니다");
  });
  it("대상 지도·도착 칸 오류와 도착 칸이 워프 칸인 핑퐁을 잡는다", () => {
    expect(validateWorld([room("a", "warp: 1,1 -> b 1,1\n")]).join()).toContain("대상 지도가 없다");
    expect(validateWarps([room("a", "warp: 1,1 -> b 0,0\n"), room("b", "warp: 2,2 -> a 3,3\n")]).join()).toContain("도착 칸을 걸을 수 없다");
    expect(validateWarps([room("a", "warp: 1,1 -> b 9,9\n"), room("b", "")]).join()).toContain("도착 칸이 대상 지도 밖");
    expect(validateWarps([room("a", "warp: 1,1 -> b 2,2\n"), room("b", "warp: 2,2 -> a 3,3\n")]).join()).toContain("왔다갔다");
  });
  it("워프로 이어진 지도끼리 서로 닿지 못하면 오류(한쪽 길만 있는 경우)", () => {
    const a = room("a", "warp: 1,1 -> b 3,3\n");
    expect(validateWarps([a, room("b", "")]).join()).toContain("b 의 시작 칸에서 연결·워프로 a 의 시작 칸에 갈 수 없다");
    expect(validateWarps([a, room("b", "warp: 1,3 -> a 3,3\n")])).toEqual([]);
  });
});

describe("월드 배치(layoutAll)", () => {
  it("워프로만 이어진 덩어리는 기준 덩어리 오른쪽에 겹치지 않게 놓인다", () => {
    const a = room("a", "warp: 1,1 -> b 3,3\n");
    const b = room("b", "warp: 1,3 -> a 3,3\n");
    const c = room("c", "");
    const lay = layoutAll([a, b, c], "a", 7);
    expect(lay.errors).toEqual([]);
    expect(lay.origins.get("a")).toEqual({ x: 0, y: 0 });
    expect(lay.origins.get("b")).toEqual({ x: 6 + 7, y: 0 });
    expect(lay.origins.has("c")).toBe(false); // 워프로 닿지 않는 지도는 뺀다
  });
  it("world: 줄로 고정한 덩어리는 제자리에 놓이고 다른 덩어리의 자리는 그대로이며, 겹치면 오류", () => {
    const a = room("a", "warp: 1,1 -> p 3,3\nwarp: 2,1 -> b 3,3\n");
    const p = room("p", "world: 40,20\nwarp: 1,3 -> a 3,3\n");
    const b = room("b", "warp: 1,3 -> a 3,3\n");
    const free = layoutAll([a, b], "a", 7);
    const pinned = layoutAll([a, p, b], "a", 7);
    expect(pinned.errors).toEqual([]);
    expect(pinned.origins.get("p")).toEqual({ x: 40, y: 20 });
    // 고정 덩어리가 사이에 끼어도 b 의 자리는 고정이 없을 때와 같다
    expect(pinned.origins.get("b")).toEqual(free.origins.get("b"));
    expect(pinned.origins.get("a")).toEqual(free.origins.get("a"));
    const bad = layoutAll([a, room("p", "world: 3,2\nwarp: 1,3 -> a 3,3\n"), b], "a", 7);
    expect(bad.errors.join()).toContain("겹친다");
    expect(() => parseMap("id: z\nname: z\nregion: tc\nsection: 1\nstart: 1,1\nworld: x\nground:\n...\nend\n")).toThrow();
  });
  it("실제 지도: 모든 지도가 놓이고 어느 두 지도도 겹치지 않는다", () => {
    const lay = layoutAll(real, "tc-town");
    expect(lay.errors).toEqual([]);
    expect([...lay.origins.keys()].sort()).toEqual(real.map((m) => m.id).sort());
    const rects = real.map((m) => ({ id: m.id, ...lay.origins.get(m.id)!, w: m.rows[0]!.length, h: m.rows.length }));
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const b = rects[j]!;
        expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${a.id} 와 ${b.id} 겹침`).toBe(false);
      }
    // 동굴과 ④ 쪽 길은 ③ 과 걷기 연결이 없다(워프로만 이어짐)
    const groups = layoutWorld(real).groups;
    expect(groups.get("tc-cave-1")).not.toBe(groups.get("tc-3"));
    expect(groups.get("tc-4")).not.toBe(groups.get("tc-3"));
  });
  it("월드 크기(둘레 숲 포함)가 서버 위치 좌표 상한 안이다", () => {
    const PRESENCE_MAX_COORD = 1023; // packages/shared 의 PRESENCE_MAX_COORD(서버 위치 좌표 상한)와 같다
    const lay = layoutAll(real, "tc-town");
    const maxX = Math.max(...real.map((m) => lay.origins.get(m.id)!.x + m.rows[0]!.length));
    const maxY = Math.max(...real.map((m) => lay.origins.get(m.id)!.y + m.rows.length));
    expect(maxX + 20).toBeLessThanOrEqual(PRESENCE_MAX_COORD + 1);
    expect(maxY + 20).toBeLessThanOrEqual(PRESENCE_MAX_COORD + 1);
  });
  it("월드 크기가 좌표 상한(1024칸)을 넘지 않는다(바닥 그림은 72칸 조각으로 나뉘므로 한 장 크기 한도는 없다)", () => {
    const lay = layoutAll(real, "tc-town");
    const maxX = Math.max(...real.map((m) => lay.origins.get(m.id)!.x + m.rows[0]!.length));
    const maxY = Math.max(...real.map((m) => lay.origins.get(m.id)!.y + m.rows.length));
    expect(maxX + 20).toBeLessThanOrEqual(1024);
    expect(maxY + 20).toBeLessThanOrEqual(1024);
  });
});

describe("태초 동굴 연결", () => {
  it("전체 월드 검증이 통과한다(워프 연결성 포함)", () => {
    expect(validateWorld(real)).toEqual([]);
  }, 30_000); // 월드 전체 검사라 느리다(지도가 늘어 기본 5초를 넘김)
  it("워프 짝: ③ 동굴 입구 -> 동굴, 동굴 입구 칸 3개 -> ③, 동굴 출구 3칸 -> ④ 쪽 길, 그 길 끝 -> 동굴 출구", () => {
    expect(byId("tc-3").warps.filter((w) => w.target === "tc-cave-1")).toEqual([{ x: 90, y: 5, target: "tc-cave-1", to: { x: 7, y: 42 }, dir: "up" }]);
    const cave = byId("tc-cave-1");
    expect(cave.warps.filter((w) => w.y === 43).map((w) => [w.x, w.target, w.to, w.dir])).toEqual([6, 7, 8].map((x) => [x, "tc-3", { x: 90, y: 6 }, "down"]));
    expect(cave.warps.filter((w) => w.y === 0).map((w) => [w.x, w.target, w.to])).toEqual([49, 50, 51].map((x) => [x, "tc-4-link-a", { x: 1, y: 1 }]));
    expect(byId("tc-4-link-a").warps).toEqual([{ x: 1, y: 2, target: "tc-cave-1", to: { x: 50, y: 1 }, dir: "down" }]);
  });
  it("동굴 지도: 이름, 56x44, 표지판 없음, 입구 앞 칸에서 출구 칸까지 걸어간다", () => {
    const cave = byId("tc-cave-1");
    expect(cave.name).toBe("태초 동굴");
    expect([cave.rows[0]!.length, cave.rows.length]).toEqual([56, 44]);
    expect(cave.signs).toEqual([]);
    const col = buildCollision(mapToScene(cave));
    const seen = new Set(["7,42"]);
    const queue: [number, number][] = [[7, 42]];
    for (let i = 0; i < queue.length; i++) {
      const [x, y] = queue[i]!;
      for (const d of ["up", "down", "left", "right"] as const) {
        const n = stepOnGrid(col, x, y, d);
        if (n && !seen.has(`${n.x},${n.y}`)) {
          seen.add(`${n.x},${n.y}`);
          queue.push([n.x, n.y]);
        }
      }
    }
    for (const x of [49, 50, 51]) expect(seen.has(`${x},0`), `출구 ${x},0`).toBe(true);
  });
  it("③ 동굴 입구 위 줄(옛 연결 통로)은 막혀 있고 워프 칸은 걸을 수 있다", () => {
    const col = buildCollision(mapToScene(byId("tc-3")));
    for (let y = 0; y <= 4; y++) expect(col[y]![90], `tc-3 (90,${y})`).toBe("#");
    expect(".gD".includes(col[5]![90]!)).toBe(true);
  });
  it("동굴 구간 번호가 3 이라 풀 칸 만남 요청이 유효하다(출현 표는 ③ 것을 그대로 씀)", () => {
    expect(byId("tc-cave-1").section).toBe("3");
  });
});
