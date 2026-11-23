// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

let saved = 100;
const invoke = vi.fn((cmd: string, args?: { percent: number }) => {
  if (cmd === "get_float_scale") return Promise.resolve(saved);
  if (cmd === "set_float_scale") {
    saved = args!.percent;
    return Promise.resolve();
  }
  return Promise.reject("other");
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));

import { useFloatScale } from "./useFloatScale";

afterEach(() => {
  cleanup();
  invoke.mockClear();
  saved = 100;
});
const flush = () => act(async () => {});

describe("useFloatScale", () => {
  it("저장된 배율을 읽는다", async () => {
    saved = 75;
    const { result } = renderHook(useFloatScale);
    await flush();
    expect(result.current.percent).toBe(75);
  });

  it("고르면 set_float_scale 로 배율을 보내고, 다시 열어도 유지된다", async () => {
    const first = renderHook(useFloatScale);
    await flush();
    act(() => first.result.current.choose(125));
    await flush();
    expect(invoke).toHaveBeenCalledWith("set_float_scale", { percent: 125 });
    expect(first.result.current.percent).toBe(125);
    first.unmount();
    const second = renderHook(useFloatScale);
    await flush();
    expect(second.result.current.percent).toBe(125);
  });

  it("step: ◀▶ 는 끝에서 멈추고, wrap 은 처음으로 돌아간다", async () => {
    saved = 150;
    const { result } = renderHook(useFloatScale);
    await flush();
    act(() => result.current.step(1, false));
    await flush();
    expect(result.current.percent).toBe(150);
    expect(invoke).not.toHaveBeenCalledWith("set_float_scale", expect.anything());
    act(() => result.current.step(1, true));
    await flush();
    expect(result.current.percent).toBe(50);
    act(() => result.current.step(-1, false));
    await flush();
    expect(result.current.percent).toBe(50);
  });
});
