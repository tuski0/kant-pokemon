import { describe, expect, it } from "vitest";
import { buildLights } from "../src/lights.js";

describe("밤 불빛 자리", () => {
  it("집은 창문·문 불빛, 나무·소품은 없음, 가로등은 머리 쪽 한 개", () => {
    const l = buildLights([
      { id: "houseRed", x: 10, y: 20 },
      { id: "tree", x: 0, y: 0 },
      { id: "sign", x: 3, y: 3 },
      { id: "streetLamp", x: 5, y: 7 },
    ]);
    expect(l.filter((a) => a.k === "door")).toHaveLength(1);
    expect(l.filter((a) => a.k === "win").length).toBeGreaterThanOrEqual(1);
    const lamp = l.filter((a) => a.k === "lamp");
    expect(lamp).toEqual([{ x: 5.5, y: 6.1, r: 2.2, k: "lamp" }]);
    // 문 불빛은 문 칸 가운데
    const door = l.find((a) => a.k === "door")!;
    expect(door.x).toBe(10 + 1 + 0.5);
  });
  it("모르는 id 는 건너뛴다", () => {
    expect(buildLights([{ id: "없음", x: 0, y: 0 }])).toEqual([]);
  });
});
