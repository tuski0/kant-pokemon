import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap } from "../src/gridmap.js";
import { drawBoulder, ROCK_SIZE } from "../src/rock-smash.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const text = (id: string) => readFileSync(join(mapsDir, `${id}.map`), "utf8");

describe("폭포(waterfall:)", () => {
  const cave = parseMap(text("jh-4-cave"));
  it("몰타르산 입구 방에 폭포 직사각형이 있고 검증을 통과한다", () => {
    expect(cave.waterfalls).toEqual([{ x0: 33, y0: 21, x1: 47, y1: 26 }]);
    expect(validateMap(cave)).toEqual([]);
  });
  it("아래 줄이 물이 아니면 오류", () => {
    const bad = parseMap(text("jh-4-cave").replace("waterfall: 33,21-47,26", "waterfall: 33,21-47,25"));
    expect(validateMap(bad).join()).toContain("아래 줄");
  });
  it("폭포 칸이 걸을 수 있으면 오류", () => {
    const bad = parseMap(text("jh-4-cave").replace("waterfall: 33,21-47,26", "waterfall: 33,15-47,17"));
    expect(validateMap(bad).join()).toContain("막힌 칸이어야 한다");
  });
  it("형식이 틀리면 구문 오류", () => {
    expect(() => parseMap(text("jh-4-cave").replace("waterfall: 33,21-47,26", "waterfall: 33,21"))).toThrow(/waterfall 형식/);
  });
});

describe("괴력 바위(boulder:)", () => {
  const silver = parseMap(text("jh-5"));
  it("은빛산에 괴력 바위 6개가 있고 검증을 통과한다", () => {
    expect(silver.boulders).toHaveLength(6);
    expect(validateMap(silver)).toEqual([]);
  });
  it("걸을 수 없는 칸에 놓으면 오류", () => {
    const bad = parseMap(text("jh-5").replace("boulder: 44,65", "boulder: 0,0"));
    expect(validateMap(bad).join()).toContain("boulder (0,0)");
  });
  it("그림은 24x24 이고 투명 배경이 있다", () => {
    const img = drawBoulder();
    expect([img.w, img.h]).toEqual([ROCK_SIZE, ROCK_SIZE]);
    expect(img.data[3]).toBe(0);
    expect(img.data.some((_, i) => i % 4 === 3 && img.data[i] === 255)).toBe(true);
  });
});

describe("눈 바위(rockFloorSnow)", () => {
  it("높이가 있어도 흙바닥으로 바뀌지 않아 은빛산 위 산허리 바닥이 눈 글자로 남는다", () => {
    const silver = parseMap(text("jh-5"));
    expect(silver.legend["q"]).toBe("rockFloorSnow");
    expect(silver.rows.some((r) => r.includes("q"))).toBe(true);
  });
});
