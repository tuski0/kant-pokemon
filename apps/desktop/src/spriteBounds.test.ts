import { describe, expect, it } from "vitest";
import { alphaBounds, fitFor, scaleFor, SPRITE_PAD } from "./spriteBounds";

/** w×h 투명 이미지에 (x0..x1, y0..y1) 칸을 불투명으로 칠한 RGBA. */
function image(w: number, h: number, x0: number, y0: number, x1: number, y1: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) d[(y * w + x) * 4 + 3] = 255;
  return d;
}

describe("alphaBounds", () => {
  it("그려진 부분의 경계 상자를 구한다(파이리 예: x 30~67, y 29~70)", () => {
    expect(alphaBounds(image(96, 96, 30, 29, 67, 70), 96, 96)).toEqual({ x: 30, y: 29, w: 38, h: 42 });
  });
  it("알파가 1 만 되어도 그려진 것으로 본다", () => {
    const d = new Uint8ClampedArray(4 * 4 * 4);
    d[(2 * 4 + 1) * 4 + 3] = 1;
    expect(alphaBounds(d, 4, 4)).toEqual({ x: 1, y: 2, w: 1, h: 1 });
  });
  it("전부 투명하면 null", () => {
    expect(alphaBounds(new Uint8ClampedArray(16 * 4), 4, 4)).toBeNull();
  });
});

describe("fitFor", () => {
  it("경계 상자를 2배 + 사방 여유로 만든다", () => {
    const f = fitFor(96, 96, { x: 30, y: 29, w: 38, h: 42 });
    expect(f.w).toBe(38 * 2 + SPRITE_PAD * 2); // 88
    expect(f.h).toBe(42 * 2 + SPRITE_PAD * 2); // 96
    // 그림 전체(192)를 놓을 위치: 그려진 부분의 왼쪽 위가 여유 칸 안쪽에 오도록
    expect(f.left).toBe(SPRITE_PAD - 60);
    expect(f.top).toBe(SPRITE_PAD - 58);
    expect(f.imgW).toBe(192);
    expect(f.originX).toBe((30 + 19) * 2);
  });
  it("경계 상자가 없으면 그림 전체(지금과 같은 크기 + 여유)", () => {
    const f = fitFor(96, 96, null);
    expect(f.w).toBe(192 + SPRITE_PAD * 2);
    expect(f.left).toBe(SPRITE_PAD);
  });
});

describe("scaleFor / HGSS 필드 그림", () => {
  it("원본 한 변에 따라 2·3·4배", () => {
    expect(scaleFor(96)).toBe(2);
    expect(scaleFor(64)).toBe(3);
    expect(scaleFor(32)).toBe(4);
  });
  it("32px 그림은 4배(128)로 그려진 부분 + 여유를 창으로 만든다", () => {
    const f = fitFor(32, 32, { x: 6, y: 4, w: 20, h: 24 });
    expect(f.w).toBe(20 * 4 + SPRITE_PAD * 2);
    expect(f.h).toBe(24 * 4 + SPRITE_PAD * 2);
    expect(f.imgW).toBe(128);
    expect(f.left).toBe(SPRITE_PAD - 6 * 4);
    expect(f.originX).toBe((6 + 10) * 4);
  });
});
