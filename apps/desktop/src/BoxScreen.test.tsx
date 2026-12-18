// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { keyInit } from "./testKeys";
import { UiContext, type BoxTabsView, type UiState } from "./ui";
import type { CreaturesState } from "./hooks";

const mk = (id: string, speciesId: number, nameKo: string) => ({ id, speciesId, nameKo, level: 5, types: [], nature: { id: 1, nameKo: "x" }, ability: { id: 1, nameKo: "y", hidden: false } });
const A = mk("a", 1, "이상해씨");
const B = mk("b", 4, "파이리");
const C = mk("c", 7, "꼬부기");
const P = mk("p", 25, "피카츄");
const D = mk("d", 152, "치코리타");
const S = { ...mk("s", 4, "빛파이리"), shiny: true };

/** 박스 1: 0번 A, 1번 B, 박스 2: 0번 C(1세대), 1번 D(2세대), 2번 S(이로치). 파티: P */
const state = (): CreaturesState => ({
  representativeId: "p",
  creatures: [A, B, C, P, D, S],
  party: ["p"],
  boxes: [
    { box: 1, slots: ["a", "b", ...Array<string | null>(28).fill(null)] },
    { box: 2, slots: ["c", "d", "s", ...Array<string | null>(27).fill(null)] },
  ],
});

const calls: { cmd: string; args: any }[] = [];
let failMove: string | null = null;
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args?: any) => {
    calls.push({ cmd, args });
    if (cmd === "get_server_url") return Promise.resolve("http://x");
    if (cmd === "get_creatures") return Promise.resolve(state());
    if (cmd === "move_creature") {
      if (failMove) return Promise.reject(failMove);
      // 서버 규칙을 흉내: 빈 칸이면 이동, 차 있으면 맞바꾸기
      const s = state();
      const from = s.boxes!.flatMap((b) => b.slots.map((id, slot) => ({ id, box: b.box, slot }))).find((x) => x.id === args.creatureId)!;
      const dest = s.boxes!.find((b) => b.box === args.to.box)!;
      const occ = dest.slots[args.to.slot];
      s.boxes!.find((b) => b.box === from.box)!.slots[from.slot] = occ ?? null;
      dest.slots[args.to.slot] = args.creatureId;
      return Promise.resolve(s);
    }
    return Promise.reject("other");
  },
}));

import { BoxScreen } from "./BoxScreen";

let summary: { id: string } | null = null;
let boxTabs: BoxTabsView | null = null;
let boxView: unknown = null;
/** Frame 처럼 위 화면 맨 아래 탭 줄을 흉내 낸다(boxView 가 떠 있으면 숨김). */
const TopTabs = () => {
  const [, force] = useState(0);
  topRerender = () => force((n) => n + 1);
  if (!boxTabs || boxView) return null;
  return (
    <div className="boxtabs" role="tablist">
      {boxTabs.tabs.map((t) => (
        <button key={t.id} role="tab" aria-label={t.label} aria-selected={t.id === boxTabs!.current} onClick={() => boxTabs!.onPick(t.id)}>{t.short}</button>
      ))}
    </div>
  );
};
let topRerender = () => {};
const Provider = ({ children }: { children: ReactNode }) => (
  <UiContext.Provider
    value={
      {
        setSummary: (c: { id: string } | null) => { summary = c; },
        summaryPage: 0,
        setSummaryPage: () => {},
        setBoxView: (v: unknown) => { boxView = v; topRerender(); },
        setBoxTabs: (v: BoxTabsView | null) => { boxTabs = v; topRerender(); },
      } as unknown as UiState
    }
  >
    <TopTabs />
    {children}
  </UiContext.Provider>
);
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
const key = (k: string) => act(async () => { fireEvent.keyDown(window, keyInit(k)); await Promise.resolve(); await Promise.resolve(); });
const moves = () => calls.filter((c) => c.cmd === "move_creature").map((c) => c.args);
const cells = () => [...document.querySelectorAll(".pcbox-cell")];
const menuLabels = () => [...document.querySelectorAll(".party-menu button")].map((b) => b.textContent);
const msg = () => document.querySelector(".party-msg")!.textContent;

beforeEach(() => {
  calls.length = 0;
  failMove = null;
  summary = null;
  boxTabs = null;
  boxView = null;
});
afterEach(cleanup);

/** 첫 칸의 A 포켓몬에서 메뉴를 열어 "옮기기"를 고른 상태로 만든다. */
async function startCarry() {
  render(<Provider><BoxScreen version={0} onBack={() => {}} /></Provider>);
  await flush();
  await key("z"); // A → 메뉴
  expect(menuLabels()).toEqual(["파티와 교체", "파티에 넣기", "옮기기", "취소"]);
  await key("ArrowDown");
  await key("ArrowDown");
  await key("z"); // 옮기기
}

describe("박스 옮기기(원작 방식)", () => {
  it("메뉴에 '옮기기'가 있고, 고르면 집은 상태로 안내 문구와 위 화면이 집은 포켓몬이 된다", async () => {
    await startCarry();
    expect(msg()).toContain("이상해씨을(를) 들고 있습니다");
    expect(document.querySelector(".party-menu")).toBeNull();
    expect(document.querySelectorAll("[data-testid=pcbox-hold]")).toHaveLength(1);
    expect(summary?.id).toBe("a");
    expect(moves()).toHaveLength(0);
  });

  it("빈 칸에 A 로 놓으면 그 칸으로 이동(서버 요청 한 번)하고 집기가 끝난다", async () => {
    await startCarry();
    await key("ArrowRight");
    await key("ArrowRight"); // 2번 칸(빈 칸)
    expect(msg()).toContain("들고 있습니다");
    await key("z");
    expect(moves()).toEqual([{ creatureId: "a", to: { kind: "box", box: 1, slot: 2 } }]);
    expect(msg()).toBe("이상해씨을(를) 옮겼습니다");
    expect(document.querySelectorAll("[data-testid=pcbox-hold]")).toHaveLength(0);
    expect(cells()[0]!.getAttribute("aria-label")).toBe("빈 칸");
    expect(cells()[2]!.getAttribute("aria-label")).toBe("이상해씨");
  });

  it("포켓몬이 있는 칸에 놓으면 둘만 맞바꾼다", async () => {
    await startCarry();
    await key("ArrowRight"); // 1번 칸 B
    expect(msg()).toContain("이상해씨와(과) 파이리의 자리를 바꿉니다");
    await key("z");
    expect(moves()).toEqual([{ creatureId: "a", to: { kind: "box", box: 1, slot: 1 } }]);
    expect(msg()).toBe("이상해씨와(과) 파이리의 자리를 바꿨습니다");
    expect(cells()[0]!.getAttribute("aria-label")).toBe("파이리");
    expect(cells()[1]!.getAttribute("aria-label")).toBe("이상해씨");
  });

  it("박스를 넘겨(◀▶ 끝에서 이웃 박스로) 다른 박스의 칸에 놓을 수 있다", async () => {
    await startCarry();
    for (let i = 0; i < 6; i++) await key("ArrowRight"); // 0→5 번 칸을 넘어 박스 2의 0번 칸
    expect(document.querySelector(".pcbox-head strong")!.textContent).toContain("박스 2");
    expect(msg()).toContain("꼬부기");
    await key("z");
    expect(moves()).toEqual([{ creatureId: "a", to: { kind: "box", box: 2, slot: 0 } }]);
    expect(cells()[0]!.getAttribute("aria-label")).toBe("이상해씨");
  });

  it("제자리에 A 를 누르면 요청 없이 내려놓는다", async () => {
    await startCarry();
    await key("z");
    expect(moves()).toHaveLength(0);
    expect(document.querySelectorAll("[data-testid=pcbox-hold]")).toHaveLength(0);
    expect(menuLabels()).toEqual([]);
  });

  it("B 는 취소: 요청 없이 원래 자리 그대로, 이후 일반 조작으로 돌아간다", async () => {
    await startCarry();
    await key("ArrowRight");
    await key("x");
    expect(moves()).toHaveLength(0);
    expect(document.querySelectorAll("[data-testid=pcbox-hold]")).toHaveLength(0);
    expect(cells()[0]!.getAttribute("aria-label")).toBe("이상해씨");
    await key("z"); // 1번 칸(파이리) 메뉴가 다시 열린다
    expect(menuLabels()).toContain("옮기기");
  });

  it("B 로 취소할 때 화면에서 나가지 않는다(onBack 안 불림)", async () => {
    const onBack = vi.fn();
    render(<Provider><BoxScreen version={0} onBack={onBack} /></Provider>);
    await flush();
    await key("z");
    await key("ArrowDown");
    await key("ArrowDown");
    await key("z");
    await key("x");
    expect(onBack).not.toHaveBeenCalled();
    await key("x");
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("서버가 거절하면(교환 중 등) 집은 채로 오류를 보이고, Enter 는 가로채지 않는다", async () => {
    await startCarry();
    await key("ArrowRight");
    failMove = "trade_active";
    await key("z");
    expect(moves()).toHaveLength(1);
    expect(document.querySelector(".party-msg.err")).not.toBeNull();
    expect(document.querySelectorAll("[data-testid=pcbox-hold]")).toHaveLength(1);
    const ev = new KeyboardEvent("keydown", { ...keyInit("Enter"), cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
  });
});

const labels = () => cells().map((c) => c.getAttribute("aria-label"));
const title = () => document.querySelector(".pcbox-head strong")!.textContent;
const openBox = async () => {
  render(<Provider><BoxScreen version={0} onBack={() => {}} /></Provider>);
  await flush();
};

describe("박스 거르기 탭", () => {
  it("열 때는 [전체], Tab 으로 세대 탭, Shift+Tab 으로 거꾸로, 이로치는 세대 탭에서 빠진다", async () => {
    await openBox();
    expect(title()).toContain("박스 1");
    await key("Tab"); // 1세대: A, B, C (이로치 S 제외)
    expect(title()).toBe("1세대 3마리 1/1쪽");
    expect(labels().slice(0, 4)).toEqual(["이상해씨", "파이리", "꼬부기", "빈 칸"]);
    await key("Tab"); // 2세대: D
    expect(title()).toBe("2세대 1마리 1/1쪽");
    expect(labels()[0]).toBe("치코리타");
    for (let i = 0; i < 4; i++) await key("Tab"); // 3,4,5세대 → 이로치
    expect(title()).toBe("★이로치 1마리 1/1쪽");
    expect(labels()[0]).toBe("빛파이리");
    await key("Tab"); // → 전체
    expect(title()).toContain("박스 1");
    await act(async () => { fireEvent.keyDown(window, keyInit("Tab", { shiftKey: true })); });
    expect(title()).toContain("★이로치");
  });

  it("탭은 클릭으로도 바꾸고, 거른 탭에서 포켓몬을 고르면 메뉴에 옮기기가 없다", async () => {
    await openBox();
    const tabBtn = [...document.querySelectorAll(".boxtabs [role=tab]")].find((b) => b.getAttribute("aria-label") === "2세대")!;
    await act(async () => { fireEvent.click(tabBtn); });
    expect(title()).toContain("2세대");
    await key("z");
    expect(menuLabels()).toEqual(["파티와 교체", "파티에 넣기", "취소"]);
    expect(summary?.id).toBe("d");
  });

  it("세대 탭 줄은 아래 화면 머리글이 아니라 위 화면에 있고, 파티 고르는 중에는 숨는다", async () => {
    await openBox();
    expect(document.querySelectorAll(".pcbox-head [role=tab]")).toHaveLength(0);
    expect(document.querySelectorAll(".boxtabs [role=tab]")).toHaveLength(7);
    await key("z"); // 메뉴
    await key("z"); // 파티와 교체 → 파티 고르기
    expect(boxView).not.toBeNull();
    expect(document.querySelectorAll(".boxtabs [role=tab]")).toHaveLength(0);
  });

  it("거른 탭의 빈 칸 A 는 맡기기 대신 안내만 하고 요청을 보내지 않는다", async () => {
    await openBox();
    await key("Tab");
    await key("ArrowDown"); // 6번 칸(빈 칸)
    await key("z");
    expect(msg()).toContain("[전체] 탭");
    expect(menuLabels()).toEqual([]);
    expect(moves()).toHaveLength(0);
  });

  it("거른 탭에서 가장자리 ◀▶ 는 쪽 넘기기(한 쪽뿐이면 같은 쪽)", async () => {
    await openBox();
    await key("Tab");
    await key("ArrowLeft"); // 0번 칸에서 왼쪽: 쪽 넘김(1쪽뿐이라 그대로)
    expect(title()).toBe("1세대 3마리 1/1쪽");
    const prev = document.querySelector("button[aria-label='이전 쪽']");
    expect(prev).not.toBeNull();
  });

  it("R 은 상세 쪽 넘기기, Tab 은 더 이상 쪽 넘기기가 아니다", async () => {
    await openBox();
    await key("r");
    expect(msg()).toContain("R 정보/능력치/기술");
  });
});
