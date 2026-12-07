// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const invoke = vi.fn(() => Promise.resolve());
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));

import { ErrorBoundary } from "./ErrorBoundary";

function Boom(): never {
  throw new Error("그림 없음");
}

afterEach(() => {
  cleanup();
  invoke.mockClear();
  vi.restoreAllMocks();
});

describe("ErrorBoundary", () => {
  it("오류가 없으면 자식을 그대로 그린다", () => {
    render(<ErrorBoundary><div>게임 화면</div></ErrorBoundary>);
    expect(screen.getByText("게임 화면")).toBeTruthy();
  });

  it("자식이 오류를 내면 안내와 오류 한 줄, 게임 종료 버튼을 보인다", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Error: 그림 없음")).toBeTruthy();
    fireEvent.click(screen.getByText("게임 종료"));
    expect(invoke).toHaveBeenCalledWith("quit_app");
  });
});
