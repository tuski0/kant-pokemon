import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap, validateWorld, layoutWorld, type GridMap } from "../src/gridmap.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const load = (id: string): GridMap => parseMap(readFileSync(join(mapsDir, `${id}.map`), "utf8"));
const ids = ["plaza", "tc-1", "tc-town", "tc-2-link-h", "tc-2-link-v", "tc-2", "tc-3-link", "tc-3", "tc-4-link-a", "tc-4-link-h", "tc-4-link-b", "tc-4"];
const maps = ids.map(load);

describe("태초 지역 ②·③ 지도", () => {
  it("각 지도 검증을 통과한다", () => {
    for (const m of maps) expect(validateMap(m), m.id).toEqual([]);
  });
  it("지도 사이 연결 짝과 월드 배치가 맞다", () => {
    expect(validateWorld(maps)).toEqual([]);
  });
  it("태초마을 서쪽 → ② → ③ 으로 이어진다", () => {
    const town = load("tc-town");
    const tc2 = load("tc-2");
    const tc3 = load("tc-3");
    expect(town.connects.some((c) => c.dir === "left" && c.target === "tc-2-link-h")).toBe(true);
    expect(tc2.connects.map((c) => c.target).sort()).toEqual(["tc-2-link-v", "tc-3-link"]);
    expect(tc3.connects.map((c) => c.target).sort()).toEqual(["tc-3-link", "tc-4-link-a"]);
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
