import { describe, expect, it } from "vitest";
import { makeImg } from "../src/png.js";
import { renderMiniMap } from "../src/minimap.js";

describe("renderMiniMap", () => {
  it("칸당 px 픽셀이고 물·막힌 칸은 색이 다르다", () => {
    const base = makeImg(24 * 3, 24);
    base.data.fill(200); // 밝은 회색
    const img = renderMiniMap(base, [".#~"], 24, 2);
    expect([img.w, img.h]).toEqual([6, 2]);
    const px = (x: number) => [...img.data.slice(x * 4, x * 4 + 3)];
    expect(px(0)).toEqual([200, 200, 200]);
    expect(px(2)).not.toEqual(px(0));
    expect(px(4)).toEqual([64, 120, 208]);
    expect(img.data[3]).toBe(255);
  });
});
