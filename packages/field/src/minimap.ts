// 타운맵용 축소 지도: 바닥 그림(칸 24px)을 칸당 PX 픽셀로 평균 내고, 막힌 칸(나무·건물·절벽)은 어둡게, 물은 파랗게 칠한다.
import { blit, makeImg, type Img } from "./png.js";

export const MINI_PX = 2;
const BLOCKED: [number, number, number] = [30, 74, 44];
const WATER: [number, number, number] = [64, 120, 208];
const TALL_GRASS: [number, number, number] = [62, 140, 70];

/** base 는 칸당 tile 픽셀인 바닥 그림, collision 은 칸 문자 행 목록. 결과는 칸당 px 픽셀. */
export function renderMiniMap(base: Img, collision: string[], tile = 24, px = MINI_PX): Img {
  const h = collision.length;
  const w = collision[0]?.length ?? 0;
  const out = makeImg(w * px, h * px);
  const sub = tile / px;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ch = collision[y]![x]!;
      for (let sy = 0; sy < px; sy++)
        for (let sx = 0; sx < px; sx++) {
          // 바닥 그림의 sub x sub 픽셀 평균
          const sum = [0, 0, 0];
          let n = 0;
          for (let yy = 0; yy < sub; yy++)
            for (let xx = 0; xx < sub; xx++) {
              const bx = x * tile + sx * sub + xx;
              const by = y * tile + sy * sub + yy;
              if (bx >= base.w || by >= base.h) continue;
              const i = (by * base.w + bx) * 4;
              sum[0]! += base.data[i]!;
              sum[1]! += base.data[i + 1]!;
              sum[2]! += base.data[i + 2]!;
              n++;
            }
          let c: [number, number, number] = n ? [sum[0]! / n, sum[1]! / n, sum[2]! / n] : [0, 0, 0];
          if (ch === "#") c = [c[0] * 0.35 + BLOCKED[0] * 0.65, c[1] * 0.35 + BLOCKED[1] * 0.65, c[2] * 0.35 + BLOCKED[2] * 0.65];
          else if (ch === "~") c = WATER;
          else if (ch === "g") c = [c[0] * 0.4 + TALL_GRASS[0] * 0.6, c[1] * 0.4 + TALL_GRASS[1] * 0.6, c[2] * 0.4 + TALL_GRASS[2] * 0.6];
          const o = ((y * px + sy) * out.w + x * px + sx) * 4;
          out.data[o] = Math.round(c[0]);
          out.data[o + 1] = Math.round(c[1]);
          out.data[o + 2] = Math.round(c[2]);
          out.data[o + 3] = 255;
        }
    }
  return out;
}

/** 지역 축소 지도 안에서 지도 하나의 자리: 월드 칸 (x,y,w,h) 의 지도가 축소 지도의 (dx,dy) 칸에 그려진다. */
export interface MiniMapPlace {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  dx: number;
  dy: number;
}

/** 지역별 축소 지도 한 장. w,h 는 칸 수, maps 는 그 안에 놓인 지도들(다른 칸은 투명), img 는 칸당 px 픽셀. */
export interface RegionMini {
  key: string;
  w: number;
  h: number;
  maps: MiniMapPlace[];
  img: Img;
}

/** 지역 지도 덩어리 사이 간격(칸) */
const PACK_GAP = 4;

type Box = { w: number; h: number };

/** 상자들을 선반(가로 줄) 방식으로 촘촘히 놓는다. 너비는 전체 면적의 정사각형보다 조금 넓게(위 화면이 가로로 넓다). 순수 함수. */
export function packBoxes(boxes: Box[]): { w: number; h: number; at: { x: number; y: number }[] } {
  if (boxes.length === 0) return { w: 0, h: 0, at: [] };
  const area = boxes.reduce((a, b) => a + (b.w + PACK_GAP) * (b.h + PACK_GAP), 0);
  const maxW = Math.max(...boxes.map((b) => b.w));
  const rowW = Math.max(maxW, Math.ceil(Math.sqrt(area * 1.35)));
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[b]!.h - boxes[a]!.h || boxes[b]!.w - boxes[a]!.w || a - b);
  const at: { x: number; y: number }[] = boxes.map(() => ({ x: 0, y: 0 }));
  let x = 0;
  let y = 0;
  let rowH = 0;
  let width = 0;
  for (const i of order) {
    const b = boxes[i]!;
    if (x > 0 && x + b.w > rowW) {
      y += rowH + PACK_GAP;
      x = 0;
      rowH = 0;
    }
    at[i] = { x, y };
    x += b.w + PACK_GAP;
    rowH = Math.max(rowH, b.h);
    width = Math.max(width, x - PACK_GAP);
  }
  return { w: width, h: y + rowH, at };
}

type WorldMapRect = { id: string; region: string; x: number; y: number; w: number; h: number };
const touches = (a: WorldMapRect, b: WorldMapRect): boolean => !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);

/**
 * 월드 전체 축소 지도(world-mini)를 지도의 `region:` 값으로 나눠 지역마다 한 장을 만든다.
 * 월드에서 서로 맞닿은(끊김 없이 이어진) 지도는 덩어리째 위치 관계를 그대로 두고, 덩어리들을 촘촘히 다시 배치해 빈 공간을 줄인다
 * (월드 배치는 지역끼리 섞이고 워프로만 이어진 덩어리가 멀리 놓여 그대로 자르면 거의 빈 그림이 된다). 순수 함수.
 */
export function splitRegionMinis(mini: Img, maps: WorldMapRect[], px = MINI_PX): RegionMini[] {
  const keys = [...new Set(maps.map((m) => m.region))].sort();
  return keys.map((key) => {
    const mine = maps.filter((m) => m.region === key).sort((a, b) => a.id.localeCompare(b.id));
    // 맞닿은 지도끼리 한 덩어리
    const parent = mine.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
    for (let i = 0; i < mine.length; i++) for (let k = i + 1; k < mine.length; k++) if (touches(mine[i]!, mine[k]!)) parent[find(i)] = find(k);
    const groups = new Map<number, WorldMapRect[]>();
    mine.forEach((m, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), m]));
    const clusters = [...groups.values()].map((g) => {
      const x0 = Math.min(...g.map((m) => m.x));
      const y0 = Math.min(...g.map((m) => m.y));
      return { g, x0, y0, w: Math.max(...g.map((m) => m.x + m.w)) - x0, h: Math.max(...g.map((m) => m.y + m.h)) - y0 };
    });
    const packed = packBoxes(clusters);
    const img = makeImg(packed.w * px, packed.h * px);
    const placed: MiniMapPlace[] = [];
    clusters.forEach((c, ci) => {
      const o = packed.at[ci]!;
      for (const m of c.g) {
        const dx = o.x + m.x - c.x0;
        const dy = o.y + m.y - c.y0;
        blit(img, mini, m.x * px, m.y * px, m.w * px, m.h * px, dx * px, dy * px);
        placed.push({ id: m.id, x: m.x, y: m.y, w: m.w, h: m.h, dx, dy });
      }
    });
    return { key, w: packed.w, h: packed.h, maps: placed, img };
  });
}
