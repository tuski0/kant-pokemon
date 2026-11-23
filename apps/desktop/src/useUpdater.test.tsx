// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

let handlers: Record<string, (v?: unknown) => unknown> = {};
let progressCb: ((e: { payload: { downloaded: number; total: number | null } }) => void) | null = null;
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn((cmd: string) => {
    const h = handlers[cmd];
    return h ? Promise.resolve().then(h) : Promise.reject("other");
  }),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn((_n: string, cb: typeof progressCb) => {
    progressCb = cb;
    return Promise.resolve(() => {});
  }),
}));

import { updateErrorText, useUpdater } from "./useUpdater";

afterEach(() => {
  cleanup();
  handlers = {};
});
const flush = () => act(async () => {});

describe("useUpdater", () => {
  it("현재 버전과 대기 줄을 보인다", async () => {
    handlers = { get_app_version: () => "0.1.0" };
    const { result } = renderHook(useUpdater);
    await flush();
    expect(result.current.note).toBe("v0.1.0");
    expect(result.current.label).toBe("업데이트 확인");
    expect(result.current.disabled).toBe(false);
  });
  it("확인은 줄을 고를 때만 한다", async () => {
    handlers = { get_app_version: () => "0.1.0", update_check: vi.fn(() => ({ currentVersion: "0.1.0", newVersion: null, notes: null })) };
    renderHook(useUpdater);
    await flush();
    expect(handlers.update_check).not.toHaveBeenCalled();
  });
  it("최신이면 안내한다", async () => {
    handlers = { get_app_version: () => "0.1.0", update_check: () => ({ currentVersion: "0.1.0", newVersion: null, notes: null }) };
    const { result } = renderHook(useUpdater);
    await flush();
    await act(async () => result.current.run());
    expect(result.current.note).toBe("최신 버전입니다");
  });
  it("새 버전이면 줄이 바뀌고, 고르면 진행률을 보이다 설치한다", async () => {
    let finish: () => void = () => {};
    handlers = {
      get_app_version: () => "0.1.0",
      update_check: () => ({ currentVersion: "0.1.0", newVersion: "0.1.1", notes: "n" }),
      update_install: () => new Promise<void>((r) => (finish = r)),
    };
    const { result } = renderHook(useUpdater);
    await flush();
    await act(async () => result.current.run());
    expect(result.current.label).toBe("업데이트 (v0.1.1)");
    await act(async () => { void result.current.run(); });
    await flush();
    expect(result.current.label).toBe("받는 중...");
    expect(result.current.disabled).toBe(true);
    await act(async () => progressCb!({ payload: { downloaded: 50, total: 200 } }));
    expect(result.current.label).toBe("받는 중 25%");
    await act(async () => finish());
    expect(result.current.label).toBe("다시 시작 중...");
  });
  it("실패하면 원인을 보인다", async () => {
    handlers = { get_app_version: () => "0.1.0", update_check: () => Promise.reject("network") };
    const { result } = renderHook(useUpdater);
    await flush();
    await act(async () => result.current.run());
    expect(result.current.note).toBe("서버에 연결하지 못했습니다");
    expect(updateErrorText("dev")).toBe("개발 중에는 업데이트할 수 없습니다");
    expect(updateErrorText("signature")).toBe("서명을 확인하지 못했습니다");
  });
});
