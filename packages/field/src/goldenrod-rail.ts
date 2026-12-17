import { blit, makeImg, scaleNearest, type Img } from "./png.js";
import type { BgPlaced } from "./town.js";

/** 금빛시티의 고가철도는 배경에 박힌 그림이다. 길은 지상 한 층뿐이라
 * 다리 이동 판정을 넣지 않고, 바닥 장식 → 사람 → 통과형 지붕 순으로 그린다. */
export function goldenrodRail(bg: BgPlaced, source: Img, tile: number) {
  // 16px 칸 기준 (55,19)부터 좌우 한 칸씩 여유를 둬 가장자리의 캐릭터까지 가린다.
  const x = bg.x + 55, y = bg.y + 19;
  const sx = bg.sx + 55 * 16, sy = bg.sy + 19 * 16;
  const deck = makeImg(7 * 16, 5 * 16);
  const road = makeImg(deck.w, deck.h);
  // 선로의 테두리까지 원본 y=321~386. 나머지 부분(북쪽 길과 남쪽 가로등)은 투명.
  const top = 321, bottom = 387;
  blit(deck, source, sx, top, deck.w, bottom - top, 0, top - sy);
  // 양 교각 사이(x=888~983)만 바로 남쪽의 그늘진 보도 무늬(32px 주기)로 잇는다.
  for (let row = top; row < bottom; row++) {
    const sample = bottom + ((row - bottom) % 32 + 32) % 32;
    blit(road, source, 888, sample, 96, 1, 888 - sx, row - sy);
  }
  const sprite = (id: string, img: Img) => ({ id, img: scaleNearest(img, 7 * tile, 5 * tile), ox: 0, oy: 0 });
  const base = sprite("goldenrodUnderpass", road);
  const rail = sprite("goldenrodRail", deck);
  return {
    sprites: [base, rail],
    objects: [
      { id: base.id, x, y, b: y + 5, floor: true },
      { id: rail.id, x, y, b: y + 5, passage: { x: 1, y: 0, w: 5, h: 5 } },
    ],
  };
}
