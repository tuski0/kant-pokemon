import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { goldenrodRail } from "../src/goldenrod-rail.js";
import { mapToScene, parseMap, stepOnGrid } from "../src/gridmap.js";
import { readPng, type Img } from "../src/png.js";
import { buildCollision } from "../src/town.js";

const scene = mapToScene(parseMap(readFileSync(new URL("../maps/jh-goldenrod.map", import.meta.url), "utf8")));
const bg = scene.bgs![0]!;
const source = readPng(fileURLToPath(new URL(`../../../data/assets/${bg.file}`, import.meta.url)));
const pixel = (img: Img, x: number, y: number) => {
  const i = (y * img.w + x) * 4;
  return Array.from(img.data.subarray(i, i + 4));
};

describe("금빛시티 고가철도", () => {
  it("월드 배치가 바뀌어도 보도는 발밑, 선로는 통로 위에 놓인다", () => {
    const { sprites, objects } = goldenrodRail({ ...bg, x: 140, y: 80 }, source, 24);
    expect(objects[0]).toMatchObject({ x: 195, y: 99, floor: true });
    expect(objects[1]).toEqual({ id: "goldenrodRail", x: 195, y: 99, b: 104, passage: { x: 1, y: 0, w: 5, h: 5 } });
    const road = sprites[0]!.img, rail = sprites[1]!.img;
    // 신고 좌표 (57,21) 중앙: 선로는 원래 픽셀, 아래에는 그늘진 보도. 바깥 길은 덮지 않는다.
    expect(pixel(rail, 60, 60)).toEqual(pixel(source, bg.sx + 57 * 16 + 8, bg.sy + 21 * 16 + 8));
    expect(pixel(road, 60, 60)).toEqual(pixel(source, 927, 388));
    for (const img of [road, rail]) for (const y of [0, 119]) expect(pixel(img, 60, y)[3]).toBe(0);
  });

  it("다섯 열 모두 남북 왕복 가능하며 양쪽 교각으로는 진입할 수 없다", () => {
    const col = buildCollision(scene);
    for (let y = 18; y < 24; y++) for (let x = 56; x <= 60; x++) {
      expect(stepOnGrid(col, x, y, "down", scene.heights)).toEqual({ x, y: y + 1 });
      expect(stepOnGrid(col, x, y + 1, "up", scene.heights)).toEqual({ x, y });
    }
    for (let y = 19; y <= 23; y++) {
      expect(stepOnGrid(col, 56, y, "left", scene.heights)).toBeNull();
      expect(stepOnGrid(col, 60, y, "right", scene.heights)).toBeNull();
    }
  });
});
