// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const invoke = vi.fn(() => Promise.resolve());
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));

import { QuitButton } from "./QuitButton";

afterEach(() => { cleanup(); invoke.mockClear(); });

describe("QuitButton", () => {
  it("누르면 quit_app 커맨드를 부른다", () => {
    render(<QuitButton />);
    fireEvent.click(screen.getByRole("button", { name: "게임 종료" }));
    expect(invoke).toHaveBeenCalledWith("quit_app");
  });
});
