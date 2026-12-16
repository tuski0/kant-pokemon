import { describe, expect, it, vi } from "vitest";
import { beginIndoorField, indoorObjectVisible, inFieldArea } from "./indoorField";
import type { AreaMap } from "./worldAreas";

const cave: AreaMap = { id: "champion-road-3", section: "25", indoor: true, x: 225, y: 68, w: 65, h: 35 };
const route: AreaMap = { id: "route", section: "22", x: 210, y: 68, w: 15, h: 35 };
const fakeContext = () => ({ fillStyle: "", fillRect: vi.fn(), save: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn() });

describe("indoor field viewport", () => {
  it("blacks out the canvas and clips the field to the current cave floor", () => {
    const ctx = fakeContext();
    expect(beginIndoorField(ctx, [route, cave], 229, 79, 24, 5320.5, 1840, 384, 270)).toBe(cave);
    expect(ctx.fillStyle).toBe("#000");
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 384, 270);
    expect(ctx.rect).toHaveBeenCalledWith(79.5, -208, 1560, 840);
    expect(ctx.fillRect.mock.invocationCallOrder[0]!).toBeLessThan(ctx.clip.mock.invocationCallOrder[0]!);
    expect(ctx.save).toHaveBeenCalledOnce();
    expect(inFieldArea(cave, 224, 79)).toBe(false);
    expect(inFieldArea(cave, 225, 79)).toBe(true);
  });

  it("does not draw an outdoor tree canopy even if its anchor is inside the cave", () => {
    expect(indoorObjectVisible(cave, { id: "tree", x: 228, y: 101, b: 105 })).toBe(false);
    expect(indoorObjectVisible(cave, { id: "tree", x: 289, y: 74, b: 78 })).toBe(false);
    expect(indoorObjectVisible(cave, { id: "rock", x: 228, y: 99, b: 100 })).toBe(true);
  });

  it("does not clip adjacent outdoor routes or shared connector cells", () => {
    const ctx = fakeContext();
    expect(beginIndoorField(ctx, [route, cave], 224, 79, 24, 5320, 1840, 384, 270)).toBeNull();
    expect(beginIndoorField(ctx, [route, cave], 209, 79, 24, 5320, 1840, 384, 270)).toBeNull();
    expect(ctx.fillRect).not.toHaveBeenCalled();
    expect(ctx.clip).not.toHaveBeenCalled();
  });
});
