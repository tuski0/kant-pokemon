import { blit, fillRect, makeImg, scaleNearest, type Img } from "../src/png.js";

type Color = [number, number, number, number];

/** Plain cool stones for the alley, warm ashlar for the Goldenrod avenue. */
export function drawPlazaPaving(dst: Img, dx: number, dy: number, golden: boolean): void {
  const tile = stones[golden ? 1 : 0]!;
  blit(dst, tile, 0, 0, tile.w, tile.h, dx, dy);
}

const stones = [false, true].map((golden) => {
  const p = makeImg(16, 16);
  const put = (x: number, y: number, w: number, h: number, c: Color) => fillRect(p, x, y, w, h, c);
  const grout: Color = golden ? [122, 93, 68, 255] : [118, 115, 107, 255];
  const slab: Color = golden ? [175, 143, 104, 255] : [150, 148, 138, 255];
  const light: Color = golden ? [202, 168, 121, 255] : [172, 169, 155, 255];
  const fleck: Color = golden ? [165, 129, 91, 255] : [137, 134, 124, 255];
  put(0, 0, 16, 16, grout);
  for (const [x, y, w] of [[0, 1, 6], [7, 1, 9], [0, 9, 12], [13, 9, 3]] as const) {
    put(x, y, w, 7, slab);
    put(x, y, w, 1, light);
    if (w > 3) { put(x + 1, y + 3, 2, 1, fleck); put(x + w - 2, y + 5, 1, 1, fleck); }
  }
  return scaleNearest(p, 32, 32);
});

/** A sandstone arch echoing the existing Goldenrod gate, with an enamel gold crest. */
function makeArch(): Img {
  const i = makeImg(64, 32);
  const put = (x: number, y: number, w: number, h: number, c: Color) => fillRect(i, x, y, w, h, c);
  const dark: Color = [77, 54, 43, 255], shade: Color = [140, 103, 79, 255];
  const stone: Color = [187, 151, 109, 255], light: Color = [227, 199, 150, 255];
  const gold: Color = [234, 185, 85, 255], darkGold: Color = [127, 80, 45, 255];
  const cap: Color = [96, 68, 60, 255], crest: Color = [55, 77, 79, 255];
  // Two pillars with cap, masonry lines and feet.
  for (const x of [4, 50]) {
    put(x, 8, 10, 23, dark); put(x + 1, 9, 8, 19, stone);
    put(x + 1, 9, 2, 19, light); put(x + 7, 9, 2, 19, shade);
    for (const y of [16, 22, 27]) put(x + 1, y, 8, 1, shade);
    put(x - 1, 27, 12, 4, dark); put(x, 28, 10, 2, stone);
    put(x - 2, 7, 14, 5, dark); put(x - 1, 8, 12, 2, light);
  }
  // Stepped upper silhouette leaves the whole 2-tile passage visibly open below.
  put(10, 7, 44, 8, dark); put(14, 4, 36, 9, dark); put(19, 2, 26, 9, dark);
  put(11, 8, 42, 5, stone); put(15, 5, 34, 7, stone); put(20, 3, 24, 7, stone);
  put(11, 8, 5, 1, light); put(48, 8, 5, 1, light);
  put(16, 5, 5, 1, light); put(43, 5, 5, 1, light); put(20, 3, 24, 1, light);
  put(13, 13, 38, 1, shade); put(13, 15, 3, 3, shade); put(48, 15, 3, 3, shade);
  put(24, 5, 16, 8, cap); put(25, 6, 14, 6, crest);
  put(31, 4, 2, 10, darkGold); put(29, 7, 6, 4, gold); put(31, 6, 2, 6, gold);
  put(32, 7, 1, 1, light);
  return scaleNearest(i, 128, 64);
}

const arch = makeArch();
export function drawGoldenrodArch(dst: Img, dx: number, dy: number): void {
  blit(dst, arch, 0, 0, arch.w, arch.h, dx, dy);
}
