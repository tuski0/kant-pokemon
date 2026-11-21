// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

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

import { FloatScaleRow } from "./FloatScaleRow";

afterEach(() => {
  cleanup();
  invoke.mockClear();
  saved = 100;
});
const flush = () => act(async () => {});

describe("FloatScaleRow", () => {
  it("다섯 단계를 보이고 저장된 값을 선택 상태로 둔다", async () => {
    saved = 75;
    render(<FloatScaleRow />);
    await flush();
    for (const p of [50, 75, 100, 125, 150]) expect(screen.getByRole("button", { name: `${p}%` })).toBeTruthy();
    expect(screen.getByRole("button", { name: "75%" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "100%" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("고르면 set_float_scale 로 배율을 보내고, 다시 열어도 유지된다", async () => {
    const first = render(<FloatScaleRow />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "125%" }));
    await flush();
    expect(invoke).toHaveBeenCalledWith("set_float_scale", { percent: 125 });
    expect(screen.getByRole("button", { name: "125%" }).getAttribute("aria-pressed")).toBe("true");
    first.unmount();
    render(<FloatScaleRow />);
    await flush();
    expect(screen.getByRole("button", { name: "125%" }).getAttribute("aria-pressed")).toBe("true");
  });
});
