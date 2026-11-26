import { describe, expect, it } from "vitest";
import { makeImg } from "../src/png.js";
import { packBoxes, renderMiniMap, splitRegionMinis } from "../src/minimap.js";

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

describe("packBoxes", () => {
  it("겹치지 않게 놓고 빈 상자 목록은 0", () => {
    expect(packBoxes([])).toEqual({ w: 0, h: 0, at: [] });
    const boxes = [{ w: 100, h: 160 }, { w: 80, h: 190 }, { w: 22, h: 15 }, { w: 56, h: 30 }, { w: 56, h: 44 }];
    const r = packBoxes(boxes);
    boxes.forEach((a, i) => {
      const p = r.at[i]!;
      expect(p.x + a.w).toBeLessThanOrEqual(r.w);
      expect(p.y + a.h).toBeLessThanOrEqual(r.h);
      boxes.forEach((b, k) => {
        if (k <= i) return;
        const q = r.at[k]!;
        const apart = p.x + a.w <= q.x || q.x + b.w <= p.x || p.y + a.h <= q.y || q.y + b.h <= p.y;
        expect(apart).toBe(true);
      });
    });
    // 한 줄로 늘어놓은 것(세로 190)보다 훨씬 낮고, 가장 긴 상자보다 넓은 줄은 만들지 않는다
    expect(r.h).toBeLessThan(190 + 120);
  });
});

describe("splitRegionMinis", () => {
  it("맞닿은 지도는 덩어리로 위치 관계를 지키고, 떨어진 덩어리는 다시 촘촘히 놓는다. 다른 지역 칸은 투명", () => {
    // 월드 40x6 칸(칸당 2px). a: 맞닿은 (0,0)4x3 + (4,0)4x3, 멀리 (30,3)4x3. b: (10,0)4x3
    const world = makeImg(80, 12);
    world.data.fill(255);
    const maps = [
      { id: "a1", region: "a", x: 0, y: 0, w: 4, h: 3 },
      { id: "a2", region: "a", x: 4, y: 0, w: 4, h: 3 },
      { id: "a3", region: "a", x: 30, y: 3, w: 4, h: 3 },
      { id: "b1", region: "b", x: 10, y: 0, w: 4, h: 3 },
    ];
    const out = splitRegionMinis(world, maps);
    expect(out.map((r) => r.key)).toEqual(["a", "b"]);
    const a = out[0]!;
    const at = (id: string) => a.maps.find((m) => m.id === id)!;
    // 맞닿은 a1·a2 는 서로의 상대 위치(오른쪽 옆)가 그대로다
    expect(at("a2").dx - at("a1").dx).toBe(4);
    expect(at("a2").dy).toBe(at("a1").dy);
    // 멀리 있던 a3 은 가까이 붙었다(월드에서는 x 가 30 이었다)
    expect(Math.abs(at("a3").dx - at("a1").dx) + Math.abs(at("a3").dy - at("a1").dy)).toBeLessThan(30);
    expect([a.img.w, a.img.h]).toEqual([a.w * 2, a.h * 2]);
    const alpha = (x: number, y: number) => a.img.data[(y * a.img.w + x) * 4 + 3];
    expect(alpha(at("a1").dx * 2, at("a1").dy * 2)).toBe(255);
    expect(alpha(at("a3").dx * 2 + 7, at("a3").dy * 2 + 5)).toBe(255);
    const b = out[1]!;
    expect([b.w, b.h]).toEqual([4, 3]);
    expect(b.maps).toEqual([{ id: "b1", x: 10, y: 0, w: 4, h: 3, dx: 0, dy: 0 }]);
  });
});
