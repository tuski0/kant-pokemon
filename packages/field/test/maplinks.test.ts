import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap } from "../src/gridmap.js";
import { baseMapId, computeLinks, mergeSpots } from "../src/maplinks.js";

const grid = (w: number, h: number) => Array.from({ length: h }, () => ".".repeat(w)).join("\n");
const mk = (id: string, w: number, h: number, extra: string[] = []) =>
  parseMap(["id: " + id, "name: " + id, "region: tc", "section: 1", "start: 1,1", ...extra, "ground:", grid(w, h), "end"].join("\n"));

describe("baseMapId", () => {
  it("본 지도가 있는 조각만 본 지도 id 로 바꾼다", () => {
    const ids = new Set(["tc-2", "tc-2-link-h", "x-link"]);
    expect(baseMapId("tc-2-link-h", ids)).toBe("tc-2");
    expect(baseMapId("tc-2", ids)).toBe("tc-2");
    expect(baseMapId("x-link", ids)).toBe("x-link");
  });
});

describe("mergeSpots", () => {
  it("맞닿은 칸은 하나로, 떨어진 칸은 따로", () => {
    expect(mergeSpots([{ x: 4, y: 3, w: 1, h: 1 }, { x: 5, y: 3, w: 1, h: 1 }, { x: 9, y: 3, w: 1, h: 1 }])).toEqual([
      { x: 4, y: 3, w: 2, h: 1 },
      { x: 9, y: 3, w: 1, h: 1 },
    ]);
  });
});

describe("computeLinks", () => {
  it("connect 는 가장자리 칸 범위, warp 는 칸 하나(맞닿으면 묶음)로 양쪽 지도에 출구가 생긴다", () => {
    const a = mk("a", 10, 6, ["connect: right 2-3 -> b +0", "warp: 0,4 -> c 1,1", "warp: 0,5 -> c 1,1", "warp: 5,0 -> c 3,3"]);
    const b = mk("b", 8, 6, ["connect: left 2-3 -> a +0"]);
    const c = mk("c", 6, 6, ["warp: 1,1 -> a 1,4"]);
    const { exits } = computeLinks([a, b, c]);
    expect(exits.find((e) => e.map === "a" && e.target === "b")).toEqual({ map: "a", target: "b", kind: "connect", spots: [{ x: 9, y: 2, w: 1, h: 2 }] });
    expect(exits.find((e) => e.map === "b" && e.target === "a")?.spots).toEqual([{ x: 0, y: 2, w: 1, h: 2 }]);
    const ac = exits.find((e) => e.map === "a" && e.target === "c")!;
    expect(ac.kind).toBe("warp");
    expect(ac.spots).toEqual([{ x: 0, y: 4, w: 1, h: 2 }, { x: 5, y: 0, w: 1, h: 1 }]);
    expect(exits.find((e) => e.map === "c")?.target).toBe("a");
  });

  it("물로만 직접 이어지는 출구에만 파도타기 조건을 붙인다", () => {
    const a = mk("a", 6, 6, ["surf: yes", "connect: right 2-3 -> b +0"]);
    const b = mk("b", 6, 6);
    const requirement = (maps: readonly (typeof a)[], water: (x: number, y: number) => boolean) =>
      computeLinks(maps, (_id, { x, y }) => water(x, y)).exits[0]?.requirement;

    expect(requirement([a, b], (x) => x === 5)).toBe("surf");
    expect(requirement([a, b], (x, y) => x === 5 && y === 2)).toBeUndefined();
    const alsoWarp = mk("a", 6, 6, ["surf: yes", "connect: right 2-3 -> b +0", "warp: 1,1 -> b 1,1"]);
    expect(requirement([alsoWarp, b], (x) => x === 5)).toBeUndefined();
  });

  it("연결 구간 조각 너머의 지도까지 건너 이웃으로 센다(자기 자신은 뺀다)", () => {
    const p = mk("p", 10, 10, ["connect: down 4-5 -> p-link +0"]);
    const link = mk("p-link", 6, 4, ["connect: up 4-5 -> p +0", "connect: down 1-2 -> q +3"]);
    const q = mk("q", 10, 10, ["connect: up 4-5 -> p-link -3"]);
    const { exits, attach } = computeLinks([p, link, q]);
    expect(exits.map((e) => `${e.map}->${e.target}`).sort()).toEqual(["p->q", "q->p"]);
    expect(exits.find((e) => e.map === "p")?.spots).toEqual([{ x: 4, y: 9, w: 2, h: 1 }]);
    expect(attach).toEqual([{ id: "p-link", map: "p", x: 4, y: 9 }]);
  });

  it("조각으로 가는 워프는 본 지도로 센다", () => {
    const cave = mk("cave", 6, 6, ["warp: 2,0 -> r-link 1,1"]);
    const r = mk("r", 8, 8, ["connect: right 3-3 -> r-link +0"]);
    const link = mk("r-link", 4, 4, ["connect: left 3-3 -> r +0", "warp: 1,1 -> cave 2,1"]);
    const { exits } = computeLinks([cave, r, link]);
    expect(exits.find((e) => e.map === "cave")?.target).toBe("r");
    expect(exits.find((e) => e.map === "r")).toMatchObject({ target: "cave", kind: "connect" });
  });

  it("실제 지도: 알프의 유적은 32번도로·42번도로로 나가고 태초 ④ 는 산 동굴·⑤ 섬으로 나간다", () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
    const maps = readdirSync(dir).filter((f) => f.endsWith(".map") && !f.startsWith("_")).sort().map((f) => parseMap(readFileSync(join(dir, f), "utf8")));
    const { exits, attach } = computeLinks(maps);
    const to = (id: string) => exits.filter((e) => e.map === id).map((e) => e.target).sort();
    expect(to("jh-3")).toEqual(["jh-2", "jh-4", "jh-union-b1f"]);
    expect(to("tc-4")).toEqual(["tc-5", "tc-cave-1"]);
    expect(to("tc-2")).toEqual(["tc-3", "tc-town"]);
    expect(attach.map((a) => a.id)).toEqual(["tc-2-link-h", "tc-2-link-v", "tc-3-link", "tc-4-link-a", "tc-4-link-b", "tc-4-link-h"]);
    // 모든 출구의 이웃 지도와 칸 범위가 실제로 있고, 서로 돌아오는 출구가 있다.
    for (const e of exits) {
      const m = maps.find((x) => x.id === e.map)!;
      expect(maps.some((x) => x.id === e.target), `${e.map}->${e.target}`).toBe(true);
      expect(exits.some((b) => b.map === e.target && b.target === e.map), `돌아오는 출구 ${e.map}->${e.target}`).toBe(true);
      for (const s of e.spots) {
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.y).toBeGreaterThanOrEqual(0);
        expect(s.x + s.w).toBeLessThanOrEqual(m.rows[0]!.length);
        expect(s.y + s.h).toBeLessThanOrEqual(m.rows.length);
      }
    }
  });
});

describe("indoor 지시어", () => {
  it("indoor: yes 면 안쪽 지도, 없으면 아니다", () => {
    expect(mk("a", 3, 3).indoor).toBe(false);
    expect(mk("a", 3, 3, ["indoor: yes"]).indoor).toBe(true);
  });
  it("동굴·지하층 지도에만 indoor 가 있다", () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
    const ind = readdirSync(dir).filter((f) => f.endsWith(".map")).filter((f) => parseMap(readFileSync(join(dir, f), "utf8")).indoor).map((f) => f.replace(".map", ""));
    expect(ind).toEqual(["champion-road-1", "champion-road-2", "champion-road-3", "jh-4-base", "jh-4-cave", "jh-4-low", "jh-4-up", "jh-5-cave-1f", "jh-5-cave-2f", "jh-5-cave-3f", "jh-5-cave-belt", "jh-5-cave-moltres", "jh-dark-1", "jh-dark-2", "jh-union-1f", "jh-union-b1f-s", "jh-union-b1f", "jh-union-b2f", "tc-5-cave-1e", "tc-5-cave-1w", "tc-5-cave-b1", "tc-5-cave-b2", "tc-5-cave-b3", "tc-5-cave-b4", "tc-cave-1"]);
  });
});
