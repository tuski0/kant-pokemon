// @vitest-environment happy-dom
// 알프 퍼즐 방 벽 글씨 판 질문 화면: 예 → 서버에 그 퍼즐 id 로 열기 요청, 아니요·B → 요청 없이 닫기, 오류 코드는 안내 문구로.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({ calls: [] as [string, unknown][], result: null as unknown, fail: null as string | null }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args?: unknown) => {
    mocks.calls.push([cmd, args]);
    if (cmd === "alph_hidden_open") return mocks.fail ? Promise.reject(mocks.fail) : Promise.resolve(mocks.result);
    return Promise.resolve({});
  },
}));
vi.mock("./sound", () => ({ sfx: () => {}, playCry: () => {}, startBgm: () => {}, stopBgm: () => {} }));

import { AlphHiddenPlace } from "./AlphHiddenPlace";
import { UiContext, type OnboardScene } from "./ui";

const scenes: (OnboardScene | null)[] = [];
const noop = () => {};
function Provider({ children }: { children: ReactNode }) {
  const value = {
    townName: "", setTownName: noop, reward: null, setReward: noop, summary: null, setSummary: noop, summaryPage: 0, setSummaryPage: noop, worldFocus: null, setWorldFocus: noop,
    chatView: null, setChatView: noop, bagView: null, setBagView: noop, dexView: null, setDexView: noop, boxView: null, setBoxView: noop, trainer: null, setTrainer: noop,
    scene: null, setScene: (s: OnboardScene | null) => void scenes.push(s), owned: [], setOwned: noop, battle: null, setBattle: noop, place: null, setPlace: noop, interior: null, setInterior: noop,
  };
  return <UiContext.Provider value={value as never}>{children}</UiContext.Provider>;
}

beforeEach(() => {
  mocks.calls = [];
  mocks.result = null;
  mocks.fail = null;
  scenes.length = 0;
});
afterEach(() => cleanup());
const press = (code: string) => fireEvent.keyDown(window, { code });
const lastText = () => scenes.filter(Boolean).at(-1)?.text ?? "";

describe("AlphHiddenPlace", () => {
  it("투구: ESCAPE 힌트와 로프 질문이 나오고, 예(A)를 누르면 kabuto 로 열기를 요청하고 열린 대사 뒤 닫는다", async () => {
    mocks.result = { solved: ["kabuto"], opened: ["kabuto"], used: "escape-rope" };
    const onClose = vi.fn();
    render(<AlphHiddenPlace puzzle="kabuto" onClose={onClose} />, { wrapper: Provider });
    await waitFor(() => expect(lastText()).toContain("동굴탈출로프를 사용할까?"));
    expect(lastText()).toContain("ESCAPE");
    press("KeyZ"); // 기본 선택은 예
    await waitFor(() => expect(mocks.calls).toContainEqual(["alph_hidden_open", { puzzle: "kabuto" }]));
    await waitFor(() => expect(lastText()).toContain("벽이 와르르 무너지며"));
    expect(onClose).not.toHaveBeenCalled();
    scenes.filter(Boolean).at(-1)!.onAdvance?.();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("프테라: LIGHT 힌트와 플래시 질문, 플래시를 쓴 포켓몬 이름이 대사에 나온다", async () => {
    mocks.result = { solved: ["aerodactyl"], opened: ["aerodactyl"], used: "flash", byNameKo: "피카츄" };
    render(<AlphHiddenPlace puzzle="aerodactyl" onClose={noop} />, { wrapper: Provider });
    await waitFor(() => expect(lastText()).toContain("플래시를 사용할까?"));
    expect(lastText()).toContain("LIGHT");
    press("KeyZ");
    await waitFor(() => expect(mocks.calls).toContainEqual(["alph_hidden_open", { puzzle: "aerodactyl" }]));
    await waitFor(() => expect(lastText()).toContain("피카츄의 플래시"));
  });
  it("아니요(아래로 옮기고 A)나 B 는 서버 요청 없이 닫는다", async () => {
    const onClose = vi.fn();
    render(<AlphHiddenPlace puzzle="kabuto" onClose={onClose} />, { wrapper: Provider });
    await waitFor(() => expect(lastText()).toContain("사용할까?"));
    press("ArrowDown");
    press("KeyZ");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mocks.calls.some(([c]) => c === "alph_hidden_open")).toBe(false);
  });
  it("B(Esc)로도 요청 없이 닫는다", async () => {
    const onClose = vi.fn();
    render(<AlphHiddenPlace puzzle="aerodactyl" onClose={onClose} />, { wrapper: Provider });
    await waitFor(() => expect(lastText()).toContain("사용할까?"));
    press("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mocks.calls.some(([c]) => c === "alph_hidden_open")).toBe(false);
  });
  it("로프가 없으면 서버 오류 no_rope 를 안내 문구로 보여 준다", async () => {
    mocks.fail = "no_rope";
    render(<AlphHiddenPlace puzzle="kabuto" onClose={noop} />, { wrapper: Provider });
    await waitFor(() => expect(lastText()).toContain("사용할까?"));
    press("KeyZ");
    await waitFor(() => expect(lastText()).toBe("동굴탈출로프를 가지고 있지 않다."));
  });
  it("A 를 연달아 눌러도 요청은 한 번", async () => {
    mocks.result = { solved: ["kabuto"], opened: ["kabuto"], used: "escape-rope" };
    render(<AlphHiddenPlace puzzle="kabuto" onClose={noop} />, { wrapper: Provider });
    await waitFor(() => expect(lastText()).toContain("사용할까?"));
    press("KeyZ");
    press("KeyZ");
    await waitFor(() => expect(lastText()).toContain("벽이"));
    expect(mocks.calls.filter(([c]) => c === "alph_hidden_open")).toHaveLength(1);
  });
});
