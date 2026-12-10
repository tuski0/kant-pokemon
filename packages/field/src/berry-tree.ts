// 열매나무 그림(24x24 칸, 코드로 그린다). 시트: 열매 종류마다 한 칸(열매가 달린 나무) + 맨 끝 한 칸(딴 뒤의 빈 나무). walk-export 가 berry-tree.png 로 내보낸다.
import { makeImg, type Img } from "./png.js";

type Rgb = readonly [number, number, number];
/** 열매 id → 열매 색. 객체 키 순서가 시트 칸 순서이고 shared BERRY_IDS 와 같아야 한다. */
export const BERRY_COLORS: Record<string, Rgb> = {
  "oran-berry": [64, 112, 232],
  "sitrus-berry": [248, 208, 48],
  "cheri-berry": [224, 48, 56],
  "pecha-berry": [248, 160, 176],
  "chesto-berry": [152, 80, 200],
};
export const BERRY_TILE = 24;
const OUT: Rgb = [32, 72, 40];
const LEAF: Rgb = [72, 160, 72];
const LEAF_LIGHT: Rgb = [112, 200, 96];
const LEAF_DARK: Rgb = [48, 112, 56];
const TRUNK: Rgb = [128, 88, 56];
const SHADOW: readonly [number, number, number, number] = [0, 0, 0, 56];
// 열매가 달리는 자리(잎 덩어리 안)
const SPOTS: readonly (readonly [number, number])[] = [[7, 9], [15, 8], [11, 12], [6, 14], [16, 14]];

function put(img: Img, ox: number, x: number, y: number, c: readonly number[]): void {
  if (x < 0 || y < 0 || x >= BERRY_TILE || y >= BERRY_TILE) return;
  const i = (y * img.w + ox + x) * 4;
  img.data[i] = c[0]!;
  img.data[i + 1] = c[1]!;
  img.data[i + 2] = c[2]!;
  img.data[i + 3] = c.length > 3 ? c[3]! : 255;
}

function drawBush(img: Img, ox: number, berry: Rgb | null): void {
  const S = BERRY_TILE;
  for (let y = 19; y <= 23; y++) for (let x = 3; x <= 20; x++) if (((x - 11.5) / 8.5) ** 2 + ((y - 21) / 2.6) ** 2 <= 1) put(img, ox, x, y, SHADOW);
  // 줄기
  for (let y = 16; y <= 21; y++) for (let x = 10; x <= 13; x++) put(img, ox, x, y, x === 10 || x === 13 ? OUT : TRUNK);
  // 잎 덩어리(둥근 덤불, 위쪽이 밝다)
  const cx = 11.5;
  const cy = 10.5;
  const inside = (x: number, y: number) => ((x - cx) / 10) ** 2 + ((y - cy) / 8.6) ** 2 <= 1;
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < S; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) {
        put(img, ox, x, y, OUT);
        continue;
      }
      const t = (x - cx) * 0.4 + (y - cy) * 0.9;
      put(img, ox, x, y, t < -4 ? LEAF_LIGHT : t < 3 ? LEAF : LEAF_DARK);
    }
  if (!berry) return;
  // 열매(2x2 알갱이 + 하이라이트 한 점)
  for (const [bx, by] of SPOTS) {
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) put(img, ox, bx + dx, by + dy, berry);
    put(img, ox, bx - 1, by, OUT);
    put(img, ox, bx + 2, by + 1, OUT);
    put(img, ox, bx, by - 1, OUT);
    put(img, ox, bx + 1, by + 2, OUT);
    put(img, ox, bx, by, [Math.min(255, berry[0] + 70), Math.min(255, berry[1] + 70), Math.min(255, berry[2] + 70)]);
  }
}

/** 시트 전체: 열매 종류 N칸 + 빈 나무 1칸(가로로). */
export function drawBerryTrees(): Img {
  const n = Object.keys(BERRY_COLORS).length;
  const img = makeImg(BERRY_TILE * (n + 1), BERRY_TILE);
  Object.values(BERRY_COLORS).forEach((c, i) => drawBush(img, i * BERRY_TILE, c));
  drawBush(img, n * BERRY_TILE, null);
  return img;
}
