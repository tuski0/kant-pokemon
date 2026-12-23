// @vitest-environment happy-dom
// 레벨이 올라도 진화 장면이 저절로 뜨지 않는다(2026-12-23 사용자 결정). 진화는 파티 메뉴에서 직접 고른다.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn((cmd: string) => {
    if (cmd === "get_creatures") {
      const c = { id: "c0", speciesId: 1, nameKo: "가", level: 16, hp: 10, nature: { nameKo: "온순" }, ability: { nameKo: "특성", hidden: false } };
      return Promise.resolve({ representativeId: "c0", creatures: [c], party: ["c0"] });
    }
    if (cmd === "get_evolutions") {
      return Promise.resolve({ creatures: { c0: [{ to: 2, nameKo: "나", kind: "level", minLevel: 16, item: null, itemNameKo: null, ready: true }] } });
    }
    if (cmd === "get_moves") return Promise.resolve({ moves: [], learnable: [] });
    return new Promise(() => {}); // 나머지는 응답 없음
  }),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => new Promise(() => {})) }));
vi.mock("./sound", async (orig) => ({ ...(await orig<typeof import("./sound")>()), sfx: () => {} }));

import { useState, type ReactNode } from "react";
import { Game } from "./Game";
import { UiContext } from "./ui";
import { keyInit } from "./testKeys";

const noop = () => {};
function Provider({ children }: { children: ReactNode }) {
  const [summary, setSummary] = useState<any>(null);
  const value: any = {
    townName: "", setTownName: noop, reward: null, setReward: noop, summary, setSummary, summaryPage: 0, setSummaryPage: noop,
    worldFocus: null, setWorldFocus: noop, chatView: null, setChatView: noop, bagView: null, setBagView: noop, dexView: null, setDexView: noop,
    boxView: null, setBoxView: noop, boxTabs: null, setBoxTabs: noop, trainer: null, setTrainer: noop, scene: null, setScene: noop,
    owned: [], setOwned: noop, battle: null, setBattle: noop, place: null, setPlace: noop, interior: null, setInterior: noop,
  };
  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

const flush = () => act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
async function renderHome() {
  render(<Provider><Game loginId="t" onLogout={noop} loggingOut={false} /></Provider>);
  await flush();
}
const asksEvolution = () => (document.body.textContent ?? "").includes("진화시킬까요?");
const calls = (cmd: string) => vi.mocked(invoke).mock.calls.filter((c) => c[0] === cmd).length;

afterEach(() => { cleanup(); vi.mocked(invoke).mockClear(); });

describe("레벨업 뒤 자동 진화 없음", () => {
  it("전투에서 레벨이 올라 진화할 수 있어도 진화 장면이 뜨지 않는다", async () => {
    await renderHome();
    act(() => { window.dispatchEvent(new CustomEvent("kant:battle-levelups", { detail: ["c0"] })); });
    await flush();
    expect(asksEvolution()).toBe(false);
    expect(screen.queryByText("포켓몬")).not.toBeNull(); // 홈 그대로
  });

  it("이상한사탕으로 레벨이 오르면 기술 배우기까지만 하고 진화 장면은 뜨지 않는다", async () => {
    await renderHome();
    act(() => { window.dispatchEvent(new CustomEvent("kant:candy-level", { detail: { id: "c0", nameKo: "가", speciesId: 1, level: 16 } })); });
    await flush();
    expect(calls("get_moves")).toBeGreaterThan(0); // 기술 배우기는 그대로 돈다
    expect(asksEvolution()).toBe(false);
    expect(screen.queryByText("포켓몬")).not.toBeNull();
  });

  it("파티 메뉴의 '진화'로는 직접 진화할 수 있다", async () => {
    await renderHome();
    act(() => { fireEvent.keyDown(document.body, keyInit("1")); });
    await flush();
    act(() => { fireEvent.keyDown(document.body, keyInit("z")); });
    act(() => { fireEvent.click(screen.getByRole("menuitem", { name: "진화" })); });
    await flush();
    expect(asksEvolution()).toBe(true);
  });
});
