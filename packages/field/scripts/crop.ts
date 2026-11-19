// 개발용: 타일셋의 칸 범위를 확대하고 칸 좌표(열·줄)를 적어 저장한다.
// tsx scripts/crop.ts <png> <out> <col> <row> <cols> <rows> [scale=3] [tile=32]
import { readPng, makeImg, blit, fillRect, scaleNearest, writePng, drawNumber } from "../src/png.js";
const [f, o, c, r, cs, rs, s, t] = process.argv.slice(2);
const T = Number(t ?? 32), S = Number(s ?? 3);
const img = readPng(f!);
const c0 = Number(c), r0 = Number(r), nc = Number(cs), nr = Number(rs);
const w = nc * T, h = nr * T;
const out = makeImg(w, h);
fillRect(out, 0, 0, w, h, [200, 90, 200, 255]);
blit(out, img, c0 * T, r0 * T, w, h, 0, 0);
const big = scaleNearest(out, w * S, h * S);
const M = 30;
const sheet = makeImg(big.w + M, big.h + 14);
fillRect(sheet, 0, 0, sheet.w, sheet.h, [255, 255, 255, 255]);
blit(sheet, big, 0, 0, big.w, big.h, M, 14);
for (let i = 0; i <= nr; i++) fillRect(sheet, M, 14 + Math.min(i * T * S, big.h - 1), big.w, 1, [0, 0, 0, 255]);
for (let i = 0; i <= nc; i++) fillRect(sheet, M + Math.min(i * T * S, big.w - 1), 14, 1, big.h, [0, 0, 0, 255]);
for (let i = 0; i < nr; i++) drawNumber(sheet, r0 + i, 1, 14 + i * T * S + 3, 2, [200, 0, 0, 255]);
for (let i = 0; i < nc; i++) drawNumber(sheet, c0 + i, M + i * T * S + 3, 1, 2, [0, 0, 200, 255]);
writePng(o!, sheet);
