// 바위깨기 바위와 줍기 아이템(고정 위치): 한 칸(24x24)짜리 그림을 코드로 그린다(타일셋에서 오리지 않는다). 바탕은 투명.
// 바위 색은 원작 HGSS 알프의 유적 그림의 작은 둥근 바위에서 읽은 갈색 4단계 + 남색 윤곽이다. walk-export 가 rock-smash.png·pickup.png 로 내보낸다.
import { makeImg, type Img } from "./rgba.js";

type Rgb = readonly [number, number, number];
const OUT: Rgb = [72, 72, 104];
const DARK: Rgb = [120, 88, 72];
const MID: Rgb = [152, 112, 88];
const BASE: Rgb = [192, 152, 120];
const LIGHT: Rgb = [224, 184, 152];
const SHADOW: readonly [number, number, number, number] = [0, 0, 0, 56];

export const ROCK_SIZE = 24;
export const PICKUP_SIZE = 24;

function painter(img: Img, S: number) {
  return (x: number, y: number, c: readonly number[]) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = (y * S + x) * 4;
    img.data[i] = c[0]!;
    img.data[i + 1] = c[1]!;
    img.data[i + 2] = c[2]!;
    img.data[i + 3] = c.length > 3 ? c[3]! : 255;
  };
}

/** 부술 수 있는 작은 바위: 둥글고 위가 밝은 갈색 덩어리에 금 두 줄. */
export function drawSmashRock(): Img {
  const S = ROCK_SIZE;
  const img = makeImg(S, S);
  const put = painter(img, S);
  for (let y = 19; y <= 23; y++) for (let x = 3; x <= 20; x++) if (((x - 11.5) / 9) ** 2 + ((y - 21) / 2.6) ** 2 <= 1) put(x, y, SHADOW);
  const cx = 11.5;
  const cy = 13.5;
  const inside = (x: number, y: number) => ((x - cx) / 9) ** 2 + ((y - cy) / 7.6) ** 2 <= 1;
  for (let y = 0; y < 22; y++)
    for (let x = 0; x < S; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) {
        put(x, y, OUT);
        continue;
      }
      const t = (x - cx) * 0.5 + (y - cy) * 0.9;
      put(x, y, t < -5.5 ? LIGHT : t < -1 ? BASE : t < 3.5 ? MID : DARK);
    }
  // 금(갈라진 무늬)
  for (const [x, y] of [[9, 9], [10, 10], [10, 11], [11, 12], [11, 13], [14, 11], [15, 12], [15, 13]] as const) put(x, y, OUT);
  // 윗면 하이라이트
  for (const [x, y] of [[7, 8], [8, 7], [9, 7]] as const) put(x, y, LIGHT);
  return img;
}

/** 괴력으로 미는 큰 바위: 바위깨기 바위보다 크고 회색이며 윗면이 밝고 아래 모서리가 어둡다(둥근 덩어리에 금 한 줄). */
export function drawBoulder(): Img {
  const S = ROCK_SIZE;
  const img = makeImg(S, S);
  const put = painter(img, S);
  const G_OUT: Rgb = [58, 62, 82];
  const G_DARK: Rgb = [104, 104, 112];
  const G_MID: Rgb = [140, 140, 146];
  const G_BASE: Rgb = [172, 172, 176];
  const G_LIGHT: Rgb = [208, 208, 210];
  for (let y = 19; y <= 23; y++) for (let x = 1; x <= 22; x++) if (((x - 11.5) / 11) ** 2 + ((y - 21) / 2.8) ** 2 <= 1) put(x, y, SHADOW);
  const cx = 11.5;
  const cy = 12.5;
  const inside = (x: number, y: number) => ((x - cx) / 11) ** 2 + ((y - cy) / 10) ** 2 <= 1;
  for (let y = 0; y < 23; y++)
    for (let x = 0; x < S; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) {
        put(x, y, G_OUT);
        continue;
      }
      const t = (x - cx) * 0.5 + (y - cy) * 0.9;
      put(x, y, t < -7 ? G_LIGHT : t < -1.5 ? G_BASE : t < 5 ? G_MID : G_DARK);
    }
  for (const [x, y] of [[8, 6], [9, 7], [9, 8], [10, 9], [11, 10], [11, 11], [15, 14], [16, 15]] as const) put(x, y, G_OUT);
  for (const [x, y] of [[6, 6], [7, 5], [8, 4], [9, 4]] as const) put(x, y, G_LIGHT);
  return img;
}

/** 줍기 아이템: 작은 몬스터볼 모양(빨강·하양, 가운데 띠). */
export function drawPickup(): Img {
  const S = PICKUP_SIZE;
  const img = makeImg(S, S);
  const put = painter(img, S);
  const RED: Rgb = [214, 48, 49];
  const RED_DARK: Rgb = [150, 26, 30];
  const WHITE: Rgb = [248, 248, 248];
  const WHITE_DARK: Rgb = [196, 200, 208];
  const BLACK: Rgb = [32, 32, 40];
  for (let y = 17; y <= 22; y++) for (let x = 5; x <= 18; x++) if (((x - 11.5) / 7.2) ** 2 + ((y - 19.5) / 2.2) ** 2 <= 1) put(x, y, SHADOW);
  const cx = 11.5;
  const cy = 13;
  const R = 6.5;
  const inside = (x: number, y: number) => ((x - cx) / R) ** 2 + ((y - cy) / R) ** 2 <= 1;
  for (let y = 5; y <= 20; y++)
    for (let x = 4; x <= 19; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      if (edge) {
        put(x, y, BLACK);
        continue;
      }
      const shade = (x - cx) * 0.5 + (y - cy) * 0.5 > 2.5;
      if (y < cy - 0.5) put(x, y, shade ? RED_DARK : RED);
      else if (y > cy + 0.5) put(x, y, shade ? WHITE_DARK : WHITE);
      else put(x, y, BLACK);
    }
  // 가운데 단추
  for (const [x, y] of [[11, 12], [12, 12], [11, 13], [12, 13], [11, 14], [12, 14]] as const) put(x, y, WHITE);
  for (const [x, y] of [[10, 12], [13, 12], [10, 13], [13, 13], [10, 14], [13, 14], [11, 11], [12, 11], [11, 15], [12, 15]] as const) put(x, y, BLACK);
  // 하이라이트
  for (const [x, y] of [[8, 8], [9, 7]] as const) put(x, y, [255, 150, 150]);
  return img;
}
