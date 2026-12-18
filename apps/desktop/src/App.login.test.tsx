// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState, type ReactNode } from "react";

const invoke = vi.fn((cmd: string, _args?: unknown) => {
  if (cmd === "get_auth_state") return Promise.resolve({ status: "loggedOut" });
  if (cmd === "login") return Promise.reject("invalid_credentials");
  return Promise.reject("other");
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));

import { App } from "./App";
import { UiContext, type OnboardScene } from "./ui";
import { keyInit } from "./testKeys";

let lastScene: OnboardScene | null = null;
function Provider({ children }: { children: ReactNode }) {
  const [scene, setScene] = useState<OnboardScene | null>(null);
  lastScene = scene;
  const noop = () => {};
  return (
    <UiContext.Provider value={{ townName: "", setTownName: noop, reward: null, setReward: noop, summary: null, setSummary: noop, summaryPage: 0, setSummaryPage: noop, worldFocus: null, setWorldFocus: noop, chatView: null, setChatView: noop, bagView: null, setBagView: noop, dexView: null, setDexView: noop, boxView: null, setBoxView: noop, boxTabs: null, setBoxTabs: noop, trainer: null, setTrainer: noop, scene, setScene, owned: [], setOwned: noop, battle: null, setBattle: noop, place: null, setPlace: noop, interior: null, setInterior: noop }}>
      {children}
    </UiContext.Provider>
  );
}

afterEach(() => { cleanup(); invoke.mockClear(); lastScene = null; });
const flush = () => act(async () => { await Promise.resolve(); });
const press = (key: string, target: Element) => act(() => { fireEvent.keyDown(target, keyInit(key)); });

describe("로그인 화면(게임풍)", () => {
  it("아이디 칸에 바로 입력되고, Enter 로 비밀번호 칸을 거쳐 로그인한다", async () => {
    render(<Provider><App /></Provider>);
    await flush();
    const id = screen.getByLabelText("아이디") as HTMLInputElement;
    expect(document.activeElement).toBe(id);
    expect(lastScene?.title).toBe(true);
    expect(lastScene?.text).toContain("아이디와 비밀번호");
    fireEvent.change(id, { target: { value: "tuski0" } });
    press("Enter", id);
    const pw = screen.getByLabelText("비밀번호") as HTMLInputElement;
    expect(document.activeElement).toBe(pw);
    expect(pw.type).toBe("password");
    fireEvent.change(pw, { target: { value: "secret-pass" } });
    press("Enter", pw);
    await flush();
    expect(invoke).toHaveBeenCalledWith("login", { loginId: "tuski0", password: "secret-pass" });
    // 실패 메시지는 위 화면 대화창에 나온다
    expect(lastScene?.tone).toBe("err");
    expect(lastScene?.text).toBe("아이디 또는 비밀번호가 맞지 않습니다");
  });

  it("모드 줄에서 ◀▶ 로 가입 모드로 바꾸면 초대 코드·비밀번호 확인 칸이 생긴다", async () => {
    render(<Provider><App /></Provider>);
    await flush();
    press("ArrowUp", screen.getByLabelText("아이디")); // 모드 줄로
    press("ArrowRight", document.body);
    expect(screen.getByLabelText("초대 코드")).toBeTruthy();
    expect(screen.getByLabelText("비밀번호 확인")).toBeTruthy();
    expect(lastScene?.text).toContain("초대 코드");
  });

  it("게임 종료 줄은 quit_app 을 부른다", async () => {
    render(<Provider><App /></Provider>);
    await flush();
    fireEvent.click(screen.getByRole("menuitem", { name: "게임 종료" }));
    expect(invoke).toHaveBeenCalledWith("quit_app", undefined);
  });
});
