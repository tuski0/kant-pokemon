import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap, validateWorld, layoutAll, type GridMap } from "../src/gridmap.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const load = (id: string): GridMap => parseMap(readFileSync(join(dir, `${id}.map`), "utf8"));
const all = readdirSync(dir).filter((f) => f.endsWith(".map") && !f.startsWith("_")).map((f) => load(f.replace(".map", "")));
const town = load("jh-town");
const route = load("jh-1");

describe("연두 도라지시티", () => {
  it("원작 크기 64x72, 지도 검증 통과", () => {
    expect(town.rows.length).toBe(72);
    expect(town.rows.every((r) => r.length === 64)).toBe(true);
    expect(validateMap(town)).toEqual([]);
  });
  it("31번도로와 서로 워프로 이어진다(왕복 짝, 도착 칸은 워프 칸이 아님)", () => {
    for (const w of route.warps.filter((w) => w.target === "jh-town")) {
      expect(town.warps.some((b) => b.x === w.to.x + 1 && b.y === w.to.y)).toBe(true);
    }
    for (const w of town.warps) {
      expect(w.target).toBe("jh-1");
      expect(route.warps.some((r) => r.x === w.to.x && r.y === w.to.y)).toBe(false);
    }
    expect(validateWorld(all)).toEqual([]);
    expect(layoutAll(all, "tc-town").origins.has("jh-town")).toBe(true);
  });
  it("센터·상점 문은 기존 실내를 쓰고, 아직 없는 체육관 문은 태초 체육관 실내로 열리지 않는다", () => {
    const names = town.doors.map((d) => d.name);
    expect(names.some((n) => n.includes("센터"))).toBe(true);
    expect(names.some((n) => n.includes("상점"))).toBe(true);
    expect(names.some((n) => n.includes("체육관"))).toBe(false);
    expect(town.buildings.filter((b) => b.id === "gymFlying").length).toBe(1);
  });
});
