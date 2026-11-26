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
  it("몰타르산 입구 방: 그림에 있는 계단은 위아래 칸이 걸어서 이어진다", () => {
    const m = bgMaps.find((b) => b.id === "jh-4-cave")!;
    const walk = (x: number, y: number) => m.rows[y]![x] === ".";
    // [계단 칸들의 x 범위, 계단 줄 범위]: 위 줄과 아래 줄도 걸을 수 있는 칸이어야 오르내릴 수 있다
    const stairs: Array<[number, number, number, number]> = [
      [21, 22, 37, 37], // 왼쪽 아래 방 계단(위 선반 ↔ 아래 나무 방)
      [61, 62, 39, 40], // 오른쪽 아래 방 계단(위 방 ↔ 아래 방)
      [75, 76, 43, 45], // 가장 오른쪽 기둥 방 계단
      [63, 64, 19, 27], // 오른쪽 위 방 ↔ 가운데 방 나무 계단
    ];
    for (const [x1, x2, y1, y2] of stairs) {
      for (let x = x1; x <= x2; x++) {
        for (let y = y1 - 1; y <= y2 + 1; y++) expect(walk(x, y), `(${x},${y})`).toBe(true);
      }
    }
  });
  it("42번도로: 열매나무 풀밭 입구에 풀베기 나무가 있고 베면 풀밭으로 들어간다", () => {
    const m = bgMaps.find((b) => b.id === "jh-4")!;
    expect(m.cutTrees).toContainEqual({ x: 41, y: 17 });
    const walk = (x: number, y: number) => m.rows[y]![x] === "." || m.rows[y]![x] === ",";
    // 나무 칸과 그 위(길)·아래(풀밭)가 모두 걸을 수 있는 칸이어야 베고 지나간다
    expect(walk(41, 16)).toBe(true);
    expect(walk(41, 17)).toBe(true);
    expect(walk(41, 18)).toBe(true);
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
