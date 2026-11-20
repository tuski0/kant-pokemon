// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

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

import { UpdateRow, updateErrorText } from "./UpdateRow";

afterEach(() => {
  cleanup();
  handlers = {};
});
const flush = () => act(async () => {});

describe("UpdateRow", () => {
  it("현재 버전과 대기 버튼을 보인다", async () => {
    handlers = { get_app_version: () => "0.1.0" };
    render(<UpdateRow />);
    await flush();
    expect(screen.getByText("v0.1.0")).toBeTruthy();
    expect(screen.getByRole("button").textContent).toBe("업데이트 확인");
  });
  it("확인은 버튼을 누를 때만 한다", async () => {
    handlers = { get_app_version: () => "0.1.0", update_check: vi.fn(() => ({ currentVersion: "0.1.0", newVersion: null, notes: null })) };
    render(<UpdateRow />);
    await flush();
    expect(handlers.update_check).not.toHaveBeenCalled();
  });
  it("최신이면 안내한다", async () => {
    handlers = { get_app_version: () => "0.1.0", update_check: () => ({ currentVersion: "0.1.0", newVersion: null, notes: null }) };
    render(<UpdateRow />);
    await flush();
    fireEvent.click(screen.getByRole("button"));
    await flush();
    expect(screen.getByText("최신 버전입니다")).toBeTruthy();
  });
  it("새 버전이면 버튼이 바뀌고, 누르면 진행률을 보이다 설치한다", async () => {
    let finish: () => void = () => {};
    handlers = {
      get_app_version: () => "0.1.0",
      update_check: () => ({ currentVersion: "0.1.0", newVersion: "0.1.1", notes: "n" }),
      update_install: () => new Promise<void>((r) => (finish = r)),
    };
    render(<UpdateRow />);
    await flush();
    fireEvent.click(screen.getByRole("button"));
    await flush();
    expect(screen.getByRole("button").textContent).toBe("업데이트 (v0.1.1)");
    fireEvent.click(screen.getByRole("button"));
    await flush();
    expect(screen.getByRole("button").textContent).toBe("받는 중...");
    await act(async () => progressCb!({ payload: { downloaded: 50, total: 200 } }));
    expect(screen.getByRole("button").textContent).toBe("받는 중 25%");
    await act(async () => finish());
    expect(screen.getByRole("button").textContent).toBe("다시 시작 중...");
  });
  it("실패하면 원인을 보인다", async () => {
    handlers = { get_app_version: () => "0.1.0", update_check: () => Promise.reject("network") };
    render(<UpdateRow />);
    await flush();
    fireEvent.click(screen.getByRole("button"));
    await flush();
    expect(screen.getByText("서버에 연결하지 못했습니다")).toBeTruthy();
    expect(updateErrorText("dev")).toBe("개발 중에는 업데이트할 수 없습니다");
    expect(updateErrorText("signature")).toBe("서명을 확인하지 못했습니다");
  });
});
