// 풀베기 나무: 한 칸(24x24)짜리 작은 덤불 나무를 코드로 그린다(타일셋에서 오리지 않는다). 바탕은 투명.
// 짙은 초록 둥근 덤불 + 갈색 밑동. walk-export 가 tree-cut.png 로 내보낸다.
import { makeImg, type Img } from "./rgba.js";

const OUT: [number, number, number] = [24, 52, 28]; // 윤곽
const DARK: [number, number, number] = [40, 98, 44]; // 그늘
const MID: [number, number, number] = [62, 138, 58]; // 본색
const LIGHT: [number, number, number] = [104, 180, 84]; // 빛
const TRUNK: [number, number, number] = [120, 78, 44];
const TRUNK_DARK: [number, number, number] = [78, 48, 26];
const SHADOW: [number, number, number, number] = [0, 0, 0, 56];

export const TREE_CUT_SIZE = 24;

export function drawCutTree(): Img {
  const S = TREE_CUT_SIZE;
  const img = makeImg(S, S);
  const put = (x: number, y: number, c: readonly number[], a = 255) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = (y * S + x) * 4;
    img.data[i] = c[0]!;
    img.data[i + 1] = c[1]!;
    img.data[i + 2] = c[2]!;
    img.data[i + 3] = c.length > 3 ? c[3]! : a;
  };
  // 바닥 그림자(타원)
  for (let y = 19; y <= 23; y++) for (let x = 3; x <= 20; x++) if (((x - 11.5) / 9) ** 2 + ((y - 21) / 2.6) ** 2 <= 1) put(x, y, SHADOW);
  // 밑동
  for (let y = 16; y <= 21; y++) for (let x = 10; x <= 13; x++) put(x, y, x === 13 ? TRUNK_DARK : TRUNK);
  for (let x = 9; x <= 14; x++) put(x, 21, TRUNK_DARK);
  // 덤불: 둥근 머리(중심 (11.5, 9.5), 반지름 약 9.5 x 8.5)
  const cx = 11.5;
  const cy = 9.5;
  const inside = (x: number, y: number) => ((x - cx) / 9.6) ** 2 + ((y - cy) / 8.6) ** 2 <= 1;
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < S; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) {
        put(x, y, OUT);
        continue;
      }
      // 왼쪽 위가 밝고 오른쪽 아래가 어둡다
      const t = (x - cx) * 0.55 + (y - cy) * 0.85;
      put(x, y, t < -5 ? LIGHT : t < 3 ? MID : DARK);
    }
  // 잎 무늬(작은 짙은 점·밝은 점)
  for (const [x, y] of [[7, 8], [12, 5], [15, 11], [9, 13], [17, 7]] as const) put(x, y, DARK);
  for (const [x, y] of [[8, 5], [13, 3], [6, 10], [11, 9]] as const) put(x, y, LIGHT);
  return img;
}
