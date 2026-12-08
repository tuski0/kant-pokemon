// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

let saved = 100;
const invoke = vi.fn((cmd: string, args?: { percent: number }) => {
  if (cmd === "get_bubble_scale") return Promise.resolve(saved);
  if (cmd === "set_bubble_scale") {
    saved = args!.percent;
    return Promise.resolve();
  }
  return Promise.reject("other");
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));

import { useBubbleScale } from "./useBubbleScale";

afterEach(() => {
  cleanup();
  invoke.mockClear();
  saved = 100;
});
const flush = () => act(async () => {});

describe("useBubbleScale", () => {
  it("저장된 배율을 읽는다(기본 100)", async () => {
    saved = 130;
    const { result } = renderHook(useBubbleScale);
    await flush();
    expect(result.current.percent).toBe(130);
  });

  it("step 은 10% 씩 바꾸고 set_bubble_scale 로 보낸다", async () => {
    const { result } = renderHook(useBubbleScale);
    await flush();
    act(() => result.current.step(1, false));
    await flush();
    expect(invoke).toHaveBeenCalledWith("set_bubble_scale", { percent: 110 });
    act(() => result.current.step(-1, false));
    act(() => result.current.step(-1, false));
    await flush();
    expect(result.current.percent).toBe(90);
  });

  it("◀▶ 는 끝에서 멈추고, wrap 은 처음으로 돌아간다", async () => {
    saved = 150;
    const { result } = renderHook(useBubbleScale);
    await flush();
    act(() => result.current.step(1, false));
    await flush();
    expect(result.current.percent).toBe(150);
    expect(invoke).not.toHaveBeenCalledWith("set_bubble_scale", expect.anything());
    act(() => result.current.step(1, true));
    await flush();
    expect(result.current.percent).toBe(50);
  });
});
