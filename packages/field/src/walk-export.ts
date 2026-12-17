// pnpm field:walk — 걷기용 출력물을 data/generated/walk/ 에 만든다(Git 제외 폴더).
//   world.json         충돌 격자·높이·시작 칸·지도 위치·오브젝트 배치
//   world-base-<tx>-<ty>.png  오브젝트를 뺀 바닥 그림 조각(칸 24px, 한 조각 = BASE_CHUNK x BASE_CHUNK 칸. 가장자리 조각은 더 작다)
//   map-<지도 id>.png  타운맵용 구간 한 장 그림(칸 16px, 오브젝트 포함. 연결 구간 조각 `-link` 는 만들지 않는다). world.json 의 mapPics·exits·attach 와 함께 쓴다
//   world-mini.png     (옛 앱용, 새 앱은 안 씀) 타운맵용 축소 지도(칸 2px). world-mini-<region>.png 는 지도 `region:` 값별로 잘라 낸 지역 지도(광장은 plaza), world.json 의 minis 에 크기·지도별 자리
//   world-objects.png  오브젝트 그림 모음(종류마다 한 장, 칸 24px)
//   tree-cut.png       풀베기 나무 한 칸(24x24, 코드로 그림). world.json 의 trees 칸에 앱이 그린다
//   boulder.png        괴력 바위 한 칸(24x24, world.json 의 boulders 칸). rock-smash.png     바위깨기 바위 한 칸(24x24). world.json 의 rocks 칸에 앱이 그린다. pickup.png 는 줍기 아이템(pickups 칸)
//   berry-tree.png    열매나무 시트(24x24 칸 가로로 열매 종류별 + 맨 끝은 빈 나무). world.json 의 berries 칸에 앱이 그린다
//   bridge-deck.png    다리 위층 그림(48x24: 가로 다리 칸 + 세로 다리 칸). world.json 의 bridges 가운데 칸에 앱이 그린다
//   hero-<id>-walk/run/bike.png  주인공 9명 시트(4방향 x 4프레임, 칸 48px)
//   npc-<id>.png               실내 NPC 시트(같은 형식)
// 연결(connect)로 이어진 지도 덩어리 중 태초마을(tc-town)이 든 덩어리를 한 좌표계에 놓고, 둘레를 나무로 채운다.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { blit, downscaleBox, makeImg, readPng, scaleNearest, writePng, type Img } from "./png.js";
import { layoutAll, mapToScene, mergeScenes, parseMap, validateWorld, type GridMap } from "./gridmap.js";
import { PALETTE, isFloorObject, type ObjectDef, type PaletteId } from "./palette.js";
import { buildCollision, type TownScene } from "./town.js";
import { MINI_PX, renderMiniMap, splitRegionMinis } from "./minimap.js";
import { baseMapId, computeLinks } from "./maplinks.js";
import { drawCutTree } from "./tree-cut.js";
import { drawBoulder, drawPickup, drawSmashRock } from "./rock-smash.js";
import { BERRY_COLORS, drawBerryTrees } from "./berry-tree.js";
import { drawBridgeDeck } from "./bridge-deck.js";
import { goldenrodRail } from "./goldenrod-rail.js";
import { renderTown } from "../scripts/render.js";
import { withSurfMount } from "./surf-sheet.js";
import { buildLights } from "./lights.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const mapsDir = join(here, "../maps");
/** KANT_WALK_OUT 으로 출력 폴더를 바꿀 수 있다(다른 작업 폴더의 data/generated 를 건드리지 않고 시험할 때). */
const outDir = process.env.KANT_WALK_OUT ?? join(root, "data/generated/walk");
const HERO_DIR = join(root, "data/assets/overworld/ultimate-gen4/Ultimate Gen 4 Overworlds Pack/All Official Overworlds");
const G5_DIR = join(root, "data/assets/overworld/gen5-in-gen4/OW PACK");
/** 지도 `region:` 값 → 원작 지역 지도 그림 파일(출처: archives.bulbagarden.net JohtoMap.png·HGSS_Kanto.png) */
const REGION_ART_FILES: Record<string, string> = { yd: "HGSS_JohtoMap.png", tc: "HGSS_Kanto.png" };
const gen4 = (n: string, suffix = "") => join(HERO_DIR, `${n}${suffix}.png`);
const gen5 = (dir: string, who: "Boy" | "Girl") => ({
  walk: join(G5_DIR, dir, `trProtag_${who}Walk.png`),
  run: join(G5_DIR, dir, `trProtag_${who}Run.png`),
  bike: join(G5_DIR, dir, `trProtag_${who}Bike.png`),
  surf: join(G5_DIR, dir, `trProtag_${who}Surf.png`),
});
const gen4Set = (n: string) => ({ walk: gen4(n), run: gen4(n, "_run"), bike: gen4(n, "_bike"), surf: gen4(n, "_surf") });
/** 파도타기 탈것: 앉은 주인공 그림 밑에 깔리는 라프라스(물결 무늬 포함). 주인공 그림은 앉은 모습만 있어 따로 깐다. */
const SURF_MOUNT = gen4("Pokemon_Lapras");
/** id 는 packages/shared 의 TRAINERS 와 같아야 한다. */
const HEROES: { id: string; walk: string; run?: string; bike?: string; surf?: string }[] = [
  { id: "ethan", ...gen4Set("NPC_203_Ethan") },
  { id: "lyra", ...gen4Set("NPC_206_Lyra") },
  { id: "lucas", ...gen4Set("NPC_198_Lucas") },
  { id: "dawn", ...gen4Set("NPC_201_Dawn") },
  { id: "bw-boy", ...gen5("BW Protagonists", "Boy") },
  { id: "bw-girl", ...gen5("BW Protagonists", "Girl") },
  { id: "b2w2-boy", ...gen5("B2W2 Protagonists", "Boy") },
  { id: "b2w2-girl", ...gen5("B2W2 Protagonists", "Girl") },
];
const T = 32; // renderTown 의 칸 크기
const TILE = 24; // 출력 칸 크기
/** 지도 둘레 나무 테두리 두께(칸). 짝수여야 나무 2x2 가 맞는다. 화면 반(가로 8·세로 6칸)보다 크다. */
const MARGIN = 10;
/** 타운맵 구간 그림의 칸당 픽셀(32 의 약수). */
const MAP_PIC_PX = 16;

/** 32px -> 24px (절반으로 줄인 뒤 1.5배). */
const to24 = (img: Img): Img => {
  const half = scaleNearest(img, img.w / 2, img.h / 2);
  return scaleNearest(half, Math.round(half.w * 1.5), Math.round(half.h * 1.5));
};

function loadMaps(): GridMap[] {
  const maps = readdirSync(mapsDir)
    .filter((f) => f.endsWith(".map"))
    .sort()
    .map((f) => parseMap(readFileSync(join(mapsDir, f), "utf8")));
  // KANT_BRIDGE_TEST=1: 다리 시험 지도를 앱에서 걸어 보도록 태초마을 시작 칸 왼쪽 (12,12) 에 임시 워프를 단다(지도 파일은 안 바뀐다).
  if (process.env.KANT_BRIDGE_TEST === "1") {
    const town = maps.find((m) => m.id === "tc-town");
    const test = maps.find((m) => m.id === "_bridge-test");
    if (!town || !test) throw new Error("KANT_BRIDGE_TEST: tc-town 또는 _bridge-test 지도가 없다");
    town.warps.push({ x: 12, y: 12, target: "_bridge-test", to: { x: 2, y: 5 }, dir: "right" });
    test.warps.push({ x: 1, y: 5, target: "tc-town", to: { x: 13, y: 12 }, dir: "down" });
    console.log("KANT_BRIDGE_TEST=1: 태초마을 (12,12) -> 다리 시험 지도 임시 워프");
  }
  return maps;
}

/** 장면을 margin 칸 키우고(바깥은 기본 풀), 덮이지 않은 곳에 나무를 심는다. */
function padScene(scene: TownScene, covered: boolean[][], margin: number): { scene: TownScene; covered: boolean[][] } {
  const W = scene.w + margin * 2;
  const H = scene.h + margin * 2;
  const out: TownScene = {
    w: W,
    h: H,
    ground: Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => scene.ground[y - margin]?.[x - margin] ?? ("grass" as PaletteId))),
    auto: Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => scene.auto[y - margin]?.[x - margin] ?? null)),
    decals: scene.decals.map((d) => ({ ...d, x: d.x + margin, y: d.y + margin })),
    stretches: scene.stretches.map((s) => ({ ...s, x: s.x + margin, y: s.y + margin })),
    objects: scene.objects.map((o) => ({ ...o, x: o.x + margin, y: o.y + margin })),
    ledges: (scene.ledges ?? []).map((l) => ({ ...l, x: l.x + margin, y: l.y + margin })),
    heights: Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => scene.heights?.[y - margin]?.[x - margin] ?? 0)),
    bgs: (scene.bgs ?? []).map((b) => ({ ...b, x: b.x + margin, y: b.y + margin })),
  };
  const cov = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => covered[y - margin]?.[x - margin] ?? false));
  const col0 = buildCollision(out);
  const isCov = (x: number, y: number) => cov[y]?.[x] ?? false;
  // 나무(3x4칸 그림, 막히는 곳은 가운데 아래 2x2). 발 영역이 모두 빈 곳이고, 그림이 덮는 칸은 빈 곳이거나 이미 막힌 칸일 때만 심는다.
  for (let fy = 0; fy + 1 < H; fy += 2)
    for (let fx = 0; fx + 1 < W; fx += 2) {
      let ok = true;
      for (let y = fy; y <= fy + 1 && ok; y++) for (let x = fx; x <= fx + 1; x++) if (isCov(x, y)) ok = false;
      for (let y = fy - 2; y <= fy + 1 && ok; y++)
        for (let x = fx - 1; x <= fx + 1; x++) if (isCov(x, y) && col0[y]?.[x] !== "#") ok = false;
      if (ok) out.objects.push({ id: "tree", x: fx - 1, y: fy - 2 });
    }
  return { scene: out, covered: cov };
}

interface SpriteInfo {
  ax: number;
  ay: number;
  w: number;
  h: number;
  /** 오브젝트 기준 칸 왼쪽 위(24px 단위 픽셀)에서 그림 왼쪽 위까지 */
  ox: number;
  oy: number;
}

/** 오브젝트 종류마다 그림만 뽑는다: 바탕을 둘로 바꿔 그려 달라지는 픽셀 = 오브젝트 픽셀. */
function extractSprite(id: PaletteId): { img: Img; ox: number; oy: number } {
  const SW = 20;
  const SH = 16;
  const OX = 3;
  const OY = 8;
  const mk = (ground: PaletteId, withObj: boolean): Img => {
    const scene: TownScene = {
      w: SW,
      h: SH,
      ground: Array.from({ length: SH }, () => Array<PaletteId>(SW).fill(ground)),
      auto: Array.from({ length: SH }, () => Array<PaletteId | null>(SW).fill(null)),
      decals: [],
      stretches: [],
      objects: withObj ? [{ id, x: OX, y: OY }] : [],
    };
    return renderTown(scene);
  };
  const [b1, b2, r1, r2] = [mk("grass", false), mk("sand", false), mk("grass", true), mk("sand", true)];
  const w = SW * T;
  const h = SH * T;
  const diff = (a: Img, b: Img, i: number) => a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2];
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (diff(r1, b1, i) || diff(r2, b2, i)) {
        mask[y * w + x] = 1;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    }
  if (x1 < 0) throw new Error(`오브젝트 ${id} 그림이 비어 있다`);
  const tx0 = Math.floor(x0 / T), ty0 = Math.floor(y0 / T);
  const tx1 = Math.floor(x1 / T) + 1, ty1 = Math.floor(y1 / T) + 1;
  const img = makeImg((tx1 - tx0) * T, (ty1 - ty0) * T);
  for (let y = ty0 * T; y < ty1 * T; y++)
    for (let x = tx0 * T; x < tx1 * T; x++) {
      if (!mask[y * w + x]) continue;
      const si = (y * w + x) * 4;
      const di = ((y - ty0 * T) * img.w + (x - tx0 * T)) * 4;
      for (let k = 0; k < 3; k++) img.data[di + k] = r1.data[si + k]!;
      img.data[di + 3] = 255;
    }
  return { img, ox: (tx0 - OX) * TILE, oy: (ty0 - OY) * TILE };
}

/** 바닥 그림 조각의 한 변(칸). 2와 3의 배수여야 조각 경계에서 줄무늬·발치 무늬가 어긋나지 않는다. */
export const BASE_CHUNK = 72;
/** 조각을 그릴 때 둘레에 더 그리는 칸(오토타일·벽면·테두리가 이웃 칸을 보고 그려지기 때문). */
const BASE_MARGIN = 6;

/** 장면의 [x0,x1) x [y0,y1) 칸만 떼어 낸 장면(오브젝트 제외). */
function sliceScene(scene: TownScene, x0: number, y0: number, x1: number, y1: number): TownScene {
  const inside = (x: number, y: number) => x >= x0 - 1 && x < x1 + 1 && y >= y0 - 1 && y < y1 + 1;
  return {
    w: x1 - x0,
    h: y1 - y0,
    ground: scene.ground.slice(y0, y1).map((r) => r.slice(x0, x1)),
    auto: scene.auto.slice(y0, y1).map((r) => r.slice(x0, x1)),
    decals: scene.decals.filter((d) => inside(d.x, d.y)).map((d) => ({ ...d, x: d.x - x0, y: d.y - y0 })),
    stretches: scene.stretches.filter((s) => s.x < x1 && s.x + s.w > x0 && s.y < y1 && s.y + s.h > y0).map((s) => ({ ...s, x: s.x - x0, y: s.y - y0 })),
    objects: [],
    ledges: (scene.ledges ?? []).filter((l) => inside(l.x, l.y)).map((l) => ({ ...l, x: l.x - x0, y: l.y - y0 })),
    heights: scene.heights?.slice(y0, y1).map((r) => r.slice(x0, x1)),
    bgs: (scene.bgs ?? []).filter((b) => b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0).map((b) => ({ ...b, x: b.x - x0, y: b.y - y0 })),
  };
}

/** 바닥 그림을 BASE_CHUNK 칸 조각으로 나눠 저장하고, 타운맵용 축소 지도도 조각별로 이어 붙여 만든다. */
function writeBaseTiles(scene: TownScene, collision: string[]): { cols: number; rows: number; mini: Img } {
  const cols = Math.ceil(scene.w / BASE_CHUNK);
  const rows = Math.ceil(scene.h / BASE_CHUNK);
  const mini = makeImg(scene.w * MINI_PX, scene.h * MINI_PX);
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) {
      const x0 = tx * BASE_CHUNK, y0 = ty * BASE_CHUNK;
      const x1 = Math.min(scene.w, x0 + BASE_CHUNK), y1 = Math.min(scene.h, y0 + BASE_CHUNK);
      const ex0 = Math.max(0, x0 - BASE_MARGIN), ey0 = Math.max(0, y0 - BASE_MARGIN);
      const ex1 = Math.min(scene.w, x1 + BASE_MARGIN), ey1 = Math.min(scene.h, y1 + BASE_MARGIN);
      const big = to24(renderTown(sliceScene(scene, ex0, ey0, ex1, ey1)));
      const tile = makeImg((x1 - x0) * TILE, (y1 - y0) * TILE);
      blit(tile, big, (x0 - ex0) * TILE, (y0 - ey0) * TILE, tile.w, tile.h, 0, 0);
      writePng(join(outDir, `world-base-${tx}-${ty}.png`), tile);
      const m = renderMiniMap(tile, collision.slice(y0, y1).map((r) => r.slice(x0, x1)), TILE);
      blit(mini, m, 0, 0, m.w, m.h, x0 * MINI_PX, y0 * MINI_PX);
      // 조각마다 큰 그림 버퍼를 쓰므로 가능하면(node --expose-gc) 바로 치워 메모리가 쌓이지 않게 한다.
      (globalThis as { gc?: () => void }).gc?.();
    }
  return { cols, rows, mini };
}

function main(): void {
  const maps = loadMaps();
  const errors = [...validateWorld(maps)];
  if (errors.length > 0) throw new Error("지도 검증 실패:\n" + errors.join("\n"));
  // 태초마을 덩어리와, 거기서 워프로 닿는 덩어리(동굴·④ 쪽)를 한 좌표계에 놓는다(워프로 닿지 않는 지도는 뺀다).
  const layout = layoutAll(maps, "tc-town");
  if (layout.errors.length > 0) throw new Error("월드 배치 실패:\n" + layout.errors.join("\n"));
  const members = maps.filter((m) => layout.origins.has(m.id));
  if (!members.some((m) => m.id === "tc-town")) throw new Error("tc-town 지도가 없다");
  const merged = mergeScenes(members.map((m) => ({ scene: mapToScene(m), origin: layout.origins.get(m.id)! })));
  const { scene, covered } = padScene(merged.scene, merged.covered, MARGIN);

  // 충돌: 지도가 없는 칸은 막힘
  const collision = buildCollision(scene).map((row, y) => row.split("").map((c, x) => (covered[y]![x] ? c : "#")).join(""));

  // 바닥 그림(오브젝트 제외): 한 장으로 그리면 서버·앱 메모리를 수백 MB 쓰므로 조각마다 따로 그려 저장한다.
  mkdirSync(outDir, { recursive: true });
  const baseTiles = writeBaseTiles(scene, collision);

  // 오브젝트 그림 모음
  const shown = scene.objects.filter((o) => !(PALETTE[o.id] as ObjectDef).invisible); // 그림 없는 문(closedExit)은 그리지 않는다
  const ids = [...new Set(shown.map((o) => o.id))].sort();
  const parts = ids.map((id) => ({ id, ...extractSprite(id) }));
  const gold = scene.bgs?.find((bg) => bg.file === "maps/hgss/Goldenrod_City_HGSS.png");
  const rail = gold && goldenrodRail(gold, readPng(join(root, "data/assets", gold.file)), TILE);
  const scaled = [...parts.map((p) => ({ ...p, img: to24(p.img) })), ...(rail?.sprites ?? [])];
  const atlasW = Math.max(...scaled.map((p) => p.img.w));
  const atlasH = scaled.reduce((s, p) => s + p.img.h, 0);
  const atlas = makeImg(atlasW, atlasH);
  const sprites: Record<string, SpriteInfo> = {};
  let ay = 0;
  for (const p of scaled) {
    blit(atlas, p.img, 0, 0, p.img.w, p.img.h, 0, ay);
    sprites[p.id] = { ax: 0, ay, w: p.img.w, h: p.img.h, ox: p.ox, oy: p.oy };
    ay += p.img.h;
  }
  writePng(join(outDir, "world-objects.png"), atlas);

  // 그리는 순서: renderTown 과 같게 발밑(footprint 아래 줄)이 위일수록 먼저
  const bottom = (o: { id: PaletteId; y: number }) => {
    const d = PALETTE[o.id] as ObjectDef;
    return o.y + d.footprint.y + d.footprint.h;
  };
  const placed = shown.map((o) => {
    const d = PALETTE[o.id] as ObjectDef;
    // 지붕 아래까지 통로를 연장한 범위: 이 안의 플레이어를 가리지 않도록 화면에서 게이트만 반투명하게 그린다.
    const passage = d.passage && { x: d.passage.x, y: 0, w: d.passage.w, h: d.passage.y + d.passage.h };
    return { id: o.id, x: o.x, y: o.y, b: bottom(o), ...(isFloorObject(d) ? { floor: true } : {}), ...(passage ? { passage } : {}) };
  });

  const objects = [...placed, ...(rail?.objects ?? [])].sort((a, b) => a.b - b.b);
  const town = members.find((m) => m.id === "tc-town")!;
  const o = layout.origins.get("tc-town")!;
  const start = { x: o.x - merged.offset.x + MARGIN + town.start.x, y: o.y - merged.offset.y + MARGIN + town.start.y };
  const info = members.map((m) => {
    const org = layout.origins.get(m.id)!;
    return { id: m.id, name: m.name, region: m.region, section: m.section, ...(m.indoor ? { indoor: true } : {}), ...(m.weather ? { weather: m.weather } : {}), x: org.x - merged.offset.x + MARGIN, y: org.y - merged.offset.y + MARGIN, w: m.rows[0]!.length, h: m.rows.length };
  });
  // 건물 문(센터·상점 등): 월드 좌표. 걷기에서 문 칸에 도착하면 이름으로 센터·상점을 연다.
  const doors = members.flatMap((m) => {
    const org = layout.origins.get(m.id)!;
    return m.doors.map((d) => ({ x: org.x - merged.offset.x + MARGIN + d.x, y: org.y - merged.offset.y + MARGIN + d.y, interior: d.interior, name: d.name }));
  });
  // 워프: 월드 칸 좌표. 걷기에서 (x,y)에 도착하면 (toX,toY)로 옮겨 서고 dir 쪽을 본다.
  const wx = (id: string, p: { x: number; y: number }) => ({ x: layout.origins.get(id)!.x - merged.offset.x + MARGIN + p.x, y: layout.origins.get(id)!.y - merged.offset.y + MARGIN + p.y });
  const warps = members.flatMap((m) =>
    m.warps.map((w) => {
      const from = wx(m.id, w);
      const to = wx(w.target, w.to);
      return { x: from.x, y: from.y, toX: to.x, toY: to.y, dir: w.dir, ...(w.fall ? { fall: true } : {}), ...(w.via ? { via: w.via } : {}) };
    }),
  );
  // 풀베기 나무: 월드 칸 좌표. 충돌 격자에는 넣지 않는다(앱이 동적으로 막고, 베면 사라진다).
  const trees = members.flatMap((m) => m.cutTrees.map((t) => wx(m.id, t)));
  // 바위깨기 바위·줍기 아이템: 월드 칸 좌표. 바위는 trees 처럼 충돌 격자에 넣지 않고 앱이 동적으로 막는다(부수면 사라진다). 줍기는 서버가 계정별로 한 번만 준다.
  const rocks = members.flatMap((m) => m.rocks.map((r) => wx(m.id, r)));
  // 괴력으로 미는 큰 바위(월드 칸 좌표, 충돌 격자에 넣지 않고 앱이 동적으로 막는다)와 폭포 직사각형(월드 칸 좌표, 칸 자체는 충돌 격자에서 막혀 있다).
  const boulders = members.flatMap((m) => m.boulders.map((b) => wx(m.id, b)));
  const waterfalls = members.flatMap((m) =>
    m.waterfalls.map((f) => {
      const a = wx(m.id, { x: f.x0, y: f.y0 });
      const b = wx(m.id, { x: f.x1, y: f.y1 });
      return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
    }),
  );
  // 암벽오르기 암벽 직사각형(월드 칸 좌표, 칸 자체는 충돌 격자에서 막혀 있다). 앱이 암벽오르기로 줄을 따라 오르내리는 데 쓰고, 서버가 위치를 확인하는 데도 쓴다.
  const rockClimbs = members.flatMap((m) =>
    m.rockClimbs.map((f) => {
      const a = wx(m.id, { x: f.x0, y: f.y0 });
      const b = wx(m.id, { x: f.x1, y: f.y1 });
      return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
    }),
  );
  // 열매나무: 월드 칸 좌표. id 는 지도 id 와 칸으로 정한다(서버가 하루에 한 번 지급 기록에 쓴다). 그림 칸 번호 frame 은 berry-tree.png 의 열매 종류.
  const berries = members.flatMap((m) => m.berries.map((b) => ({ id: `b-${m.id}-${b.x}-${b.y}`, item: b.item, frame: Math.max(0, Object.keys(BERRY_COLORS).indexOf(b.item)), ...wx(m.id, b) })));
  const pickups = members.flatMap((m) => m.pickups.map((q) => ({ id: q.id, item: q.item, qty: q.qty, ...wx(m.id, q) })));
  /** 얼음 바닥 칸(월드 칸 좌표): 앱이 밟으면 같은 방향으로 미끄러지게 한다(쌍둥이섬 동굴). 충돌 격자는 그냥 걸을 수 있는 칸이다. */
  const ice = members.flatMap((m) => {
    const sc = mapToScene(m);
    const out: { x: number; y: number }[] = [];
    for (let y = 0; y < sc.h; y++) for (let x = 0; x < sc.w; x++) if (sc.ground[y]![x] === "seaCaveIce") out.push(wx(m.id, { x, y }));
    return out;
  });
  /** 필드 트레이너·말 거는 사람(월드 칸 좌표). 앱이 그림을 그리고 막고 시야로 싸움을 건다 */
  const trainers = members.flatMap((m) => m.trainers.map((t) => ({ id: t.id, dir: t.dir, sheet: t.sheet, nameKo: t.nameKo, line: t.line, afterLine: t.afterLine, ...(t.talkOnly ? { talkOnly: true } : {}), ...wx(m.id, t) })));
  /** 전설 포켓몬이 선 칸(월드 칸 좌표). 앱이 그림을 그리고 막고, 서버가 전투 시작을 확인한다 */
  const legendaries = members.flatMap((m) => m.legendaries.map((l) => ({ id: l.id, species: l.species, level: l.level, ...wx(m.id, l) })));
  writePng(join(outDir, "tree-cut.png"), drawCutTree());
  writePng(join(outDir, "rock-smash.png"), drawSmashRock());
  writePng(join(outDir, "pickup.png"), drawPickup());
  writePng(join(outDir, "berry-tree.png"), drawBerryTrees());
  writePng(join(outDir, "boulder.png"), drawBoulder());
  const regionMinis = splitRegionMinis(baseTiles.mini, info);
  // 다리(월드 칸 좌표): 양 끝 칸은 바닥 그림에 널빤지로 구워져 있고, 가운데 칸(위층)은 앱이 bridge-deck.png 로 플레이어 위에 덧그린다.
  const bridges = members.flatMap((m) =>
    m.bridges.map((b) => {
      const a = wx(m.id, { x: b.x1, y: b.y1 });
      const z = wx(m.id, { x: b.x2, y: b.y2 });
      return { axis: b.axis, x1: a.x, y1: a.y, x2: z.x, y2: z.y };
    }),
  );
  writePng(join(outDir, "bridge-deck.png"), drawBridgeDeck());
  // 타운맵용 구간 한 장 그림: 지도 하나를 오브젝트(건물·나무)까지 그려 칸당 MAP_PIC_PX 픽셀로 줄인다. 조각(-link)은 본 지도에 속하므로 만들지 않는다.
  const memberIds = new Set(members.map((m) => m.id));
  for (const m of members) {
    if (baseMapId(m.id, memberIds) !== m.id) continue;
    writePng(join(outDir, `map-${m.id}.png`), downscaleBox(renderTown(mapToScene(m)), T / MAP_PIC_PX));
    (globalThis as { gc?: () => void }).gc?.();
  }
  const links = computeLinks(members, (mapId, point) => {
    const { x, y } = wx(mapId, point);
    return collision[y]?.[x] === "~";
  });
  const json = {
    tile: TILE,
    w: scene.w,
    h: scene.h,
    start,
    collision,
    heights: scene.heights!.map((r) => r.join("")),
    baseTiles: { size: BASE_CHUNK, cols: baseTiles.cols, rows: baseTiles.rows },
    maps: info,
    // 타운맵 구간 한 장 그림(map-<id>.png, 칸당 px 픽셀)과 지도별 출구·연결 조각 자리(packages/field/src/maplinks.ts)
    mapPics: { px: MAP_PIC_PX },
    exits: links.exits,
    attach: links.attach,
    // 지역별 축소 지도(world-mini-<key>.png)의 크기(칸)와 그 안에 놓인 지도들의 자리(월드 칸 → 축소 지도 칸). 광장은 key=plaza.
    minis: Object.fromEntries(regionMinis.map((r) => [r.key, { w: r.w, h: r.h, maps: r.maps }])),
    doors,
    warps,
    trees,
    rocks,
    boulders,
    waterfalls,
    rockClimbs,
    pickups,
    berries,
    bridges,
    legendaries,
    trainers,
    ice,
    sprites,
    objects,
    // 밤 불빛 자리(월드 칸 좌표): 건물 종류에서 자동으로 구한다. 앱이 밤 어둠 위에 따뜻하게 그린다. 원작 그림(bg:) 지도처럼 건물이 없으면 비어 있다.
    lights: buildLights(scene.objects),
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "world.json"), JSON.stringify(json));
  // 타운맵용 축소 지도(내 위치는 앱이 점으로 겹쳐 그린다). 전체 한 장과 지역마다 한 장.
  writePng(join(outDir, "world-mini.png"), baseTiles.mini);
  for (const r of regionMinis) writePng(join(outDir, `world-mini-${r.key}.png`), r.img);
  // 타운맵 '지역 전체'(R) 배경: 원작 HGSS 지역 지도 그림을 그대로 내보낸다(region-<지도 region: 값>.png). 구간 자리는 앱 쪽 apps/desktop/src/townmap/regionArt.ts.
  for (const [key, file] of Object.entries(REGION_ART_FILES)) {
    const src = join(root, "data/assets/maps/hgss/townmap", file);
    if (existsSync(src)) copyFileSync(src, join(outDir, `region-${key}.png`));
  }

  // 주인공 시트: 256x256(칸 64px, 행 아래·왼쪽·오른쪽·위 x 4프레임) -> 192x192(칸 48px). 없는 상태는 만들지 않는다(화면이 걷기 그림으로 대신한다).
  const made: string[] = [];
  for (const h of HEROES) {
    for (const mode of ["walk", "run", "bike", "surf"] as const) {
      const src = h[mode];
      if (src === undefined) continue;
      if (!existsSync(src)) throw new Error(`주인공 그림이 없다: ${src}`);
      const name = `hero-${h.id}-${mode}.png`;
      let img = readPng(src);
      if (mode === "surf") {
        if (!existsSync(SURF_MOUNT)) throw new Error(`파도타기 탈것 그림이 없다: ${SURF_MOUNT}`);
        img = withSurfMount(img, readPng(SURF_MOUNT));
      }
      writePng(join(outDir, name), to24(img));
      made.push(name);
    }
  }
  // 실내 NPC 시트(간호사·점원): 주인공과 같은 형식(칸 48px)
  const npcs = [
    { id: "nurse", src: gen4("NPC_115_Nurse_1") },
    { id: "clerk", src: gen4("NPC_114_Mart_F") },
    { id: "leader", src: gen4("NPC_148_Gym_Leader_Brock") },
    { id: "trainer", src: gen4("NPC_015_Camper") },
    { id: "trainer2", src: gen4("NPC_046_Hiker") },
    { id: "guide", src: gen4("NPC_073_Elder") },
    { id: "falkner", src: gen4("NPC_155_Gym_Leader_Falkner") },
    { id: "youngster", src: gen4("NPC_023_Youngster") },
    { id: "sage", src: gen4("NPC_072_Sage") },
    { id: "whitney", src: gen4("NPC_157_Gym_Leader_Whitney") },
    { id: "lass", src: gen4("NPC_025_Lass") },
    { id: "beauty", src: gen4("NPC_044_Beauty") },
    // 포켓몬리그 사천왕·챔피언(2026-12-14, 챔피언로드 3단계): Ultimate Gen4 겉모습 시트(원작 HGSS 인물). 방 그림 속에 이미 있는 사람은 InteriorNpc.hidden 으로 그리지 않지만 시트는 같이 내보낸다.
    { id: "will", src: gen4("NPC_171_Elite_Four_Will") },
    { id: "koga", src: gen4("NPC_172_Elite_Four_Koga") },
    { id: "bruno", src: gen4("NPC_173_Elite_Four_Bruno") },
    { id: "karen", src: gen4("NPC_174_Elite_Four_Karen") },
    { id: "lance", src: gen4("NPC_181_Champion_Lance") },
    // 이스터에그 ②: 은빛산 정상의 레드(원작 HGSS 겉모습, 필드 트레이너 시트)
    { id: "red", src: gen4("NPC_180_Champion_Red") },
    { id: "fisherman", src: gen4("NPC_068_Fisherman") },
    { id: "bugcatcher", src: gen4("NPC_013_Bug_Catcher") },
  ];
  for (const n of npcs) {
    if (!existsSync(n.src)) throw new Error(`NPC 그림이 없다: ${n.src}`);
    writePng(join(outDir, `npc-${n.id}.png`), to24(readPng(n.src)));
    made.push(`npc-${n.id}.png`);
  }
  console.log(`주인공 시트 ${made.length}개: ${made.join(", ")}`);
  console.log(`지도 ${members.map((m) => m.id).join(", ")} -> ${scene.w}x${scene.h}칸, 오브젝트 ${objects.length}개(종류 ${scaled.length}), 시작 ${start.x},${start.y}`);
  console.log(`출력: ${outDir}`);
}

main();
