import { describe, expect, it } from "vitest";
import { interiorCamera } from "./interiorCamera";

describe("interiorCamera", () => {
  const T = 24;
  it("큰 방은 주인공을 가운데에 두고 따라간다", () => {
    const c = interiorCamera(6, 11, T, 240, 240, 12, 22);
    expect(c).toEqual({ x: (6 + 0.5) * T - 120, y: (11 + 0.5) * T - 120 });
  });
  it("방 끝에서는 멈춘다", () => {
    expect(interiorCamera(6, 0, T, 240, 240, 12, 22).y).toBe(0);
    expect(interiorCamera(6, 21, T, 240, 240, 12, 22).y).toBe(22 * T - 240);
  });
  it("작은 방은 가운데 정렬한다", () => {
    const c = interiorCamera(3, 2, T, 480, 480, 8, 6);
    expect(c).toEqual({ x: (8 * T - 480) / 2, y: (6 * T - 480) / 2 });
  });
});
