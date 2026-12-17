// 샘플 마을을 PNG로 그리는 Node 도구(타일 32px 원본 크기로 그린 뒤 줄여 저장).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeImg, readPng, blit, scaleNearest, type Img } from "../src/png.js";
import { PALETTE, SHEETS, TILE_FIXES, type ObjectDef, type GroundDef, type SheetId, ROCK, NATURE_KEYS, NATURE_KEY_TOLERANCE } from "../src/palette.js";
import { autotileQuarters, neighborsFrom, quarterCell } from "../src/autotile.js";
import { heightAt, wallKinds, type TownScene, type WallKind } from "../src/town.js";
import { prepareBackdrop } from "./field-backdrops.js";
import { drawGoldenrodArch, drawPlazaPaving } from "./plaza-south-approach.js";

const T = 32;
const ASSET_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../data/assets/tiles");
const cache = new Map<SheetId, Img>();
function sheet(id: SheetId): Img {
  let s = cache.get(id);
  if (!s) cache.set(id, (s = fixSheet(id, readPng(join(ASSET_ROOT, SHEETS[id])))));
  return s;
}

const DATA_ASSET_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../data/assets");
const bgCache = new Map<string, Img>();
/** data/assets/ 아래 원작 지도 그림(bg). 한 번만 읽는다. */
export function bgImage(file: string): Img {
  let img = bgCache.get(file);
  if (!img) bgCache.set(file, (img = prepareBackdrop(file, readPng(join(DATA_ASSET_ROOT, file)))));
  return img;
}

/** 투명색 처리와 연못 가장자리 색 보정(TILE_FIXES). */
function fixSheet(id: SheetId, img: Img): Img {
  const k = TILE_FIXES.colorKey;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const near = Math.abs(d[i]! - k.r) <= k.tolerance && Math.abs(d[i + 1]! - k.g) <= k.tolerance && Math.abs(d[i + 2]! - k.b) <= k.tolerance;
    if (near || d[i + 3] === 0) d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
  }
  if (id === "nature" || id === "buildings" || id === "urban") {
    for (let i = 0; i < d.length; i += 4)
      for (const [kr, kg, kb] of id === "urban" ? TILE_FIXES.urbanKeys : NATURE_KEYS)
        if (Math.abs(d[i]! - kr) + Math.abs(d[i + 1]! - kg) + Math.abs(d[i + 2]! - kb) < (id === "urban" ? TILE_FIXES.urbanKeyTolerance : NATURE_KEY_TOLERANCE)) d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
  }
  const p = TILE_FIXES.pondRegion;
  if (id === p.sheet) {
    for (let y = p.row * T; y < (p.row + p.rows) * T; y++)
      for (let x = p.col * T; x < (p.col + p.cols) * T; x++) {
        const i = (y * img.w + x) * 4;
        if (d[i + 3] === 0) continue;
        for (const r of TILE_FIXES.pondRecolor) {
          if (d[i] === r.from[0] && d[i + 1] === r.from[1] && d[i + 2] === r.from[2]) {
            if (r.to) [d[i], d[i + 1], d[i + 2]] = r.to;
            else d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
          }
        }
      }
  }
  return img;
}

function drawTile(dst: Img, sheetId: SheetId, col: number, row: number, cx: number, cy: number): void {
  blit(dst, sheet(sheetId), col * T, row * T, T, T, cx * T, cy * T);
}

/** 격자 밖 원본도 바닥으로 쓰고, 필요할 때 원작 화면의 색을 적용한다. */
/** 바닥 위에 코드로 그리는 덧그림: 사다리(갈색 기둥 둘과 가로대, 칸 32px). */
function drawOverlay(dst: Img, kind: "ladder" | "fall" | "fallFoam", cx: number, cy: number): void {
  const put = (x: number, y: number, w: number, h: number, rgb: [number, number, number]) => {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const px = cx * T + x + i;
        const py = cy * T + y + j;
        if (px < 0 || py < 0 || px >= dst.w || py >= dst.h) continue;
        const o = (py * dst.w + px) * 4;
        dst.data[o] = rgb[0];
        dst.data[o + 1] = rgb[1];
        dst.data[o + 2] = rgb[2];
        dst.data[o + 3] = 255;
      }
  };
  if (kind === "fall" || kind === "fallFoam") {
    // 폭포 한 칸(32px). 위아래로 이어 붙여도 끊기지 않게 세로 줄은 칸 안 같은 자리에서 그린다.
    put(0, 0, 32, 32, [48, 140, 232]);
    for (let y = 0; y < 32; y += 8) put(0, y + 5, 32, 3, [36, 118, 214]); // 물결 띠(짙음)
    for (const x of [3, 10, 17, 24, 29]) {
      put(x, 0, 2, 32, [86, 176, 246]);
      put(x, 6, 2, 8, [190, 226, 252]);
      put(x, 20, 2, 7, [190, 226, 252]);
    }
    if (kind === "fallFoam") {
      put(0, 0, 32, 32, [226, 242, 255]);
      for (let x = 0; x < 32; x += 6) put(x, 3 + ((x / 6) % 2) * 5, 3, 9, [150, 206, 248]);
      put(0, 22, 32, 10, [200, 232, 252]);
    }
    return;
  }
  put(8, 0, 4, 32, [96, 62, 34]); // 왼쪽 기둥
  put(20, 0, 4, 32, [96, 62, 34]); // 오른쪽 기둥
  put(8, 0, 1, 32, [140, 98, 58]); // 기둥 밝은 쪽
  put(20, 0, 1, 32, [140, 98, 58]);
  for (let y = 3; y < 32; y += 7) {
    put(12, y, 8, 3, [150, 104, 60]); // 가로대
    put(12, y + 3, 8, 1, [70, 44, 24]); // 그림자
  }
}

function drawGround(dst: Img, def: GroundDef, cx: number, cy: number): void {
  drawGroundBase(dst, def, cx, cy);
  if (def.overlay) drawOverlay(dst, def.overlay, cx, cy);
}

function drawGroundBase(dst: Img, def: GroundDef, cx: number, cy: number): void {
  if (!def.source && !def.colorShift) return drawTile(dst, def.tile.sheet, def.tile.col, def.tile.row, cx, cy);
  const src = def.source ?? { x: def.tile.col * T, y: def.tile.row * T, w: T, h: T };
  const piece = makeImg(src.w, src.h);
  blit(piece, sheet(def.tile.sheet), src.x, src.y, src.w, src.h, 0, 0);
  if (def.colorShift) for (let i = 0; i < piece.data.length; i += 4)
    for (let k = 0; k < 3; k++) piece.data[i + k] = Math.max(0, Math.min(255, piece.data[i + k]! + def.colorShift[k]!));
  const tile = src.w === T && src.h === T ? piece : scaleNearest(piece, T, T);
  blit(dst, tile, 0, 0, T, T, cx * T, cy * T);
}

type Rect16 = { x: number; y: number; w: number; h: number };

/** 눈 덮인 바위(rockFloorSnow): 갈색 바위 그림을 이 색과 섞어 하얗게 만든다. */
const SNOW_TINT = [238, 244, 250] as const;

/** nature 시트 사각형 복사(좌우 반전 선택). */
function blitRock(dst: Img, r: Rect16, dx: number, dy: number, flip: boolean | "y" | "xy" = false, h = r.h, w = r.w, shade = 1, snow = false): void {
  const src = sheet("nature");
  if (!flip && shade === 1 && !snow) {
    blit(dst, src, r.x, r.y, w, h, dx, dy);
    return;
  }
  const tmp = makeImg(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const fx = flip === true || flip === "xy";
      const fy = flip === "y" || flip === "xy";
      const si = ((r.y + (fy ? h - 1 - y : y)) * src.w + r.x + (fx ? w - 1 - x : x)) * 4;
      const di = (y * w + x) * 4;
      for (let k = 0; k < 4; k++) tmp.data[di + k] = src.data[si + k]!;
      if (snow && tmp.data[di + 3]! > 0) for (let k = 0; k < 3; k++) tmp.data[di + k] = Math.round(tmp.data[di + k]! * 0.3 + SNOW_TINT[k]! * 0.7);
      if (shade !== 1) for (let k = 0; k < 3; k++) tmp.data[di + k] = Math.round(tmp.data[di + k]! * shade);
    }
  blit(dst, tmp, 0, 0, w, h, dx, dy);
}

/** 칸 좌표로 정해지는 의사 난수(0~15). 같은 지도면 항상 같은 그림이 나온다. */
function cellHash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) & 15;
}

/** 갈색 흙바닥 한 칸. 조각 둘(ROCK.floors)과 좌우·상하 반전을 칸마다 섞어 이어 붙인 자국을 줄인다. 무늬가 다른 조각은 드물게 쓴다. */
function drawRockFloor(dst: Img, cx: number, cy: number, snow = false): void {
  const k = cellHash(cx, cy);
  const [main, alt] = ROCK.floors;
  const pick = k < 8 ? [main, false] : k < 11 ? [main, true] : k < 13 ? [main, "y"] : k < 15 ? [alt, false] : [alt, "xy"];
  blitRock(dst, pick[0] as Rect16, cx * T, cy * T, pick[1] as boolean | "y" | "xy", undefined, undefined, 1, snow);
}

/** 계단 한 칸: 흙바닥 위에 public-gen4 의 갈색 바위 계단 조각(ROCK.stairTile)을 얹는다. */
function drawStair(dst: Img, cx: number, cy: number): void {
  drawRockFloor(dst, cx, cy);
  drawTile(dst, "outside", ROCK.stairTile.col, ROCK.stairTile.row, cx, cy);
}

/** 벽면 한 칸(윗줄 top 또는 발치 foot). 줄무늬 22 + 22 + 발치 20 = 64px 를 두 칸에 나눠 그린다. 벽 끝(옆 칸이 같은 벽이 아님)에는 테두리·발치 끝을 덧그린다. */
function drawWallCell(dst: Img, kind: WallKind, x: number, y: number, westEnd: boolean, eastEnd: boolean, snow = false): void {
  const px = x * T;
  const py = y * T;
  const st = ROCK.strata[x % 2]!;
  const sh = kind === "top" ? ROCK.wallShadeTop : ROCK.wallShadeFoot;
  if (kind === "top") {
    blitRock(dst, st, px, py, false, st.h, st.w, sh, snow);
    blitRock(dst, st, px, py + 22, false, 10, st.w, sh, snow);
    if (westEnd) {
      blitRock(dst, ROCK.rimLeft, px, py, false, undefined, undefined, 1, snow);
      blitRock(dst, ROCK.rimLeft, px, py + 16, false, undefined, undefined, 1, snow);
    }
    if (eastEnd) {
      blitRock(dst, ROCK.rimRight, px + 16, py, false, undefined, undefined, 1, snow);
      blitRock(dst, ROCK.rimRight, px + 16, py + 16, false, undefined, undefined, 1, snow);
    }
    return;
  }
  blitRock(dst, { ...st, y: st.y + 10 }, px, py, false, 12, st.w, sh, snow);
  const fi = ROCK.footInterior[x % 3]!;
  const half = (sx: number, dx: number) => blitRock(dst, { x: sx, y: ROCK.footY, w: 16, h: ROCK.footH }, px + dx, py + 12, false, ROCK.footH, 16, ROCK.footShade, snow);
  half(westEnd ? ROCK.footCapLeft.x : fi, 0);
  half(eastEnd ? ROCK.footCapRight.x : fi + 16, 16);
  if (westEnd) blitRock(dst, ROCK.rimLeft, px, py, false, 12, undefined, 1, snow);
  if (eastEnd) blitRock(dst, ROCK.rimRight, px + 16, py, false, 12, undefined, 1, snow);
}

/** 높이층: 벽면·계단·테두리를 그린다(바닥 위, 연못·물체 아래). */
function drawRock(dst: Img, scene: TownScene): void {
  const walls = wallKinds(scene);
  for (let y = 0; y < scene.h; y++)
    for (let x = 0; x < scene.w; x++) {
      const kind = walls[y]![x];
      if (kind) {
        drawWallCell(dst, kind, x, y, walls[y]![x - 1] !== kind, walls[y]![x + 1] !== kind, scene.ground[y]![x] === "rockFloorSnow");
        continue;
      }
      if (PALETTE[scene.ground[y]![x]!].type === "stair") {
        drawStair(dst, x, y);
        continue;
      }
      const h = heightAt(scene, x, y);
      if (h === 0) continue;
      const snow = scene.ground[y]![x] === "rockFloorSnow";
      const lower = (dx: number, dy: number) => x + dx >= 0 && y + dy >= 0 && x + dx < scene.w && y + dy < scene.h && heightAt(scene, x + dx, y + dy) < h;
      const n = lower(0, -1);
      const wl = lower(-1, 0);
      const e = lower(1, 0);
      const px = x * T;
      const py = y * T;
      if (n) blitRock(dst, wl ? ROCK.rimTopLeft : ROCK.rimTop[x % 2]!, px, py, false, undefined, undefined, 1, snow);
      else if (wl) blitRock(dst, ROCK.rimLeft, px, py, false, undefined, undefined, 1, snow);
      if (n) blitRock(dst, e ? ROCK.rimTopRight : ROCK.rimTop[(x + 1) % 2]!, px + 16, py, false, undefined, undefined, 1, snow);
      else if (e) blitRock(dst, ROCK.rimRight, px + 16, py, false, undefined, undefined, 1, snow);
      if (wl) blitRock(dst, ROCK.rimLeft, px, py + 16, false, undefined, undefined, 1, snow);
      if (e) blitRock(dst, ROCK.rimRight, px + 16, py + 16, false, undefined, undefined, 1, snow);
    }
}

let forestPathSheet: Img | undefined;
let marshGrassSheet: Img | undefined;
function drawAutotile(dst: Img, sheetId: SheetId, q: number[], cx: number, cy: number, tone?: "forestPath" | "marshGrass"): void {
  let src = sheet(sheetId);
  if (tone === "forestPath") {
    if (!forestPathSheet) {
      forestPathSheet = makeImg(src.w, src.h);
      blit(forestPathSheet, src, 0, 0, src.w, src.h, 0, 0);
      const d = forestPathSheet.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
        if (r >= 175 && g >= 145 && b < 175 && r >= g) {
          d[i] = Math.round(r * .52); d[i + 1] = Math.round(g * .57); d[i + 2] = Math.round(b * .69);
        }
      }
    }
    src = forestPathSheet;
  } else if (tone === "marshGrass") {
    if (!marshGrassSheet) {
      marshGrassSheet = makeImg(src.w, src.h);
      blit(marshGrassSheet, src, 0, 0, src.w, src.h, 0, 0);
      const d = marshGrassSheet.data;
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3] || d[i + 1]! <= d[i]!) continue;
        d[i] = Math.min(255, d[i]! + 31);
        d[i + 1] = Math.round(d[i + 1]! * .88);
        d[i + 2] = Math.round(d[i + 2]! * .66);
      }
    }
    src = marshGrassSheet;
  }
  q.forEach((n, i) => {
    const { col, row } = quarterCell(n);
    blit(dst, src, col * 16, row * 16, 16, 16, cx * T + (i % 2) * 16, cy * T + Math.floor(i / 2) * 16);
  });
}

/** NatureRMXP 의 물가(64×64 외곽과 안쪽 모서리)를 기존 RMXP 분할 번호로 배치한다. */
function drawSea(dst: Img, q: number[], cx: number, cy: number, ocean = false): void {
  const parts: Record<number, [number, number]> = {
    13: [16, 624], 15: [32, 624], 16: [48, 624], 18: [64, 624],
    25: [16, 640], 27: [32, 640], 28: [48, 640], 30: [64, 640],
    31: [16, 656], 33: [32, 656], 34: [48, 656], 36: [64, 656],
    43: [16, 672], 45: [32, 672], 46: [48, 672], 48: [64, 672],
    5: [111, 653], 6: [95, 653], 11: [111, 637], 12: [95, 637],
  };
  q.forEach((n, i) => {
    const [x, y] = parts[n]!;
    blit(dst, sheet("nature"), x, y, 16, 16, cx * T + (i % 2) * 16, cy * T + Math.floor(i / 2) * 16);
  });
  if (ocean) {
    const src = sheet("nature");
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = ((cy * T + y) * dst.w + cx * T + x) * 4;
      if (dst.data[i] !== 104 || dst.data[i + 1] !== 176 || dst.data[i + 2] !== 232) continue;
      const si = ((812 + Math.floor(y / 2)) * src.w + 666 + Math.floor(x / 2)) * 4;
      for (let k = 0; k < 3; k++) dst.data[i + k] = src.data[si + k]!;
    }
  }
}

/** 습지의 픽셀 장식. 외부 그림 없이 물살·갈대와 데크 가장자리만 그린다. */
function paintTileBox(dst: Img, cx: number, cy: number, x: number, y: number, w: number, h: number, rgb: [number, number, number]): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
    const k = ((cy * T + j) * dst.w + cx * T + i) * 4;
    dst.data[k] = rgb[0]; dst.data[k + 1] = rgb[1]; dst.data[k + 2] = rgb[2]; dst.data[k + 3] = 255;
  }
}

function drawMarshWater(dst: Img, quarters: number[], cx: number, cy: number, reeds: boolean): void {
  drawSea(dst, quarters, cx, cy);
  // Nature 시트의 밝은 파랑을 녹청색 얕은 물로, 해안은 흙빛으로 바꾼다.
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const i = ((cy * T + y) * dst.w + cx * T + x) * 4;
    const r = dst.data[i]!, g = dst.data[i + 1]!, b = dst.data[i + 2]!;
    if (b > g + 36 && g > r + 30) {
      dst.data[i] = r - 29; dst.data[i + 1] = g - 40; dst.data[i + 2] = b - 99;
    }
  }
  const put = (x: number, y: number, w: number, h: number, rgb: [number, number, number]) =>
    paintTileBox(dst, cx, cy, x, y, w, h, rgb);
  const hash = cellHash(cx, cy);
  if (reeds) {
    for (const [x, y] of [[6, 10 + (hash % 3) * 2], [18, 4], [26, 11]] as const) {
      put(x - 4, y + 14, 8, 2, [60, 112, 106]);
      put(x, y + 2, 2, 14, [114, 117, 60]);
      put(x - 4, y + 7, 4, 2, [133, 143, 71]);
      put(x + 2, y + 10, 4, 2, [160, 150, 87]);
      put(x - 2, y, 4, 6, [116, 83, 56]);
      put(x - 2, y, 2, 4, [173, 121, 68]);
    }
  } else if (hash < 4 && quarters[0] === 27 && quarters[1] === 28 && quarters[2] === 33 && quarters[3] === 34) {
    const x = 4 + hash * 4;
    put(x, 10 + hash * 4, 10, 2, [110, 164, 151]);
    put(x + 4, 16 + hash * 4, 6, 2, [93, 151, 140]);
  }
}

function drawMarshDeckEdges(dst: Img, scene: TownScene, x: number, y: number): void {
  const edge = (dx: number, dy: number) => {
    const tile = scene.auto[y + dy]?.[x + dx];
    return tile === "marshWater" || tile === "marshReeds";
  };
  // 물과 맞닿는 널빤지 둘레만 모서리와 짧은 말뚝을 드러낸다.
  const put = (u: number, v: number, w: number, h: number, rgb: [number, number, number]) =>
    paintTileBox(dst, x, y, u, v, w, h, rgb);
  const trim: [number, number, number] = [120, 85, 53];
  const highlight: [number, number, number] = [223, 183, 125];
  if (edge(-1, 0)) { put(0, 0, 4, 32, trim); put(4, 0, 2, 32, highlight); }
  if (edge(1, 0)) { put(28, 0, 4, 32, trim); put(26, 0, 2, 32, highlight); }
  if (edge(0, -1)) { put(0, 0, 32, 4, trim); put(4, 4, 24, 2, highlight); }
  if (edge(0, 1)) {
    put(0, 26, 32, 2, highlight); put(0, 28, 32, 4, trim);
    put(4, 24, 4, 8, [92, 67, 44]); put(4, 24, 2, 2, highlight);
  }
}

/** compose 가 있는 물체(연구소): 원본 사각형을 잘라 키우고 조각을 덧붙여 그린다. */
function keyOutColors(img: Img, colors: [number, number, number][] | undefined): void {
  if (!colors?.length) return;
  for (let i = 0; i < img.data.length; i += 4)
    for (const k of colors) if (img.data[i] === k[0] && img.data[i + 1] === k[1] && img.data[i + 2] === k[2]) img.data[i + 3] = 0;
}

function drawComposed(dst: Img, d: ObjectDef, rx: number, ry: number): void {
  const c = d.compose!;
  const tmp = makeImg(c.src.w, c.src.h);
  if (!c.blank) blit(tmp, sheet(d.region.sheet), c.src.x, c.src.y, c.src.w, c.src.h, 0, 0);
  keyOutColors(tmp, c.transparentColors);
  if (c.alphaMask) {
    const mask = sheet(c.alphaMask.sheet);
    const { src, x, y } = c.alphaMask;
    for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) {
      const tx = x + i, ty = y + j;
      if (tx < 0 || ty < 0 || tx >= tmp.w || ty >= tmp.h) continue;
      const alpha = mask.data[((src.y + j) * mask.w + src.x + i) * 4 + 3]!;
      if (!alpha) tmp.data[(ty * tmp.w + tx) * 4 + 3] = 0;
    }
  }
  if (c.transparentRange) {
    const { min, max } = c.transparentRange;
    for (let i = 0; i < tmp.data.length; i += 4)
      if (tmp.data[i]! >= min[0] && tmp.data[i]! <= max[0] && tmp.data[i + 1]! >= min[1] && tmp.data[i + 1]! <= max[1] && tmp.data[i + 2]! >= min[2] && tmp.data[i + 2]! <= max[2]) tmp.data[i + 3] = 0;
  }
  for (const m of c.mask ?? [])
    for (let y = m.y; y < m.y + m.h; y++)
      for (let x = m.x; x < m.x + m.w; x++) {
        const lx = x - c.src.x;
        const ly = y - c.src.y;
        if (lx >= 0 && ly >= 0 && lx < c.src.w && ly < c.src.h) tmp.data[(ly * c.src.w + lx) * 4 + 3] = 0;
      }
  let base = tmp;
  if (c.rotate90) {
    base = makeImg(tmp.h, tmp.w);
    for (let y = 0; y < tmp.h; y++) for (let x = 0; x < tmp.w; x++) {
      const si = (y * tmp.w + x) * 4;
      const di = (x * base.w + (tmp.h - 1 - y)) * 4;
      for (let k = 0; k < 4; k++) base.data[di + k] = tmp.data[si + k]!;
    }
  }
  if (c.flipX) {
    const flipped = makeImg(base.w, base.h);
    for (let y = 0; y < base.h; y++) for (let x = 0; x < base.w; x++) {
      const si = (y * base.w + x) * 4;
      const di = (y * base.w + (base.w - 1 - x)) * 4;
      for (let k = 0; k < 4; k++) flipped.data[di + k] = base.data[si + k]!;
    }
    base = flipped;
  }
  const big = scaleNearest(base, base.w * c.scale, base.h * c.scale);
  for (const o of c.overlays ?? []) {
    const piece = makeImg(o.src.w, o.src.h);
    blit(piece, sheet(o.sheet), o.src.x, o.src.y, o.src.w, o.src.h, 0, 0);
    keyOutColors(piece, c.transparentColors);
    const os = o.scale ?? c.scale;
    const pb = scaleNearest(piece, o.src.w * os, o.src.h * os);
    blit(big, pb, 0, 0, pb.w, pb.h, o.x, o.y);
  }
  blit(dst, big, 0, 0, big.w, big.h, rx * T + c.dx, ry * T + c.dy);
}

function drawObject(dst: Img, d: ObjectDef, rx: number, ry: number): void {
  if (d.art === "goldenrodArch") {
    drawGoldenrodArch(dst, rx * T, ry * T);
    return;
  }
  if (d.compose) {
    drawComposed(dst, d, rx, ry);
    return;
  }
  const src = sheet(d.region.sheet);
  const x0 = d.region.col * T;
  const y0 = d.region.row * T;
  const w = d.region.cols * T;
  const h = d.region.rows * T;
  // 건너뛸 사각형을 뺀 임시 복사본을 만든다.
  const tmp = makeImg(w, h);
  blit(tmp, src, x0, y0, w, h, 0, 0);
  for (const s of d.skip ?? []) {
    for (let y = s.y; y < s.y + s.h; y++)
      for (let x = s.x; x < s.x + s.w; x++) {
        const lx = x - x0;
        const ly = y - y0;
        if (lx < 0 || ly < 0 || lx >= w || ly >= h) continue;
        tmp.data[(ly * w + lx) * 4 + 3] = 0;
      }
  }
  blit(dst, tmp, 0, 0, w, h, rx * T, ry * T);
}

export function renderTown(scene: TownScene): Img {
  const out = makeImg(scene.w * T, scene.h * T);
  // 1) 바닥
  for (let y = 0; y < scene.h; y++)
    for (let x = 0; x < scene.w; x++) {
      const id = scene.ground[y]![x]!;
      const g = PALETTE[id];
      if (id === "goldenrodPaving" || id === "plazaAlleyPaving") {
        drawPlazaPaving(out, x * T, y * T, id === "goldenrodPaving");
        continue;
      }
      if (g.type === "ground") {
        drawGround(out, g as GroundDef, x, y);
        if (id === "marshDeck") drawMarshDeckEdges(out, scene, x, y);
      }
      else if (g.type === "rockFloor" || g.type === "stair") drawRockFloor(out, x, y, g.type === "rockFloor" && (g as { snow?: boolean }).snow === true);
    }
  // 2) 오토타일(길, 풀숲)
  for (let y = 0; y < scene.h; y++)
    for (let x = 0; x < scene.w; x++) {
      const id = scene.auto[y]![x];
      if (!id) continue;
      const d = PALETTE[id];
      if (d.type !== "autotile") continue;
      const same = (dx: number, dy: number) => {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= scene.w || ny >= scene.h) return true;
        const adjacent = scene.auto[ny]![nx];
        if (id === "marshWater" || id === "marshReeds") return adjacent === "marshWater" || adjacent === "marshReeds";
        return adjacent === id;
      };
      const quarters = autotileQuarters(neighborsFrom(same));
      if (id === "sea" || id === "ocean") drawSea(out, quarters, x, y, id === "ocean");
      else if (id === "marshWater" || id === "marshReeds") drawMarshWater(out, quarters, x, y, id === "marshReeds");
      else drawAutotile(out, d.sheet, quarters, x, y, id === "forestPath" || id === "marshGrass" ? id : undefined);
    }
  // 3) 연못(3x3을 늘림), 바위산
  drawRock(out, scene); // 2-b) 높이층: 벽면·계단·테두리
  for (const s of scene.stretches) {
    const d = PALETTE[s.id];
    if (d.type !== "stretch") continue;
    for (let j = 0; j < s.h; j++)
      for (let i = 0; i < s.w; i++) {
        const ci = i === 0 ? 0 : i === s.w - 1 ? 2 : 1;
        const cj = j === 0 ? 0 : j === s.h - 1 ? 2 : 1;
        drawTile(out, d.region.sheet, d.region.col + ci, d.region.row + cj, s.x + i, s.y + j);
      }
  }
  // 4) 바닥 장식
  for (const p of scene.decals) {
    const d = PALETTE[p.id];
    if (d.type === "decal") drawTile(out, d.tile.sheet, d.tile.col, d.tile.row, p.x, p.y);
  }
  // 4-2) 턱(바닥 위에 얹는 조각, right 는 좌우 반전)
  for (const l of scene.ledges ?? []) {
    if (l.source) {
      const r = l.source.rect;
      const piece = makeImg(r.w, r.h);
      blit(piece, sheet(l.source.sheet), r.x, r.y, r.w, r.h, 0, 0);
      const tile = scaleNearest(piece, T, T);
      blit(out, tile, 0, 0, T, T, l.x * T, l.y * T);
      continue;
    }
    if (!l.flip) {
      drawTile(out, "outside", l.col, l.row, l.x, l.y);
      continue;
    }
    const src = sheet("outside");
    const tmp = makeImg(T, T);
    for (let y = 0; y < T; y++)
      for (let x = 0; x < T; x++) {
        const si = ((l.row * T + y) * src.w + l.col * T + (T - 1 - x)) * 4;
        const di = (y * T + x) * 4;
        for (let k = 0; k < 4; k++) tmp.data[di + k] = src.data[si + k]!;
      }
    blit(out, tmp, 0, 0, T, T, l.x * T, l.y * T);
  }
  // 4-3) 원작 지도 그림(bg): 칸마다 정수 2배로 그려 위 그림들을 덮는다(오브젝트는 이 위에 그린다)
  for (const b of scene.bgs ?? []) {
    const src = bgImage(b.file);
    if (b.sx + b.w * 16 > src.w + 8 || b.sy + b.h * 16 > src.h + 8) throw new Error(`bg ${b.file}: 그림(${src.w}x${src.h})보다 영역이 크다`);
    const px0 = b.x * T;
    const py0 = b.y * T;
    for (let y = 0; y < b.h * T; y++) {
      const dy = py0 + y;
      if (dy < 0 || dy >= out.h) continue;
      const sy = b.sy + (y >> 1);
      if (sy < 0 || sy >= src.h) continue;
      for (let x = 0; x < b.w * T; x++) {
        const dx = px0 + x;
        if (dx < 0 || dx >= out.w) continue;
        const sx = b.sx + (x >> 1);
        if (sx < 0 || sx >= src.w) continue;
        const si = (sy * src.w + sx) * 4;
        if (src.data[si + 3] === 0) continue;
        const di = (dy * out.w + dx) * 4;
        out.data[di] = src.data[si]!;
        out.data[di + 1] = src.data[si + 1]!;
        out.data[di + 2] = src.data[si + 2]!;
        out.data[di + 3] = 255;
      }
    }
  }
  // 5) 오브젝트: 발밑(footprint 아래쪽)이 아래일수록 나중에 그린다
  const bottom = (p: { id: keyof typeof PALETTE; y: number }) => {
    const d = PALETTE[p.id] as ObjectDef;
    return p.y + d.footprint.y + d.footprint.h;
  };
  for (const p of [...scene.objects].sort((a, b) => bottom(a) - bottom(b))) {
    drawObject(out, PALETTE[p.id] as ObjectDef, p.x, p.y);
  }
  return out;
}

/** 정수 배로 나누거나 곱해 칸 크기를 맞춘다(최근접). */
export function resizeToTile(img: Img, tilePx: number): Img {
  const f = tilePx / T;
  return scaleNearest(img, Math.round(img.w * f), Math.round(img.h * f));
}
