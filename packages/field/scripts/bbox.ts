import { readPng } from "../src/png.js";
const img = readPng(process.argv[2]!);
const [c, r, cs, rs, th] = process.argv.slice(3).map(Number);
const T = 32; let minx = 1e9, maxx = -1, miny = 1e9, maxy = -1;
for (let y = r! * T; y < (r! + rs!) * T; y++) for (let x = c! * T; x < (c! + cs!) * T; x++) {
  if (img.data[(y * img.w + x) * 4 + 3]! >= (th ?? 200)) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
}
console.log(`x${minx}-${maxx} y${miny}-${maxy} w${maxx - minx + 1} h${maxy - miny + 1}  (tiles x ${(minx / 32).toFixed(2)}-${((maxx + 1) / 32).toFixed(2)}, y ${(miny / 32).toFixed(2)}-${((maxy + 1) / 32).toFixed(2)})`);
