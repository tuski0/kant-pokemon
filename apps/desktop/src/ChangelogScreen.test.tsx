// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn((cmd: string) => (cmd === "get_app_version" ? Promise.resolve("1.12.4") : Promise.reject("other"))),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));

import { ChangelogScreen, SCROLL_STEP, scrollTarget, versionLabel } from "./ChangelogScreen";
import { SettingsScreen } from "./SettingsScreen";
import { CHANGELOG } from "./changelog";
import { setControls } from "./keymap";
import { keyInit } from "./testKeys";

afterEach(() => { cleanup(); setControls("arrows"); });
const press = (key: string) => act(() => { fireEvent.keyDown(document.body, keyInit(key)); });
const flush = () => act(async () => {});

describe("scrollTarget", () => {
  it("한 단계씩 움직이고 0 ~ 끝 사이로 묶는다", () => {
    expect(scrollTarget(0, 1, 500)).toBe(SCROLL_STEP);
    expect(scrollTarget(SCROLL_STEP, -1, 500)).toBe(0);
    expect(scrollTarget(0, -1, 500)).toBe(0);
    expect(scrollTarget(490, 1, 500)).toBe(500);
    expect(scrollTarget(0, 1, 0)).toBe(0);
  });
  it("versionLabel", () => {
    expect(versionLabel("0.9.0")).toBe("v0.9.0");
    expect(versionLabel("v0.9.0")).toBe("v0.9.0");
  });
});

describe("ChangelogScreen", () => {
  it("버전별 내역을 최신순으로 보이고 지금 버전을 표시한다", async () => {
    render(<ChangelogScreen onBack={() => {}} />);
    await flush();
    const heads = Array.from(document.querySelectorAll(".cl-ver h3")).map((h) => h.textContent ?? "");
    expect(heads.length).toBe(CHANGELOG.length);
    expect(heads[0]).toContain(versionLabel(CHANGELOG[0]!.version));
    expect(heads[heads.length - 1]).toContain("v0.1.0");
    expect(document.querySelector(".cl-now")?.textContent).toContain("v1.12.4");
    expect(document.querySelector(".cl-ver.cur h3")?.textContent).toContain("v1.12.4");
    expect(screen.getByText(/친구의 상자를 대신 열어/)).toBeTruthy();
  });

  it("x·Esc·Backspace·머리줄 클릭으로 돌아가고 Enter 는 가로채지 않는다", async () => {
    const onBack = vi.fn();
    render(<ChangelogScreen onBack={onBack} />);
    await flush();
    press("x");
    press("Escape");
    press("Backspace");
    expect(onBack).toHaveBeenCalledTimes(3);
    const enter = new KeyboardEvent("keydown", { ...keyInit("Enter"), cancelable: true });
    act(() => { window.dispatchEvent(enter); });
    expect(enter.defaultPrevented).toBe(false);
    expect(onBack).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByText("x 돌아가기"));
    expect(onBack).toHaveBeenCalledTimes(4);
  });

  it("위·아래 키로 목록을 스크롤한다", async () => {
    render(<ChangelogScreen onBack={() => {}} />);
    await flush();
    const list = document.querySelector<HTMLElement>(".cl-list")!;
    Object.defineProperty(list, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(list, "clientHeight", { configurable: true, value: 200 });
    press("ArrowDown");
    expect(list.scrollTop).toBe(SCROLL_STEP);
    press("ArrowDown");
    expect(list.scrollTop).toBe(SCROLL_STEP * 2);
    press("ArrowUp");
    expect(list.scrollTop).toBe(SCROLL_STEP);
  });

  it("WASD 방식에서는 W·S 로 스크롤하고 /(B)로 돌아간다", async () => {
    setControls("wasd");
    const onBack = vi.fn();
    render(<ChangelogScreen onBack={onBack} />);
    await flush();
    const list = document.querySelector<HTMLElement>(".cl-list")!;
    Object.defineProperty(list, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(list, "clientHeight", { configurable: true, value: 200 });
    press("s");
    expect(list.scrollTop).toBe(SCROLL_STEP);
    press("/");
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe("설정 → 업데이트 내역", () => {
  const input = { count: 10, serverBalance: 5, pending: 5, inFlight: 0, listening: true, lastStatus: "동기화됨" };
  it("줄을 고르면 내역 화면이 열리고 B 로 설정으로 돌아온다(설정 자체는 닫히지 않는다)", async () => {
    const onBack = vi.fn();
    render(<SettingsScreen conn={{ state: "connected", secondsLeft: null }} input={input} loginId="t" onLogout={() => {}} loggingOut={false} onBack={onBack} />);
    fireEvent.click(screen.getByRole("menuitem", { name: /업데이트 내역/ }));
    await flush();
    expect(screen.getByLabelText("버전별 업데이트 내역")).toBeTruthy();
    press("x");
    expect(onBack).not.toHaveBeenCalled();
    expect(screen.getByRole("menuitem", { name: /업데이트 내역/ })).toBeTruthy();
    expect(document.querySelector(".gw-row.on")?.textContent).toContain("업데이트 내역");
  });
});

describe("changelog.ts ↔ docs/changelog.md", () => {
  it("앱 안의 데이터가 문서와 같은 내용이다", () => {
    const md = readFileSync(resolve(process.cwd(), "../../docs/changelog.md"), "utf8");
    const parsed: { version: string; date: string; items: string[] }[] = [];
    for (const line of md.split("\n")) {
      const h = /^## v(\d+\.\d+\.\d+) \((\d{4}-\d{2}-\d{2})\)\s*$/.exec(line);
      if (h) { parsed.push({ version: h[1]!, date: h[2]!, items: [] }); continue; }
      const b = /^- (.+)$/.exec(line);
      if (b && parsed.length) parsed[parsed.length - 1]!.items.push(b[1]!);
    }
    expect(CHANGELOG).toEqual(parsed);
  });

  it("앱 버전(tauri.conf.json)을 올리면 내역 맨 위에도 그 버전이 있어야 한다", () => {
    const conf = JSON.parse(readFileSync(resolve(process.cwd(), "src-tauri/tauri.conf.json"), "utf8")) as { version: string };
    expect(CHANGELOG[0]!.version).toBe(conf.version);
  });
});
