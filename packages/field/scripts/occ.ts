import { readPng } from "../src/png.js";
const img = readPng(process.argv[2]!);
const T = 32, cols = img.w / T, rows = Math.floor(img.h / T);
const from = Number(process.argv[3] ?? 0), to = Number(process.argv[4] ?? rows);
for (let r = from; r < to; r++) {
  let s = "";
  for (let c = 0; c < cols; c++) {
    let n = 0, op = 0;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const a = img.data[((r * T + y) * img.w + c * T + x) * 4 + 3]!; if (a > 0) n++; if (a === 255) op++; }
    s += n === 0 ? "." : n < 1024 ? (n > 512 ? "o" : "-") : (op === 1024 ? "#" : "s");
  }
  console.log(String(r).padStart(3), s);
}
