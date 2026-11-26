// 원작 지도 그림 칸 특징 값 출력(분류 기준 맞추기용). npx tsx scripts/bg-feat.ts <png> <ox> <oy> x,y x,y ...
import { readPng, type Img } from "../src/png.js";

export interface CellFeat {
  lum: number;
  snow: number;
  grass: number;
  dark: number;
  green: number;
  tex: number;
  vtex: number;
  htex: number;
  r: number;
  g: number;
  b: number;
  brown: number;
  foliage: number;
}

export function cellFeat(img: Img, ox: number, oy: number, tx: number, ty: number): CellFeat {
  let brown = 0, foliage = 0; let n = 0, lum = 0, snow = 0, grass = 0, dark = 0, green = 0, R = 0, G = 0, B = 0, vt = 0, ht = 0;
  const px = (x: number, y: number) => {
    const i = (y * img.w + x) * 4;
    return [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!] as const;
  };
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const X = ox + tx * 16 + x;
      const Y = oy + ty * 16 + y;
      if (X < 0 || Y < 0 || X >= img.w || Y >= img.h) continue;
      const [r, g, b] = px(X, Y);
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      n++; lum += l; R += r; G += g; B += b;
      if (l > 222 && Math.abs(r - b) < 24) snow++;
      if (g > r + 14 && g > b + 8 && l < 190) grass++;
      if (g > r + 10 && g > b + 4) green++;
      if (l < 110) dark++;
      if (r > g + 8 && r > b + 25 && l < 170) brown++;
      if (g > r + 10 && g > b + 4) foliage++;
      if (x < 15 && X + 1 < img.w) { const [r2, g2, b2] = px(X + 1, Y); ht += (Math.abs(r - r2) + Math.abs(g - g2) + Math.abs(b - b2)) / 3; }
      if (y < 15 && Y + 1 < img.h) { const [r2, g2, b2] = px(X, Y + 1); vt += (Math.abs(r - r2) + Math.abs(g - g2) + Math.abs(b - b2)) / 3; }
    }
  n = Math.max(1, n);
  return { lum: lum / n, snow: snow / n, grass: grass / n, dark: dark / n, green: green / n, brown: brown / n, foliage: foliage / n, tex: (vt + ht) / (2 * n), vtex: vt / n, htex: ht / n, r: R / n, g: G / n, b: B / n };
}

if (process.argv[1]?.endsWith("bg-feat.ts")) {
  const [png, oxS, oyS, ...cells] = process.argv.slice(2);
  const img = readPng(png!);
  for (const c of cells) {
    const [x, y] = c.split(",").map(Number) as [number, number];
    const f = cellFeat(img, Number(oxS), Number(oyS), x, y);
    console.log(`${c.padEnd(7)} lum=${f.lum.toFixed(0)} snow=${f.snow.toFixed(2)} grass=${f.grass.toFixed(2)} green=${f.green.toFixed(2)} dark=${f.dark.toFixed(2)} tex=${f.tex.toFixed(1)} v=${f.vtex.toFixed(1)} h=${f.htex.toFixed(1)} rgb=${f.r.toFixed(0)},${f.g.toFixed(0)},${f.b.toFixed(0)}`);
  }
}
