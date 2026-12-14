// pnpm exec tsx scripts/raw-grid.ts <bg.png> <yoff> <x0> <y0> <x1> <y1> <배율> <out.png> [막힌칸 col 겹치기: 지도id]
// 원작 바닥 그림의 한 구역을 칸 격자(1칸 = 16*배율 px, 5칸마다 굵게)와 함께 확대 저장한다.
import { readFileSync } from "node:fs";
import { readPng, scaleNearest, writePng } from "../src/png.js";
import { mapToScene, parseMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
const [bg, yoffS, x0S, y0S, x1S, y1S, kS, out, mapId] = process.argv.slice(2);
const [yoff, x0, y0, x1, y1, k] = [yoffS, x0S, y0S, x1S, y1S, kS].map(Number) as number[];
const src = readPng(bg!);
const T = 16 * k!;
const w = (x1! - x0!) * 16, h = (y1! - y0!) * 16;
const crop = { w, h, data: new Uint8Array(w * h * 4) } as any;
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const si = ((yoff! + y0! * 16 + y) * src.w + x0! * 16 + x) * 4, di = (y * w + x) * 4;
  for (let c = 0; c < 4; c++) crop.data[di + c] = src.data[si + c]!;
}
const img = scaleNearest(crop, w * k!, h * k!);
if (mapId) {
  const col = buildCollision(mapToScene(parseMap(readFileSync(`maps/${mapId}.map`, "utf8"))));
  for (let ty = y0!; ty < y1!; ty++) for (let tx = x0!; tx < x1!; tx++) {
    const c = col[ty]?.[tx];
    const rgb = c === "#" ? [255, 0, 0] : "v<>".includes(c ?? "#") ? [255, 140, 0] : c === "^" ? [0, 255, 0] : c === "~" ? [0, 120, 255] : null;
    if (!rgb) continue;
    // 막힌 칸(빨강)·턱(주황)·계단(초록)·물(파랑): 모서리 작은 점만(그림을 가리지 않게)
    const sz = k! >= 3 ? 8 : 5;
    for (let dy = 0; dy < sz; dy++) for (let dx = 0; dx < sz; dx++) {
      const i = (((ty - y0!) * T + 2 + dy) * img.w + (tx - x0!) * T + 2 + dx) * 4;
      img.data[i] = rgb[0]!; img.data[i + 1] = rgb[1]!; img.data[i + 2] = rgb[2]!;
    }
  }
}
for (let x = 0; x < img.w; x++) for (let y = 0; y < img.h; y++) {
  const gx = x % T === 0, gy = y % T === 0;
  if (!gx && !gy) continue;
  const bold = (gx && ((x / T + x0!) % 5 === 0)) || (gy && ((y / T + y0!) % 5 === 0));
  const i = (y * img.w + x) * 4;
  img.data[i] = bold ? 255 : 0; img.data[i + 1] = bold ? 255 : 0; img.data[i + 2] = bold ? 0 : 0;
}
writePng(out!, img);
