// pnpm --filter @kant/field exec tsx scripts/collision-audit.ts [--out <폴더>] [--px 16] [--only id,id] [--crop x0,y0,x1,y1(칸)]
// 지도마다 바닥 그림 위에 걷기 규칙(F2 충돌 표시와 같은 buildCollision)을 반투명으로 겹친 점검 그림 <id>-col.png 를 쓴다.
//   빨강 = 막힌 칸(#), 파랑 = 물(~, 파도타기), 초록 = 계단(^), 노랑 = 문(D), 주황 = 턱(v < >), 흰 점 = 풀숲(g),
//   자홍 = 워프, 청록 = 연결 칸, 보라 = 바위깨기 바위·큰 바위·폭포, 하늘 점 = 줍기.
// 걷는 칸에는 아무 색도 안 칠하므로 "그림은 걸을 수 있는데 빨강" / "그림은 벽인데 색 없음" 을 눈으로 찾는다.
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scaleNearest, writePng, type Img } from "../src/png.js";
import { connectionCells, mapToScene, parseMap, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
import { renderTown } from "./render.js";

const here = dirname(fileURLToPath(import.meta.url));
const mapsDir = join(here, "../maps");
const argv = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1]! : d; };
const outDir = opt("--out", join(here, "../../../docs/mockups/collision-audit/_all"));
const PX = Number(opt("--px", "16"));
const only = opt("--only", "").split(",").filter(Boolean);
const cropS = opt("--crop", "");
mkdirSync(outDir, { recursive: true });

function blend(img: Img, cx: number, cy: number, rgba: [number, number, number, number], inset = 0): void {
  const a = rgba[3] / 255;
  for (let y = cy * PX + inset; y < (cy + 1) * PX - inset; y++)
    for (let x = cx * PX + inset; x < (cx + 1) * PX - inset; x++) {
      if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
      const i = (y * img.w + x) * 4;
      for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k]! * (1 - a) + rgba[k]! * a);
    }
}

export function auditImage(m: GridMap): Img {
  const scene = mapToScene(m);
  const full = renderTown(scene);
  const img = scaleNearest(full, Math.round((full.w / 32) * PX), Math.round((full.h / 32) * PX));
  const col = buildCollision(scene);
  for (let y = 0; y < col.length; y++)
    for (let x = 0; x < col[y]!.length; x++) {
      const c = col[y]![x]!;
      if (c === "#") blend(img, x, y, [255, 0, 0, 120]);
      else if (c === "~") blend(img, x, y, [0, 90, 255, 120]);
      else if (c === "^") blend(img, x, y, [0, 220, 60, 130]);
      else if (c === "D") blend(img, x, y, [255, 230, 0, 170]);
      else if (c === "v" || c === "<" || c === ">") blend(img, x, y, [255, 140, 0, 130]);
      else if (c === "g") blend(img, x, y, [255, 255, 255, 90], Math.floor(PX / 3));
    }
  for (const w of m.warps) blend(img, w.x, w.y, [255, 0, 200, 170]);
  for (const c of m.connects) for (const p of connectionCells(c, m.rows[0]!.length, m.rows.length)) blend(img, p.x, p.y, [0, 200, 220, 150]);
  for (const r of m.rocks) blend(img, r.x, r.y, [170, 60, 255, 170]);
  for (const b of m.boulders) blend(img, b.x, b.y, [170, 60, 255, 170]);
  for (const w of m.waterfalls) for (let y = w.y0; y <= w.y1; y++) for (let x = w.x0; x <= w.x1; x++) blend(img, x, y, [170, 60, 255, 90]);
  for (const p of m.pickups) blend(img, p.x, p.y, [0, 255, 255, 190], Math.floor(PX / 4));
  // 칸 격자(옅게)
  for (let x = 0; x < img.w; x += PX) for (let y = 0; y < img.h; y++) { const i = (y * img.w + x) * 4; for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k]! * 0.75); }
  for (let y = 0; y < img.h; y += PX) for (let x = 0; x < img.w; x++) { const i = (y * img.w + x) * 4; for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k]! * 0.75); }
  return img;
}

function crop(img: Img, x0: number, y0: number, x1: number, y1: number): Img {
  const w = (x1 - x0) * PX, h = (y1 - y0) * PX;
  const out: Img = { w, h, data: new Uint8Array(w * h * 4) } as Img;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const si = ((y0 * PX + y) * img.w + x0 * PX + x) * 4, di = (y * w + x) * 4;
    for (let k = 0; k < 4; k++) out.data[di + k] = img.data[si + k]!;
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const maps = readdirSync(mapsDir).filter((f) => f.endsWith(".map")).sort().map((f) => parseMap(readFileSync(join(mapsDir, f), "utf8")));
  for (const m of maps) {
    if (only.length && !only.includes(m.id)) continue;
    let img = auditImage(m);
    if (cropS) { const [a, b, c, d] = cropS.split(",").map(Number) as [number, number, number, number]; img = crop(img, a, b, c, d); }
    const f = join(outDir, `${m.id}-col${cropS ? "-crop" : ""}.png`);
    writePng(f, img);
    console.log(`${m.id}: ${m.rows[0]!.length}x${m.rows.length}칸 -> ${f}`);
  }
}
