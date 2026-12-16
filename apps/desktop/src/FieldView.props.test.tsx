// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { drawBerryTrees, drawBoulder, drawCutTree, drawPickup, drawSmashRock } from "@kant/field";
import { FieldView } from "./FieldView";
import { getFieldLoc, setFieldLoc } from "./fieldLoc";
import { setFieldKeysEnabled } from "./fieldInput";

vi.mock("./hooks", () => ({ useServerUrl: () => "http://test" }));
vi.mock("./ui", () => ({ useUi: () => ({ trainer: "ethan", owned: [], setScene }) }));
vi.mock("./sound", () => ({ sfx: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

const setScene = vi.fn();
const start = { x: 7, y: 8 };
const front = { x: 7, y: 9 };
const context = {
  setTransform() {}, fillRect() {}, drawImage: vi.fn(),
  createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  putImageData: vi.fn(),
};
const frames = new Map<number, FrameRequestCallback>();
let frame = 0;
let now = 0;

function walkDown() {
  fireEvent.keyDown(window, { code: "ArrowDown" });
  act(() => {
    for (let i = 0; i < 3; i++) {
      if (i === 1) fireEvent.keyUp(window, { code: "ArrowDown" });
      const pending = [...frames.values()];
      frames.clear();
      now += 100;
      for (const cb of pending) cb(now);
    }
  });
}

function setup(field: string, saved = start) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({
    tile: 24, w: 20, h: 20, start,
    maps: [{ id: "test", section: "none", x: 0, y: 0, w: 20, h: 20 }],
    collision: Array(20).fill(".".repeat(20)), heights: Array(20).fill("0".repeat(20)),
    sprites: {}, objects: [], [field]: [{ ...front, id: "test", frame: 0 }],
  }) })));
  vi.mocked(invoke).mockImplementation(async (cmd) => {
    if (cmd === "get_last_position") return { position: saved };
    if (cmd === "field_move") return { byNameKo: "시험" };
    return null;
  });
  render(<FieldView visible fallbackLabel="준비 중" />);
}

beforeEach(() => {
  vi.clearAllMocks();
  frames.clear();
  setFieldKeysEnabled(true);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { frames.set(++frame, cb); return frame; });
  vi.stubGlobal("cancelAnimationFrame", (n: number) => frames.delete(n));
  vi.stubGlobal("Image", class {
    onload?: () => void;
    onerror?: () => void;
    set src(url: string) {
      queueMicrotask(() => /\/(rock-smash|boulder|tree-cut|berry-tree|pickup)\.png$/.test(url) ? this.onerror?.() : this.onload?.());
    }
  });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(384);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(288);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
});
afterEach(() => {
  cleanup();
  setFieldKeysEnabled(false);
  setFieldLoc(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("필드 장애물 이미지 다운로드 실패", () => {
  it.each([
    ["rocks", drawSmashRock, "rock"],
    ["boulders", drawBoulder, "strength"],
    ["trees", drawCutTree, "cut"],
    ["berries", drawBerryTrees, null],
    ["pickups", drawPickup, null],
  ] as const)("%s: 대체 그림은 내보내기와 동일하고, 걸어서는 통과할 수 없다", async (key, draw, move) => {
    setup(key);
    await waitFor(() => expect(context.drawImage.mock.calls.some(([img]) => img instanceof HTMLCanvasElement)).toBe(true));
    const pixels = draw().data;
    expect(context.putImageData.mock.calls.some(([img]) => pixels.length === img.data.length && pixels.every((v, i) => v === img.data[i]))).toBe(true);
    walkDown();
    expect(getFieldLoc()).toMatchObject(start);
    expect(invoke).not.toHaveBeenCalledWith("send_position", expect.objectContaining(front));
    if (move) {
      fireEvent.keyDown(window, { code: "KeyZ" });
      await waitFor(() => expect(setScene).toHaveBeenCalled());
      expect(invoke).toHaveBeenCalledWith("field_move", { move });
      act(() => setScene.mock.calls[0]![0].onAdvance());
      walkDown();
      expect(getFieldLoc()).toMatchObject(front);
    }
  });
  it.each(["rocks", "trees", "boulders", "berries"])("%s: 재접속 시 복원된 장애물과 겹치지 않는다", async (key) => {
    setup(key, front);
    await waitFor(() => expect(getFieldLoc()).toMatchObject({ x: 6, y: 9 }));
  });
});
