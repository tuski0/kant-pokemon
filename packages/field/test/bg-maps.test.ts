import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap } from "../src/gridmap.js";
import { mapToScene } from "../src/gridmap.js";
import { readPng } from "../src/png.js";

const here = dirname(fileURLToPath(import.meta.url));
const mapsDir = join(here, "../maps");
const assets = join(here, "../../../data/assets");
const bgMaps = readdirSync(mapsDir)
  .filter((f) => f.endsWith(".map"))
  .map((f) => parseMap(readFileSync(join(mapsDir, f), "utf8")))
  .filter((m) => m.bg);

describe("원작 그림 바닥(bg:) 지도", () => {
  it("연두 ⑤ 은빛산 세 장은 원작 그림을 바닥으로 쓴다", () => {
    expect(bgMaps.map((m) => m.id).sort()).toEqual(expect.arrayContaining(["jh-5", "jh-5-top", "jh-5-up"]));
  });
  for (const m of bgMaps) {
    it(`${m.id}: 그림 파일이 있고 칸 수만큼 들어 있다`, () => {
      const img = readPng(join(assets, m.bg!.file));
      const cols = m.rows[0]!.length;
      expect(m.bg!.sx + cols * 16).toBeLessThanOrEqual(img.w + 8);
      expect(m.bg!.sy + m.rows.length * 16).toBeLessThanOrEqual(img.h + 8);
    });
    it(`${m.id}: 장면에 bgs 가 한 영역으로 실린다`, () => {
      const scene = mapToScene(m);
      expect(scene.bgs).toEqual([{ file: m.bg!.file, sx: m.bg!.sx, sy: m.bg!.sy, x: 0, y: 0, w: m.rows[0]!.length, h: m.rows.length }]);
    });
  }
});
