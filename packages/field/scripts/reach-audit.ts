// pnpm --filter @kant/field exec tsx scripts/reach-audit.ts --out <폴더> --only id,id [--px 16] [--surf]
// 시작 칸·다른 지도 워프 도착 칸에서 걸어(+암벽오르기) 닿는 칸을 초록으로, "걸을 수 있는데 못 닿는 칸"을 검정 X 로 겹쳐 쓴다.
// 못 닿는 줍기·워프도 목록으로 찍는다. 바닥 그림 위에 막힌 칸(빨강)도 같이 보인다.
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writePng } from "../src/png.js";
import { mapToScene, parseMap, stepOnGrid, type Dir } from "../src/gridmap.js";
import { rockClimbMove } from "../src/rockclimb.js";
import { buildCollision } from "../src/town.js";
import { auditImage } from "./collision-audit.js";

const here = dirname(fileURLToPath(import.meta.url));
const mapsDir = join(here, "../maps");
const argv = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1]! : d; };
const outDir = opt("--out", ".");
const only = opt("--only", "").split(",").filter(Boolean);
const PX = Number(opt("--px", "16"));
mkdirSync(outDir, { recursive: true });
const dirs: Dir[] = ["up", "down", "left", "right"];
const all = readdirSync(mapsDir).filter((n) => n.endsWith(".map")).map((f) => parseMap(readFileSync(join(mapsDir, f), "utf8")));

for (const m of all) {
  if (only.length && !only.includes(m.id)) continue;
  const scene = mapToScene(m);
  const col = buildCollision(scene);
  const walkable = (x: number, y: number) => ".g".includes(col[y]?.[x] ?? "#");
  const starts = [{ x: m.start.x, y: m.start.y }];
  for (const o of all) for (const w of o.warps) if (w.target === m.id) starts.push({ x: w.to.x, y: w.to.y });
  const seen = new Set<string>(starts.map((p) => `${p.x},${p.y}`));
  const q = [...starts];
  const surf = argv.includes("--surf");
  for (let i = 0; i < q.length; i++) {
    const c = q[i]!;
    const push = (x: number, y: number) => { if (!seen.has(`${x},${y}`)) { seen.add(`${x},${y}`); q.push({ x, y }); } };
    for (const d of dirs) {
      const n = stepOnGrid(col, c.x, c.y, d, scene.heights, surf);
      if (n) push(n.x, n.y);
      const mv = rockClimbMove(m.rockClimbs, walkable, { x: c.x, y: c.y, facing: d });
      if (mv) push(mv.toX, mv.toY);
    }
  }
  const img = auditImage(m);
  const px = PX; // collision-audit 가 같은 --px 를 읽는다
  const unreach: string[] = [];
  for (let y = 0; y < col.length; y++) for (let x = 0; x < col[y]!.length; x++) {
    const c = col[y]![x]!;
    const ok = seen.has(`${x},${y}`);
    const open = ".g^~DvV<>".includes(c) && c !== "#";
    if (open && !ok) {
      unreach.push(`${x},${y}`);
      for (let k = 3; k < px - 3; k++) for (const [dx, dy] of [[k, k], [k, px - 1 - k]] as const) {
        const i = ((y * px + dy) * img.w + x * px + dx) * 4; img.data[i] = 0; img.data[i + 1] = 0; img.data[i + 2] = 0;
      }
    } else if (open && ok) {
      for (let k = px / 2 - 2; k < px / 2 + 2; k++) for (let j = px / 2 - 2; j < px / 2 + 2; j++) {
        const i = ((y * px + j) * img.w + x * px + k) * 4; img.data[i] = Math.round(img.data[i]! * 0.4); img.data[i + 1] = Math.min(255, img.data[i + 1]! + 90); img.data[i + 2] = Math.round(img.data[i + 2]! * 0.4);
      }
    }
  }
  writePng(join(outDir, `${m.id}-reach.png`), img);
  const badP = m.pickups.filter((p) => !seen.has(`${p.x},${p.y}`)).map((p) => `${p.id}(${p.x},${p.y})`);
  const badW = m.warps.filter((w) => !seen.has(`${w.x},${w.y}`)).map((w) => `(${w.x},${w.y})->${w.target}`);
  console.log(`${m.id}: 닿는 칸 ${seen.size}, 걸을 수 있는데 못 닿는 칸 ${unreach.length}\n  못 닿는 줍기: ${badP.join(" ") || "없음"}\n  못 닿는 워프: ${badW.join(" ") || "없음"}`);
}
