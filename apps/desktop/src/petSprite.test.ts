import { describe, expect, it } from "vitest";
import { BW_SCALE, dualLayout, petSpriteUrls } from "./petSprite";
import { SPRITE_PAD } from "./spriteBounds";

const still = { natW: 96, natH: 96, box: { x: 30, y: 29, w: 38, h: 42 } };

describe("dualLayout", () => {
  it("창은 정지·움직이는 그림 중 큰 쪽이 들어가는 크기", () => {
    const l = dualLayout(still, { w: 50, h: 46 });
    expect(l.w).toBe(50 * BW_SCALE + SPRITE_PAD * 2);
    expect(l.h).toBe(46 * BW_SCALE + SPRITE_PAD * 2);
  });
  it("두 그림의 바닥선과 가운데가 같다", () => {
    const l = dualLayout(still, { w: 50, h: 46 });
    const floor = l.h - SPRITE_PAD;
    // 정지 그림: 그려진 부분의 바닥 = top + (y+h)*k
    expect(l.still.top + (still.box.y + still.box.h) * BW_SCALE).toBe(floor);
    expect(l.moving!.top + l.moving!.height).toBe(floor);
    const stillMid = l.still.left + (still.box.x + still.box.w / 2) * BW_SCALE;
    const movingMid = l.moving!.left + l.moving!.width / 2;
    expect(stillMid).toBe(l.w / 2);
    expect(movingMid).toBe(l.w / 2);
  });
  it("움직이는 그림이 없으면 정지 그림 크기만으로 잡는다", () => {
    const l = dualLayout(still, null);
    expect(l.moving).toBeNull();
    expect(l.w).toBe(38 * BW_SCALE + SPRITE_PAD * 2);
    expect(l.still.width).toBe(192);
  });
});

describe("petSpriteUrls", () => {
  it("기본은 /sprites, 이로치면 /sprites/shiny 아래 정지·움직이는 그림", () => {
    expect(petSpriteUrls("http://s", 25)).toEqual({ still: "http://s/sprites/25.png", moving: "http://s/sprites/animated/25.gif" });
    expect(petSpriteUrls("http://s", 25, null, false).still).toBe("http://s/sprites/25.png");
    expect(petSpriteUrls("http://s", 25, undefined, true)).toEqual({ still: "http://s/sprites/shiny/25.png", moving: "http://s/sprites/shiny/animated/25.gif" });
  });
  it("안농 글자 모양과 이로치를 함께 쓴다", () => {
    expect(petSpriteUrls("http://s", 201, "k", true).still).toBe("http://s/sprites/shiny/201-k.png");
    expect(petSpriteUrls("http://s", 201, "k").moving).toBe("http://s/sprites/animated/201-k.gif");
  });
});
