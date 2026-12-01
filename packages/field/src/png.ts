// 아주 작은 RGBA 이미지 도구(Node 전용). pngjs로 읽고 쓴다.
import { PNG } from "pngjs";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export interface Img {
  w: number;
  h: number;
  data: Uint8Array; // RGBA
}

export function makeImg(w: number, h: number): Img {
  return { w, h, data: new Uint8Array(w * h * 4) };
}

export function readPng(path: string): Img {
  const p = PNG.sync.read(readFileSync(path));
  return { w: p.width, h: p.height, data: new Uint8Array(p.data) };
}

export function writePng(path: string, img: Img): void {
  mkdirSync(dirname(path), { recursive: true });
  const p = new PNG({ width: img.w, height: img.h });
  p.data = Buffer.from(img.data);
  writeFileSync(path, PNG.sync.write(p));
}

/** src의 사각형을 dst로 알파 합성해 복사한다(경계 밖은 무시). */
export function blit(
  dst: Img,
  src: Img,
  sx: number,
  sy: number,
  w: number,
  h: number,
  dx: number,
  dy: number,
): void {
  for (let y = 0; y < h; y++) {
    const ty = dy + y;
    const qy = sy + y;
    if (ty < 0 || ty >= dst.h || qy < 0 || qy >= src.h) continue;
    for (let x = 0; x < w; x++) {
      const tx = dx + x;
      const qx = sx + x;
      if (tx < 0 || tx >= dst.w || qx < 0 || qx >= src.w) continue;
      const si = (qy * src.w + qx) * 4;
      const a = src.data[si + 3]!;
      if (a === 0) continue;
      const di = (ty * dst.w + tx) * 4;
      if (a === 255) {
        for (let k = 0; k < 4; k++) dst.data[di + k] = src.data[si + k]!;
      } else {
        const da = dst.data[di + 3]!;
        const oa = a + (da * (255 - a)) / 255;
        for (let k = 0; k < 3; k++) {
          dst.data[di + k] =
            (src.data[si + k]! * a + (dst.data[di + k]! * da * (255 - a)) / 255) / oa;
        }
        dst.data[di + 3] = oa;
      }
    }
  }
}

export function fillRect(img: Img, x: number, y: number, w: number, h: number, rgba: [number, number, number, number]): void {
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      if (i < 0 || j < 0 || i >= img.w || j >= img.h) continue;
      const di = (j * img.w + i) * 4;
      for (let k = 0; k < 4; k++) img.data[di + k] = rgba[k]!;
    }
}

/** 정수 배(최근접) 확대·축소. factor는 2 같은 정수 확대 또는 1/2 축소만 쓴다. */
export function scaleNearest(src: Img, nw: number, nh: number): Img {
  const out = makeImg(nw, nh);
  for (let y = 0; y < nh; y++) {
    const sy = Math.floor((y * src.h) / nh);
    for (let x = 0; x < nw; x++) {
      const sx = Math.floor((x * src.w) / nw);
      const si = (sy * src.w + sx) * 4;
      const di = (y * nw + x) * 4;
      for (let k = 0; k < 4; k++) out.data[di + k] = src.data[si + k]!;
    }
  }
  return out;
}

/** 정수 배 축소(factor x factor 칸 평균). 가장자리가 남으면 그만큼 올림해 평균 낸다. 지도 그림을 보기용으로 줄일 때 쓴다. */
export function downscaleBox(src: Img, factor: number): Img {
  const w = Math.ceil(src.w / factor);
  const h = Math.ceil(src.h / factor);
  const out = makeImg(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0, 0];
      let n = 0;
      for (let yy = y * factor; yy < Math.min(src.h, (y + 1) * factor); yy++)
        for (let xx = x * factor; xx < Math.min(src.w, (x + 1) * factor); xx++) {
          const i = (yy * src.w + xx) * 4;
          for (let k = 0; k < 4; k++) sum[k]! += src.data[i + k]!;
          n++;
        }
      const o = (y * w + x) * 4;
      for (let k = 0; k < 4; k++) out.data[o + k] = Math.round(sum[k]! / n);
    }
  return out;
}

// 3x5 숫자 글꼴(목록 이미지의 번호 표시용)
const DIGITS = [
  "111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001",
  "111100111001111", "111100111101111", "111001001001001", "111101111101111", "111101111001111",
];
export function drawNumber(img: Img, n: number, x: number, y: number, scale: number, rgba: [number, number, number, number]): void {
  let cx = x;
  for (const ch of String(n)) {
    const g = DIGITS[Number(ch)]!;
    for (let i = 0; i < 15; i++) {
      if (g[i] === "1") fillRect(img, cx + (i % 3) * scale, y + Math.floor(i / 3) * scale, scale, scale, rgba);
    }
    cx += 4 * scale;
  }
}
