import { readPng } from "../src/png.js";
const img = readPng(process.argv[2]!);
const minArea = Number(process.argv[3] ?? 800);
const { w, h } = img;
const seen = new Uint8Array(w * h);
const op = (x: number, y: number) => img.data[(y * w + x) * 4 + 3]! >= 200;
for (let y0 = 0; y0 < h; y0++) for (let x0 = 0; x0 < w; x0++) {
  if (seen[y0 * w + x0] || !op(x0, y0)) continue;
  const st = [[x0, y0]]; seen[y0 * w + x0] = 1;
  let n = 0, minx = x0, maxx = x0, miny = y0, maxy = y0;
  while (st.length) {
    const [x, y] = st.pop() as [number, number];
    n++; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[ny * w + nx] || !op(nx, ny)) continue;
      seen[ny * w + nx] = 1; st.push([nx, ny]);
    }
  }
  if (n >= minArea) console.log(`px x${minx}-${maxx} y${miny}-${maxy} (${maxx - minx + 1}x${maxy - miny + 1}) area ${n} | tiles c${Math.floor(minx / 32)}-${Math.floor(maxx / 32)} r${Math.floor(miny / 32)}-${Math.floor(maxy / 32)}`);
}
