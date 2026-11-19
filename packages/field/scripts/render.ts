// 샘플 마을을 PNG로 그리는 Node 도구(타일 32px 원본 크기로 그린 뒤 줄여 저장).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeImg, readPng, blit, scaleNearest, type Img } from "../src/png.js";
import { PALETTE, SHEETS, type ObjectDef, type SheetId } from "../src/palette.js";
import { autotileQuarters, neighborsFrom, quarterCell } from "../src/autotile.js";
import type { TownScene } from "../src/town.js";

const T = 32;
const ASSET_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../data/assets/tiles");
const cache = new Map<SheetId, Img>();
function sheet(id: SheetId): Img {
  let s = cache.get(id);
  if (!s) cache.set(id, (s = readPng(join(ASSET_ROOT, SHEETS[id]))));
  return s;
}

function drawTile(dst: Img, sheetId: SheetId, col: number, row: number, cx: number, cy: number): void {
  blit(dst, sheet(sheetId), col * T, row * T, T, T, cx * T, cy * T);
}

function drawAutotile(dst: Img, sheetId: SheetId, q: number[], cx: number, cy: number): void {
  const src = sheet(sheetId);
  q.forEach((n, i) => {
    const { col, row } = quarterCell(n);
    blit(dst, src, col * 16, row * 16, 16, 16, cx * T + (i % 2) * 16, cy * T + Math.floor(i / 2) * 16);
  });
}

function drawObject(dst: Img, d: ObjectDef, rx: number, ry: number): void {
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
      const g = PALETTE[scene.ground[y]![x]!];
      if (g.type === "ground") drawTile(out, g.tile.sheet, g.tile.col, g.tile.row, x, y);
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
        return scene.auto[ny]![nx] === id;
      };
      drawAutotile(out, d.sheet, autotileQuarters(neighborsFrom(same)), x, y);
    }
  // 3) 연못(3x3을 늘림)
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
