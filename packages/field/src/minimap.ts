// 타운맵용 축소 지도: 바닥 그림(칸 24px)을 칸당 PX 픽셀로 평균 내고, 막힌 칸(나무·건물·절벽)은 어둡게, 물은 파랗게 칠한다.
import { makeImg, type Img } from "./png.js";

export const MINI_PX = 2;
const BLOCKED: [number, number, number] = [30, 74, 44];
const WATER: [number, number, number] = [64, 120, 208];
const TALL_GRASS: [number, number, number] = [62, 140, 70];

/** base 는 칸당 tile 픽셀인 바닥 그림, collision 은 칸 문자 행 목록. 결과는 칸당 px 픽셀. */
export function renderMiniMap(base: Img, collision: string[], tile = 24, px = MINI_PX): Img {
  const h = collision.length;
  const w = collision[0]?.length ?? 0;
  const out = makeImg(w * px, h * px);
  const sub = tile / px;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ch = collision[y]![x]!;
      for (let sy = 0; sy < px; sy++)
        for (let sx = 0; sx < px; sx++) {
          // 바닥 그림의 sub x sub 픽셀 평균
          const sum = [0, 0, 0];
          let n = 0;
          for (let yy = 0; yy < sub; yy++)
            for (let xx = 0; xx < sub; xx++) {
              const bx = x * tile + sx * sub + xx;
              const by = y * tile + sy * sub + yy;
              if (bx >= base.w || by >= base.h) continue;
              const i = (by * base.w + bx) * 4;
              sum[0]! += base.data[i]!;
              sum[1]! += base.data[i + 1]!;
              sum[2]! += base.data[i + 2]!;
              n++;
            }
          let c: [number, number, number] = n ? [sum[0]! / n, sum[1]! / n, sum[2]! / n] : [0, 0, 0];
          if (ch === "#") c = [c[0] * 0.35 + BLOCKED[0] * 0.65, c[1] * 0.35 + BLOCKED[1] * 0.65, c[2] * 0.35 + BLOCKED[2] * 0.65];
          else if (ch === "~") c = WATER;
          else if (ch === "g") c = [c[0] * 0.4 + TALL_GRASS[0] * 0.6, c[1] * 0.4 + TALL_GRASS[1] * 0.6, c[2] * 0.4 + TALL_GRASS[2] * 0.6];
          const o = ((y * px + sy) * out.w + x * px + sx) * 4;
          out.data[o] = Math.round(c[0]);
          out.data[o + 1] = Math.round(c[1]);
          out.data[o + 2] = Math.round(c[2]);
          out.data[o + 3] = 255;
        }
    }
  return out;
}
