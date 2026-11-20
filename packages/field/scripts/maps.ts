// pnpm field:maps [--debug] — maps/*.map 을 검증하고 data/generated/maps-preview/<id>-24.png 로 그린다.
// 연결(connect)로 이어진 지도 덩어리마다 이어 붙인 큰 그림 world-<지역>-24.png 도 만든다.
// --debug: 연결 칸(청록)·출구(초록=연결, 주황=준비 중)·문(노랑)·시작 칸(파랑)·도착 칸(보라)을 반투명 사각형으로 겹친다(<id>-24-debug.png).
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scaleNearest, writePng, type Img } from "../src/png.js";
import { buildingDoors, connectionCells, exitArrivals, exitCells, layoutWorld, mapToScene, mergeScenes, parseMap, validateWorld, type GridMap } from "../src/gridmap.js";
import { renderTown } from "./render.js";
import type { TownScene } from "../src/town.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const mapsDir = join(here, "../maps");
const outDir = join(root, "data/generated/maps-preview");
const debug = process.argv.includes("--debug");
const TILE = 24;

export function loadAllMaps(): GridMap[] {
  return readdirSync(mapsDir)
    .filter((f) => f.endsWith(".map"))
    .sort()
    .map((f) => parseMap(readFileSync(join(mapsDir, f), "utf8")));
}

function blend(img: Img, cx: number, cy: number, rgba: [number, number, number, number]): void {
  const a = rgba[3] / 255;
  for (let y = cy * TILE; y < (cy + 1) * TILE; y++)
    for (let x = cx * TILE; x < (cx + 1) * TILE; x++) {
      if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
      const i = (y * img.w + x) * 4;
      for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k]! * (1 - a) + rgba[k]! * a);
    }
}

function drawDebug(img: Img, m: GridMap, all: GridMap[]): void {
  for (const c of m.connects) for (const p of connectionCells(c, m.rows[0]!.length, m.rows.length)) blend(img, p.x, p.y, [0, 200, 220, 150]);
  for (const e of m.exits) {
    for (const c of exitCells(e)) blend(img, c.x, c.y, e.target === "pending" ? [255, 140, 0, 150] : [0, 220, 80, 150]);
  }
  // 다른 지도에서 이 지도로 들어올 때 서는 칸(보라)
  for (const o of all) for (const e of o.exits) if (e.target === m.id) for (const c of exitArrivals(e)) blend(img, c.x, c.y, [170, 60, 255, 140]);
  for (const w of m.warps) blend(img, w.x, w.y, [255, 0, 200, 170]); // 워프 칸(자홍)
  for (const o of all) for (const w of o.warps) if (w.target === m.id) blend(img, w.to.x, w.to.y, [170, 60, 255, 140]);
  for (const d of buildingDoors(m)) blend(img, d.x, d.y, [255, 230, 0, 170]);
  blend(img, m.start.x, m.start.y, [0, 120, 255, 170]);
}

const maps = loadAllMaps();
const errors = validateWorld(maps);
if (errors.length > 0) {
  console.error("지도 검증 실패:\n" + errors.map((e) => "  - " + e).join("\n"));
  process.exit(1);
}
for (const m of maps) {
  const full = renderTown(mapToScene(m)); // 칸 32px
  const half = scaleNearest(full, full.w / 2, full.h / 2); // 칸 16px
  const img = scaleNearest(half, Math.round(half.w * 1.5), Math.round(half.h * 1.5)); // 칸 24px
  if (debug) drawDebug(img, m, maps);
  const file = join(outDir, `${m.id}-24${debug ? "-debug" : ""}.png`);
  writePng(file, img);
  console.log(`${m.id}: ${m.rows[0]!.length}x${m.rows.length}칸 -> ${file}`);
}

// 여러 칸 소품은 현행 지도 문법으로 배치할 수 없으므로 별도 팔레트 견본으로 그린다.
const gallery: TownScene = {
  w: 20, h: 9,
  ground: Array.from({ length: 9 }, () => Array(20).fill("grass")),
  auto: Array.from({ length: 9 }, () => Array(20).fill(null)),
  decals: [], stretches: [], ledges: [],
  objects: [
    { id: "fountain", x: 1, y: 2 }, { id: "streetLamp", x: 6, y: 5 },
    { id: "bench", x: 8, y: 3 }, { id: "woodenSteps", x: 8, y: 6 },
    { id: "waterfall", x: 15, y: 2 },
  ],
};
const galleryFull = renderTown(gallery);
const galleryHalf = scaleNearest(galleryFull, galleryFull.w / 2, galleryFull.h / 2);
const galleryImage = scaleNearest(galleryHalf, galleryHalf.w * 1.5, galleryHalf.h * 1.5);
writePng(join(outDir, "_palette-objects-24.png"), galleryImage);

// 연결로 이어진 지도 덩어리를 한 장으로(칸이 없는 자리는 어두운 회색)
const layout = layoutWorld(maps);
const groupIds = [...new Set(layout.groups.values())];
const usedWorldNames = new Set<string>();
for (const gi of groupIds) {
  const members = maps.filter((m) => layout.groups.get(m.id) === gi);
  if (members.length < 2) continue;
  const { scene, covered } = mergeScenes(members.map((m) => ({ scene: mapToScene(m), origin: layout.origins.get(m.id)! })));
  const full = renderTown(scene);
  const half = scaleNearest(full, full.w / 2, full.h / 2);
  const img = scaleNearest(half, Math.round(half.w * 1.5), Math.round(half.h * 1.5));
  for (let y = 0; y < scene.h; y++)
    for (let x = 0; x < scene.w; x++) if (!covered[y]![x]!) blend(img, x, y, [30, 30, 30, 230]);
  const count = new Map<string, number>();
  for (const m of members) count.set(m.region, (count.get(m.region) ?? 0) + (m.region === "plaza" ? 0 : 1));
  const region = [...count.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  // 같은 지역의 덩어리가 둘 이상이면(워프로만 이어진 덩어리) 두 번째부터 첫 지도 id 를 붙인다
  const stem = usedWorldNames.has(region) ? `${region}-${members[0]!.id}` : region;
  usedWorldNames.add(region);
  const file = join(outDir, `world-${stem}-24${debug ? "-debug" : ""}.png`);
  writePng(file, img);
  console.log(`월드 ${members.map((m) => m.id).join(" + ")}: ${scene.w}x${scene.h}칸 -> ${file}`);
}
