// 다리 위층 그림(칸 24px 두 장 가로로 이어 붙인 48x24): 왼쪽 = 가로 다리, 오른쪽 = 세로 다리.
// 널빤지는 팔레트의 bridgeBoards 타일을 그대로 쓰고, 다리 방향의 양쪽 가장자리에 난간(어두운 갈색 띠)을 덧그린다.
// walk-export 가 bridge-deck.png 로 내보내고, 앱이 가운데 칸마다 이 그림을 플레이어 위(아래층 플레이어는 이 밑)에 그린다.
import { blit, makeImg, scaleNearest, type Img } from "./png.js";
import { renderTown } from "../scripts/render.js";
import type { PaletteId } from "./palette.js";

export const BRIDGE_DECK_TILE = 24;

const RAIL: [number, number, number] = [92, 58, 30];
const RAIL_LIGHT: [number, number, number] = [150, 104, 60];
const RAIL_SHADOW = [0, 0, 0, 70] as const;

/** 32px 칸 -> 24px 칸(절반으로 줄인 뒤 1.5배, walk-export 의 to24 와 같다) */
const to24 = (img: Img): Img => {
  const half = scaleNearest(img, img.w / 2, img.h / 2);
  return scaleNearest(half, Math.round(half.w * 1.5), Math.round(half.h * 1.5));
};

function boards(id: PaletteId): Img {
  return to24(renderTown({ w: 1, h: 1, ground: [[id]], auto: [[null]], decals: [], stretches: [], objects: [] }));
}

function put(img: Img, x: number, y: number, c: readonly number[]): void {
  const i = (y * img.w + x) * 4;
  const a = c.length > 3 ? c[3]! : 255;
  if (a === 255) {
    img.data[i] = c[0]!;
    img.data[i + 1] = c[1]!;
    img.data[i + 2] = c[2]!;
    img.data[i + 3] = 255;
  } else {
    // 반투명 그림자: 아래 픽셀을 어둡게
    const k = 1 - a / 255;
    img.data[i] = Math.round(img.data[i]! * k);
    img.data[i + 1] = Math.round(img.data[i + 1]! * k);
    img.data[i + 2] = Math.round(img.data[i + 2]! * k);
  }
}

export function drawBridgeDeck(): Img {
  const S = BRIDGE_DECK_TILE;
  const out = makeImg(S * 2, S);
  blit(out, boards("bridgeBoardsH"), 0, 0, S, S, 0, 0);
  blit(out, boards("bridgeBoardsV"), 0, 0, S, S, S, 0);
  const RW = 3; // 난간 두께
  // 가로 다리(왼쪽 칸): 위·아래 가장자리
  for (let x = 0; x < S; x++) {
    for (let k = 0; k < RW; k++) {
      put(out, x, k, k === RW - 1 ? RAIL_LIGHT : RAIL);
      put(out, x, S - 1 - k, k === 0 ? RAIL_LIGHT : RAIL);
    }
    put(out, x, RW, RAIL_SHADOW);
  }
  // 세로 다리(오른쪽 칸): 왼쪽·오른쪽 가장자리
  for (let y = 0; y < S; y++) {
    for (let k = 0; k < RW; k++) {
      put(out, S + k, y, k === RW - 1 ? RAIL_LIGHT : RAIL);
      put(out, S * 2 - 1 - k, y, k === 0 ? RAIL_LIGHT : RAIL);
    }
    put(out, S + RW, y, RAIL_SHADOW);
  }
  return out;
}
