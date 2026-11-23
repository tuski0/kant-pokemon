import { describe, expect, it } from "vitest";
import { makeImg } from "../src/png.js";
import { SURF_MOUNT_DY, withSurfMount } from "../src/surf-sheet.js";

const fill = (img: ReturnType<typeof makeImg>, x: number, y: number, rgba: [number, number, number, number]) => {
  const i = (y * img.w + x) * 4;
  img.data.set(rgba, i);
};
const px = (img: ReturnType<typeof makeImg>, x: number, y: number) => [...img.data.slice((y * img.w + x) * 4, (y * img.w + x) * 4 + 4)];

describe("파도타기 시트 합성", () => {
  it("칸마다 탈것을 아래로 내려 깔고 주인공을 위에 얹는다", () => {
    const rider = makeImg(16, 16); // 칸 4px
    const mount = makeImg(16, 16);
    fill(mount, 1, 0, [0, 0, 255, 255]); // 탈것의 칸 (0,0) 맨 윗줄
    fill(rider, 1, 0, [255, 0, 0, 255]); // 주인공도 같은 자리
    const out = withSurfMount(rider, mount);
    expect(out.w).toBe(16);
    // 주인공이 위, 탈것은 DY 만큼 아래로 내려가 있다(칸 4px 이라 아래로 밀면 일부 잘림)
    expect(px(out, 1, 0)).toEqual([255, 0, 0, 255]);
    expect(SURF_MOUNT_DY).toBeGreaterThan(0);
  });
  it("탈것이 칸 밖(아래 칸)으로 번지지 않는다", () => {
    const rider = makeImg(256, 256);
    const mount = makeImg(256, 256);
    for (let y = 0; y < 64; y++) fill(mount, 10, y, [0, 0, 255, 255]); // 칸 (0,0) 세로 줄 전체
    const out = withSurfMount(rider, mount);
    expect(px(out, 10, SURF_MOUNT_DY)).toEqual([0, 0, 255, 255]);
    expect(px(out, 10, SURF_MOUNT_DY - 1)).toEqual([0, 0, 0, 0]);
    expect(px(out, 10, 63)).toEqual([0, 0, 255, 255]);
    expect(px(out, 10, 64)).toEqual([0, 0, 0, 0]); // 다음 칸 첫 줄에는 탈것이 없다
  });
});
