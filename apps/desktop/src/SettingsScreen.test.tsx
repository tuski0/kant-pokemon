// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.reject("other")) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));

import { SettingsScreen } from "./SettingsScreen";
import { getControls, setControls } from "./keymap";
import { keyInit } from "./testKeys";

afterEach(() => { cleanup(); setControls("arrows"); });
const press = (key: string) => act(() => { fireEvent.keyDown(document.body, keyInit(key)); });
const input = { count: 10, serverBalance: 5, pending: 5, inFlight: 0, listening: true, lastStatus: "동기화됨" };

describe("SettingsScreen", () => {
  it("▲▼ 로 줄을 고르고 ◀▶ 로 조작 방식을 바꾼다", () => {
    render(<SettingsScreen conn={{ state: "connected", secondsLeft: null }} input={input} loginId="t" onLogout={() => {}} loggingOut={false} onBack={() => {}} />);
    press("ArrowDown");
    press("ArrowDown"); // 조작 방식 줄
    expect(document.querySelector(".gw-row.on")?.textContent).toContain("조작 방식");
    press("ArrowRight");
    expect(getControls()).toBe("wasd");
  });

  it("z 로 로그아웃 줄을 실행하고, x·머리줄 클릭으로 돌아간다", () => {
    const onLogout = vi.fn();
    const onBack = vi.fn();
    render(<SettingsScreen conn={null} input={null} loginId="tuski0" onLogout={onLogout} loggingOut={false} onBack={onBack} />);
    fireEvent.click(screen.getByRole("menuitem", { name: /로그아웃/ }));
    expect(onLogout).toHaveBeenCalledTimes(1);
    press("x");
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("x 돌아가기"));
    expect(onBack).toHaveBeenCalledTimes(2);
  });
});
