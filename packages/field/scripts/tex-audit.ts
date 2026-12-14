// pnpm exec tsx scripts/tex-audit.ts <지도id> — 칸(16px) 질감 특징으로 "걷는데 절벽 질감"/"막혔는데 바닥 질감" 후보를 뽑는다(점검용).
import { readFileSync } from "node:fs";
import { readPng } from "../src/png.js";
import { mapToScene, parseMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
const id = process.argv[2]!;
const text = readFileSync(`maps/${id}.map`, "utf8");
const m = parseMap(text);
const bgLine = /^bg:\s*(\S+)\s+(-?\d+)\s*,\s*(-?\d+)/m.exec(text)!;
const img = readPng(`../../data/assets/${bgLine[1]}`);
const ox = Number(bgLine[2]), oy = Number(bgLine[3]);
const col = buildCollision(mapToScene(m));
const lum = (x: number, y: number) => { const i = (y * img.w + x) * 4; return 0.3 * img.data[i]! + 0.59 * img.data[i + 1]! + 0.11 * img.data[i + 2]!; };
function feat(tx: number, ty: number): { g: number; mean: number } {
  let g = 0, s = 0, n = 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const px = ox + tx * 16 + x, py = oy + ty * 16 + y;
    const l = lum(px, py); s += l; n++;
    if (x < 15) g += Math.abs(lum(px + 1, py) - l);
  }
  return { g: g / 240, mean: s / n };
}
const W = col[0]!.length, H = col.length;
const walk: number[] = [], blk: number[] = [];
const F: { x: number; y: number; g: number; c: string }[] = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const c = col[y]![x]!; const f = feat(x, y);
  F.push({ x, y, g: f.g, c });
  if (c === "." || c === "g") walk.push(f.g); else if (c === "#") blk.push(f.g);
}
const q = (a: number[], p: number) => [...a].sort((u, v) => u - v)[Math.floor(a.length * p)]!.toFixed(1);
console.log(`걷는 칸 g 분위 10/50/90/99:`, q(walk, .1), q(walk, .5), q(walk, .9), q(walk, .99), ` 막힌 칸:`, q(blk, .01), q(blk, .1), q(blk, .5), q(blk, .9));
const thrHi = Number(process.argv[3] ?? q(walk, .985)), thrLo = Number(process.argv[4] ?? 0);
const hi = F.filter((f) => (f.c === "." || f.c === "g") && f.g > thrHi);
console.log(`걷는데 질감 센 칸(g>${thrHi}):`, hi.map((f) => `${f.x},${f.y}`).join(" "));
// 막힌 칸인데 질감이 평평(바닥 같음)이고 걷는 칸과 맞닿은 것
const at = (x: number, y: number) => col[y]?.[x];
const walkC = (c: string | undefined) => c === "." || c === "g";
const flat = F.filter((f) => f.c === "#" && f.g < 3.2 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => walkC(at(f.x + dx!, f.y + dy!))));
console.log(`막힌데 평평하고 걷는 칸 곁(g<3.2): ${flat.length}칸\n`, flat.map((f) => `${f.x},${f.y}`).join(" "));
if (process.argv[5]) {
  const { auditImage } = await import("./collision-audit.js");
  const { writePng } = await import("../src/png.js");
  const px = 24; const a = auditImage(m);
  for (const f of flat) for (let j = 8; j < 16; j++) for (let k = 8; k < 16; k++) { const i = ((f.y * px + j) * a.w + f.x * px + k) * 4; a.data[i] = 255; a.data[i + 1] = 255; a.data[i + 2] = 0; }
  writePng(process.argv[5], a);
}
// 턱 후보: 막힌 칸 중 가로 줄이 밝은 띠(평균 밝기 105 이상 3줄 이상, 가로로 고른)를 가진 칸 — 기존 턱(v<>)과 비교용
{
  const lumAt = (px: number, py: number) => lum(px, py);
  const bright: string[] = [];
  for (const f of F) {
    if (f.c !== "#") continue;
    let rowsHi = 0, uniform = 0;
    for (let py = 0; py < 16; py++) {
      let s = 0, mn = 999, mx = 0;
      for (let px = 0; px < 16; px++) { const l = lumAt(ox + f.x * 16 + px, oy + f.y * 16 + py); s += l; mn = Math.min(mn, l); mx = Math.max(mx, l); }
      if (s / 16 > 105 && mx - mn < 40) { rowsHi++; }
    }
    uniform = rowsHi;
    const up = col[f.y - 1]?.[f.x], dn = col[f.y + 1]?.[f.x];
    if (uniform >= 3 && (walkC(up) || walkC(dn) || up === "v" || dn === "v")) bright.push(`${f.x},${f.y}`);
  }
  console.log(`턱 후보(밝은 가로띠, 위/아래가 걷는 칸): ${bright.length}칸\n`, bright.join(" "));
  const ledges = F.filter((f) => "v<>".includes(f.c)).map((f) => `${f.x},${f.y}`);
  console.log(`기존 턱 ${ledges.length}칸:`, ledges.join(" "));
}
