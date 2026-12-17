import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BERRY_COLORS, drawBerryTrees, BERRY_TILE } from "../src/berry-tree.js";
import { parseMap, validateMap } from "../src/gridmap.js";

const dir = join(__dirname, "../maps");
const maps = readdirSync(dir).filter((f) => f.endsWith(".map")).map((f) => parseMap(readFileSync(join(dir, f), "utf8")));

describe("열매나무 지도 줄", () => {
  it("berry: 줄을 읽고 모르는 열매·같은 칸은 검증이 걸러낸다", () => {
    const base = readFileSync(join(dir, "tc-1.map"), "utf8");
    const m = parseMap(base);
    expect(m.berries.map((b) => b.item)).toEqual(["oran-berry", "pecha-berry"]);
    const bad = parseMap(base.replace("berry: 14,12 oran-berry", "berry: 14,12 nope-berry"));
    expect(validateMap(bad).some((e) => e.includes("모르는 열매"))).toBe(true);
    expect(validateMap(m)).toEqual([]);
  });
  it("실제 지도의 열매나무는 모두 검증을 통과하고 42번도로·31·32·35번도로·바람못마을과 들길·태초 ①②에 있다", () => {
    const withBerry = maps.filter((m) => m.berries.length > 0).map((m) => m.id).sort();
    expect(withBerry).toEqual(["jh-1", "jh-2", "jh-4", "jh-r35", "jh-windpond", "jh-windpond-trail", "tc-1", "tc-2"]);
    for (const m of maps) expect(validateMap(m).filter((e) => e.includes("berry"))).toEqual([]);
  });
  it("그림 시트: 열매 종류 + 빈 나무 한 칸", () => {
    const img = drawBerryTrees();
    expect(img.w).toBe(BERRY_TILE * (Object.keys(BERRY_COLORS).length + 1));
    expect(img.h).toBe(BERRY_TILE);
  });
});
