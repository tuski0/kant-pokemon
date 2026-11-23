// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const invoke = vi.fn((..._a: unknown[]): Promise<unknown> => Promise.resolve({}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

import { UpdateBottom, UpdateTop } from "./UpdateOverlay";
import { CHECK_EVERY_MS, FIRST_CHECK_MS, checkForUpdate, getUpdateNotice, resetUpdateNotice, startUpdateChecks } from "./updateNotice";
import { setControls } from "./keymap";

const key = (code: string) => fireEvent.keyDown(window, { code });
const flush = () => act(async () => {});
const mount = (blocked = false) => render(<><UpdateTop blocked={blocked} /><UpdateBottom blocked={blocked} /></>);
const newVersion = (v: string | null) =>
  invoke.mockImplementation((cmd) => Promise.resolve(cmd === "update_check" ? { currentVersion: "0.5.0", newVersion: v, notes: null } : {}));

beforeEach(() => {
  setControls("arrows");
  newVersion("0.6.0");
});
afterEach(() => {
  cleanup();
  act(() => resetUpdateNotice());
  invoke.mockReset();
  vi.useRealTimers();
});

describe("새 버전 알림", () => {
  it("켜고 잠시 뒤 확인하고, 그 뒤 30분마다 다시 묻는다", async () => {
    vi.useFakeTimers();
    newVersion(null);
    const stop = startUpdateChecks();
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_MS - 1);
    expect(invoke).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(invoke).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS);
    expect(invoke).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("새 버전이 있으면 묻는 창이 뜨고, A 로 지금 업데이트를 고르면 설치한다", async () => {
    const { container } = mount();
    await act(() => checkForUpdate());
    expect(container.textContent).toContain("새 버전(v0.6.0)이 나왔습니다");
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["지금 업데이트", "나중에"]);
    key("KeyZ");
    await flush();
    expect(invoke).toHaveBeenCalledWith("update_install");
  });

  it("최신이거나 확인에 실패하면 아무것도 띄우지 않는다", async () => {
    const { container } = mount();
    newVersion(null);
    await act(() => checkForUpdate());
    invoke.mockImplementation(() => Promise.reject("dev"));
    await act(() => checkForUpdate());
    expect(getUpdateNotice().kind).toBe("none");
    expect(container.textContent).toBe("");
  });

  it("나중에(B)를 고른 버전은 다시 묻지 않지만, 더 새 버전은 묻는다", async () => {
    mount();
    await act(() => checkForUpdate());
    key("KeyX");
    expect(getUpdateNotice().kind).toBe("none");
    await act(() => checkForUpdate());
    expect(getUpdateNotice().kind).toBe("none");
    newVersion("0.6.1");
    await act(() => checkForUpdate());
    expect(getUpdateNotice()).toEqual({ kind: "ask", version: "0.6.1" });
  });

  it("전투·대전·교환 중에는 창을 숨기고 키도 가로채지 않는다", async () => {
    const { container } = mount(true);
    await act(() => checkForUpdate());
    expect(container.textContent).toBe("");
    key("KeyZ");
    await flush();
    expect(invoke).not.toHaveBeenCalledWith("update_install");
    expect(getUpdateNotice().kind).toBe("ask"); // 끝나면 보인다
  });

  it("설치에 실패하면 안내를 띄우고 A 로 닫는다", async () => {
    const { container } = mount();
    await act(() => checkForUpdate());
    invoke.mockImplementation(() => Promise.reject("network"));
    key("KeyZ");
    await flush();
    expect(container.textContent).toContain("서버에 연결하지 못했습니다");
    key("KeyZ");
    expect(getUpdateNotice().kind).toBe("none");
  });
});
