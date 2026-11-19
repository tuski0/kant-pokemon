import { describe, expect, it } from "vitest";
import {
  MAP_H, MAP_W, PLAZA, REGIONS, buildWorldMap, getRegion, locateCell,
  TERRAIN_INFO, plazaCell, regionByGeneration, regionByTownIdentifier, sectionsOf, townCell,
} from "./world.js";

// gamedata 의 TOWN_IDENTIFIERS(1~5세대) 와 같아야 한다(packages/gamedata/src/build.ts).
const GAMEDATA_TOWNS = ["pallet-town", "new-bark-town", "littleroot-town", "twinleaf-town", "nuvema-town"];

describe("세계 설계도", () => {
  it("지역은 5개, 세대는 1~5가 하나씩", () => {
    expect(REGIONS).toHaveLength(5);
    expect(REGIONS.map((r) => r.generation).sort()).toEqual([1, 2, 3, 4, 5]);
  });
  it("마을 식별자가 gamedata 5곳과 일치", () => {
    expect(REGIONS.map((r) => r.townIdentifier).sort()).toEqual([...GAMEDATA_TOWNS].sort());
    expect(regionByTownIdentifier("pallet-town")?.id).toBe("tc");
    expect(regionByTownIdentifier("postwick")).toBeUndefined();
    expect(regionByGeneration(3)?.townIdentifier).toBe("littleroot-town");
  });
  it("각 지역은 구간 5개, 레벨이 구간 순서대로 오른다", () => {
    for (const r of REGIONS) {
      const s = sectionsOf(r);
      expect(s.map((x) => x.no)).toEqual([1, 2, 3, 4, 5]);
      for (let i = 0; i < 5; i++) {
        expect(s[i]!.levelMin).toBeLessThanOrEqual(s[i]!.levelMax);
        if (i > 0) {
          expect(s[i]!.levelMin).toBeGreaterThanOrEqual(s[i - 1]!.levelMin);
          expect(s[i]!.levelMax).toBeGreaterThan(s[i - 1]!.levelMax);
        }
      }
      expect(s[0]!.levelMin).toBe(3);
      expect(s[4]!.levelMax).toBe(70);
    }
  });
  it("모든 지역에 풀숲·동굴·물·폭포가 하나 이상", () => {
    for (const r of REGIONS) {
      const cats = new Set(r.sections.flatMap((s) => s.terrains.map((t) => TERRAIN_INFO[t].category)));
      for (const c of ["grass", "cave", "water", "waterfall"] as const) expect(cats.has(c), r.id + " " + c).toBe(true);
    }
  });
  it("지역마다 구간 구성이 서로 다르다", () => {
    expect(new Set(REGIONS.map((r) => r.sections.map((s) => s.name).join("|"))).size).toBe(5);
  });
  it("체육관 타입은 지역마다 다르다", () => {
    expect(new Set(REGIONS.map((r) => r.gymType)).size).toBe(5);
    expect(PLAZA.championRoadBadges).toBe(5);
  });
});

describe("세계 지도", () => {
  const map = buildWorldMap();
  it("64x40 칸", () => {
    expect(map.width).toBe(MAP_W);
    expect(map.height).toBe(MAP_H);
    expect(map.rows).toHaveLength(40);
    expect(map.rows.every((r) => r.length === 64)).toBe(true);
    expect(map.regionAt).toHaveLength(64 * 40);
  });
  it("마을 칸과 광장 칸이 제자리에 있다", () => {
    for (const r of REGIONS) {
      const c = townCell(r.id);
      expect(map.rows[c.y]![c.x]).toBe("Y");
      expect(locateCell(map, c.x, c.y).region).toBe(r.id);
    }
    const p = plazaCell();
    expect(map.rows[p.y]![p.x]).toBe("K");
  });
  it("구간 1~5 칸이 모든 지역에 있다", () => {
    for (const r of REGIONS) {
      const found = new Set<number>();
      for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
        const l = locateCell(map, x, y);
        if (l.region === r.id && l.section) found.add(l.section);
      }
      expect([...found].sort()).toEqual([1, 2, 3, 4, 5]);
    }
  });
  it("범위 밖은 null", () => {
    expect(locateCell(map, -1, 0)).toEqual({ region: null, section: null });
  });
  it("광장에서 각 지역 마지막 구간까지 길 칸이 끊김 없이 이어진다(바다는 뱃길)", () => {
    const start = plazaCell();
    const seen = new Set<number>([start.y * MAP_W + start.x]);
    const queue = [start];
    while (queue.length) {
      const c = queue.pop()!;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H || !map.roadAt[y * MAP_W + x] || seen.has(y * MAP_W + x)) continue;
        seen.add(y * MAP_W + x);
        queue.push({ x, y });
      }
    }
    for (const r of REGIONS) {
      const reached = new Set<number>();
      for (const i of seen) if (map.regionAt[i] === r.id && map.sectionAt[i]) reached.add(map.sectionAt[i]!);
      expect([...reached].sort(), r.id).toEqual([1, 2, 3, 4, 5]);
      const tc = townCell(r.id);
      expect(seen.has(tc.y * MAP_W + tc.x), r.id + " town").toBe(true);
    }
  });
  it("마을은 구간 1과 2 사이에 있다(광장에서의 평균 거리)", () => {
    for (const r of REGIONS) {
      const avg = (f: (i: number) => boolean) => {
        let s = 0, n = 0;
        for (let i = 0; i < MAP_W * MAP_H; i++) if (map.regionAt[i] === r.id && f(i)) { s += Math.hypot(i % MAP_W - 32, ((Math.floor(i / MAP_W)) - 20) * 1.35); n++; }
        return s / n;
      };
      const s1 = avg((i) => map.sectionAt[i] === 1);
      const s2 = avg((i) => map.sectionAt[i] === 2);
      const tw = avg((i) => map.rows[Math.floor(i / MAP_W)]![i % MAP_W] === "T");
      expect(s1).toBeLessThan(tw);
      expect(tw).toBeLessThan(s2);
    }
  });
  it("길막기·동굴·구간 표시가 있다", () => {
    expect(map.markers.some((m) => m.kind === "cave")).toBe(true);
    expect(map.markers.filter((m) => m.kind === "section")).toHaveLength(25);
    for (const k of ["cut", "strength", "surf", "waterfall"]) expect(map.markers.some((m) => m.kind === k)).toBe(true);
  });
});

import { PICKS, cellLit, pickAtCell, sectionOrderText, stepPick } from "./world.js";
describe("타운맵 지역 고르기", () => {
  const map = buildWorldMap();
  it("고를 것은 6개(광장 + 5지역)", () => {
    expect(PICKS).toHaveLength(6);
    expect(PICKS[0]).toBe("plaza");
    expect(new Set(PICKS).size).toBe(6);
  });
  it("방향키는 3x2 격자를 옮기고 가장자리에서 멈춘다", () => {
    expect(stepPick(PICKS[0]!, "left")).toBe(PICKS[0]);
    expect(stepPick(PICKS[0]!, "up")).toBe(PICKS[0]);
    expect(stepPick(PICKS[0]!, "right")).toBe(PICKS[1]);
    expect(stepPick(PICKS[0]!, "down")).toBe(PICKS[3]);
    expect(stepPick(PICKS[5]!, "right")).toBe(PICKS[5]);
    expect(stepPick(PICKS[5]!, "down")).toBe(PICKS[5]);
    expect(stepPick(PICKS[5]!, "left")).toBe(PICKS[4]);
    expect(stepPick(PICKS[5]!, "up")).toBe(PICKS[2]);
  });
  it("지도 칸은 광장·지역으로 나뉘고 바다는 null", () => {
    const pl = plazaCell();
    expect(pickAtCell(map, pl.x, pl.y)).toBe("plaza");
    for (const r of REGIONS) {
      const t = townCell(r.id);
      expect(pickAtCell(map, t.x, t.y)).toBe(r.id);
    }
    expect(pickAtCell(map, 0, 0)).toBeNull();
    expect(pickAtCell(map, -1, 0)).toBeNull();
  });
  it("밝은 칸은 고른 것에만 속한다", () => {
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const p = pickAtCell(map, x, y);
        for (const k of PICKS) expect(cellLit(map, k, x, y)).toBe(p === k);
      }
    }
  });
  it("구간 순서 한 줄", () => {
    const r = REGIONS.find((q) => q.id === "tc")!;
    expect(sectionOrderText(r)).toBe("① 입구 풀숲 → 마을 → ② 숲 → ③ 산 동굴 → ④ 해변과 폭포 → ⑤ 먼 바다 섬");
  });
});
