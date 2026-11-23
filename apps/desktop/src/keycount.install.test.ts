// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn(() => Promise.resolve());
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));

import { installKeyCounter } from "./keycount";

const setUa = (ua: string) => Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });

beforeEach(() => { vi.useFakeTimers(); invoke.mockClear(); });
afterEach(() => vi.useRealTimers());

describe("installKeyCounter (게임 창 안에서 누른 키도 센다)", () => {
  it("Windows 에서는 게임 창 keydown 을 세어 50ms 뒤 한 번에 넘긴다(꾹 누름 반복은 1회)", () => {
    setUa("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    installKeyCounter();
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "ArrowRight" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "ArrowRight", repeat: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "ArrowRight", repeat: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyZ" }));
    expect(invoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(50);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("count_own_keys", { n: 2 });
  });
});
