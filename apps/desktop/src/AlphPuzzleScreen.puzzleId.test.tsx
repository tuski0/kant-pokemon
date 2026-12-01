// @vitest-environment happy-dom
// 알프 퍼즐 방 화면이 퍼즐 id 를 받는다: 그 퍼즐의 포켓몬 그림을 쓰고, 그 퍼즐을 푼 기록만 보고, 풀면 그 id 로 서버에 기록한다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({ solved: [] as string[], calls: [] as [string, unknown][], images: [] as string[] }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args?: unknown) => {
    mocks.calls.push([cmd, args]);
    if (cmd === "alph_puzzles_get") return Promise.resolve({ solved: mocks.solved });
    if (cmd === "alph_puzzle_solve") return Promise.resolve({ solved: [(args as { puzzle: string }).puzzle] });
    return Promise.resolve({});
  },
}));
vi.mock("./sound", () => ({ sfx: () => {}, playCry: () => {}, startBgm: () => {}, stopBgm: () => {} }));
vi.mock("./hooks", () => ({ useServerUrl: () => "http://x" }));
// 한 조각(0번, 제자리 (1,1))만 위 테두리 (1,0) 에 두고 나머지는 제자리인 판. 집어서 한 칸 아래에 놓으면 완성.
vi.mock("./alphPuzzle", async (orig) => {
  const m = await orig<typeof import("./alphPuzzle")>();
  return {
    ...m,
    newPuzzle: () => {
      const board: (number | null)[] = Array(36).fill(null);
      for (let p = 1; p < 16; p++) {
        const h = m.homeOf(p);
        board[h.y * 6 + h.x] = p;
      }
      board[1] = 0;
      return { board, cursor: { x: 1, y: 0 }, held: null };
    },
  };
});

import { AlphPuzzlePlace } from "./AlphPuzzleScreen";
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

const OrigImage = globalThis.Image;
beforeEach(() => {
  mocks.solved = [];
  mocks.calls = [];
  mocks.images = [];
  scenes.length = 0;
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(v: string) {
      mocks.images.push(v);
      setTimeout(() => this.onerror?.(), 0); // 그림은 못 받은 것으로(돌 바탕만 그린다)
    }
  }
  globalThis.Image = FakeImage as never;
  // happy-dom 에는 2D 캔버스가 없어 아무것도 안 하는 그림판으로 대신한다
  HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: () => () => {}, set: () => true })) as never;
});
afterEach(() => {
  cleanup();
  globalThis.Image = OrigImage;
});

const press = (code: string) => fireEvent.keyDown(window, { code });

describe("AlphPuzzlePlace 퍼즐 id", () => {
  it("프테라 방: 프테라(142) 그림을 쓰고, 풀면 aerodactyl 로 기록하고 프테라 문구가 나온다", async () => {
    mocks.solved = ["kabuto"]; // 투구를 푼 것은 이 방의 푼 기록이 아니다
    render(<AlphPuzzlePlace puzzle="aerodactyl" onClose={noop} />, { wrapper: Provider });
    await waitFor(() => expect(mocks.images).toContain("http://x/sprites/142.png"));
    expect(mocks.images).not.toContain("http://x/sprites/140.png");
    press("KeyZ"); // 조각 집기
    press("ArrowDown");
    press("KeyZ"); // 제자리에 놓기 -> 완성
    await waitFor(() => expect(scenes.some((s) => s?.text.includes("프테라의 모습"))).toBe(true));
    // 장면의 "계속"(A)을 누르면 서버에 기록한다
    scenes.filter(Boolean).at(-1)!.onAdvance?.();
    await waitFor(() => expect(mocks.calls).toContainEqual(["alph_puzzle_solve", { puzzle: "aerodactyl" }]));
  });
  it("투구 방: 투구(140) 그림, 프테라를 푼 계정도 투구는 퍼즐부터 푼다", async () => {
    mocks.solved = ["aerodactyl"];
    render(<AlphPuzzlePlace puzzle="kabuto" onClose={noop} />, { wrapper: Provider });
    await waitFor(() => expect(mocks.images).toContain("http://x/sprites/140.png"));
    expect(scenes.some((s) => s?.artKey === "alph-hole")).toBe(false);
  });
  it("이미 푼 퍼즐이면 퍼즐 없이 구멍으로 내려간다", async () => {
    mocks.solved = ["aerodactyl"];
    render(<AlphPuzzlePlace puzzle="aerodactyl" onClose={noop} />, { wrapper: Provider });
    await waitFor(() => expect(scenes.some((s) => s?.artKey === "alph-hole")).toBe(true));
    expect(mocks.images).toEqual([]);
    expect(mocks.calls.some(([c]) => c === "alph_puzzle_solve")).toBe(false);
  });
});
