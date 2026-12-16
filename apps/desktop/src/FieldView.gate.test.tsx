// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";

vi.mock("./hooks", () => ({ useServerUrl: () => "http://test" }));
vi.mock("./ui", () => ({ useUi: () => ({ trainer: "ethan", owned: [] }) }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve()) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));
import { FieldView } from "./FieldView";

let startY = 8;
let indoor = false;
const calls: { src: string; alpha: number }[] = [];
const context = {
  globalAlpha: 1,
  imageSmoothingEnabled: false,
  fillStyle: "",
  setTransform: vi.fn(),
  fillRect: vi.fn(),
  save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(),
  drawImage(image: { src: string }) { calls.push({ src: image.src, alpha: this.globalAlpha }); },
};

class TestImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private value = "";
  set src(value: string) { this.value = value; queueMicrotask(() => this.onload?.()); }
  get src() { return this.value; }
}

beforeEach(() => {
  calls.length = 0;
  indoor = false;
  context.globalAlpha = 1;
  vi.stubGlobal("Image", TestImage);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({
    tile: 24, w: 20, h: 20, start: { x: 7, y: startY },
    maps: [{ id: "cave", section: "24", x: 5, y: 5, w: 12, h: 12, indoor }],
    collision: Array(20).fill(".".repeat(20)), heights: Array(20).fill("0".repeat(20)),
    sprites: { routeGate: { ax: 0, ay: 0, w: 168, h: 192, ox: 0, oy: 0 } },
    objects: [{ id: "routeGate", x: 4, y: 4, b: 12, passage: { x: 3, y: 0, w: 1, h: 8 } }],
  }) })));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(384);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(288);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("FieldView 게이트 렌더링", () => {
  it.each([[8, 0.35], [12, 1]])("플레이어가 y=%i에 있을 때 건물 불투명도는 %s", async (y, alpha) => {
    startY = y;
    render(<FieldView visible fallbackLabel="불러오는 중" />);
    await waitFor(() => expect(calls.some((c) => c.src.endsWith("world-objects.png"))).toBe(true));
    expect(calls.find((c) => c.src.endsWith("world-objects.png"))?.alpha).toBe(alpha);
    expect(context.globalAlpha).toBe(1);
  });
  it("동굴 칸에서만 검은 배경 위에 지도 영역을 잘라 그린다", async () => {
    indoor = true;
    startY = 8;
    render(<FieldView visible fallbackLabel="불러오는 중" />);
    await waitFor(() => expect(context.clip).toHaveBeenCalled());
    expect(context.rect).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), 288, 288);
    expect(context.restore).toHaveBeenCalled();
  });
});
