// 타일셋을 32px 칸으로 잘라 번호 붙인 목록 이미지를 만든다.
// 사용: tsx scripts/sheet.ts <타일셋.png> <출력접두사> [칸너비=32] [한장당줄수=24] [배율=2]
import { readPng, makeImg, blit, fillRect, drawNumber, scaleNearest, writePng } from "../src/png.js";

const [file, prefix, cwArg, rowsArg, scaleArg] = process.argv.slice(2);
if (!file || !prefix) throw new Error("usage");
const T = Number(cwArg ?? 32);
const rowsPer = Number(rowsArg ?? 24);
const S = Number(scaleArg ?? 2);
const img = readPng(file);
const cols = Math.floor(img.w / T);
const rows = Math.ceil(img.h / T);
const margin = 40;
for (let start = 0, page = 0; start < rows; start += rowsPer, page++) {
  const n = Math.min(rowsPer, rows - start);
  const out = makeImg(cols * T + 8, n * T);
  fillRect(out, 0, 0, out.w, out.h, [200, 90, 200, 255]); // 투명 칸이 분홍으로 보이게
  blit(out, img, 0, start * T, cols * T, n * T, 0, 0);
  // 칸 경계선(희미하게)
  for (let r = 0; r <= n; r++) fillRect(out, 0, Math.min(r * T, out.h - 1), cols * T, 1, [0, 0, 0, 255]);
  for (let c = 0; c <= cols; c++) fillRect(out, Math.min(c * T, out.w - 1), 0, 1, out.h, [0, 0, 0, 255]);
  const big = scaleNearest(out, out.w * S, out.h * S);
  const sheet = makeImg(big.w + margin, big.h);
  fillRect(sheet, 0, 0, sheet.w, sheet.h, [255, 255, 255, 255]);
  blit(sheet, big, 0, 0, big.w, big.h, margin, 0);
  for (let r = 0; r < n; r++) drawNumber(sheet, (start + r) * cols, 2, r * T * S + 4, 2, [200, 0, 0, 255]);
  writePng(`${prefix}-${String(page).padStart(2, "0")}.png`, sheet);
}
console.log(`${file}: ${img.w}x${img.h}, ${cols}열 ${rows}줄`);
