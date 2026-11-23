// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn(() => Promise.resolve());
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));

import { quitApp } from "./quitApp";

afterEach(() => invoke.mockClear());

describe("quitApp", () => {
  it("quit_app 커맨드를 부른다", () => {
    quitApp();
    expect(invoke).toHaveBeenCalledWith("quit_app");
  });
});
