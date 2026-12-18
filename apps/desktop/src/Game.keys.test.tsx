// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const mk = (i: number) => ({
  id: `c${i}`, speciesId: i + 1, nameKo: `몬${i}`, level: 5, nature: { nameKo: "온순" }, ability: { nameKo: "특성", hidden: false },
});
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn((cmd: string) => {
    if (cmd === "get_creatures") {
      return Promise.resolve({ representativeId: "c0", creatures: [mk(0), mk(1), mk(2)], party: ["c0", "c1", "c2"] });
    }
    return new Promise(() => {}); // 나머지는 응답 없음
  }),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => new Promise(() => {})) }));

import { StrictMode, useState, type ReactNode } from "react";
import { Game } from "./Game";
import { UiContext } from "./ui";
import { keyInit } from "./testKeys";
import { setControls } from "./keymap";
import { getOverlay, setQuickOpen } from "./chatOverlay";

function Provider({ children }: { children: ReactNode }) {
  const [townName, setTownName] = useState("");
  const [reward, setReward] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [summaryPage, setSummaryPage] = useState(0);
  const [worldFocus, setWorldFocus] = useState<any>(null);
  const [chatView, setChatView] = useState<any>(null);
  return (
    <UiContext.Provider value={{ townName, setTownName, reward, setReward, summary, setSummary, summaryPage, setSummaryPage, worldFocus, setWorldFocus, chatView, setChatView, bagView: null, setBagView: () => {}, dexView: null, setDexView: () => {}, boxView: null, setBoxView: () => {}, boxTabs: null, setBoxTabs: () => {}, trainer: null, setTrainer: () => {}, scene: null, setScene: () => {}, owned: [], setOwned: () => {}, battle: null, setBattle: () => {}, place: null, setPlace: () => {}, interior: null, setInterior: () => {} }}>
      {children}
    </UiContext.Provider>
  );
}

afterEach(cleanup);

async function renderGame() {
  render(<StrictMode><Provider><Game loginId="t" onLogout={() => {}} loggingOut={false} /></Provider></StrictMode>);
  await act(async () => {});
}
const press = (key: string, target: Element = document.body) => {
  act(() => { fireEvent.keyDown(target, keyInit(key)); });
};
const inParty = () => !!document.querySelector(".party");
const inMenu = () => !!document.querySelector(".party-menu");

describe("파티 화면 키 (들어가자마자)", () => {
  for (const how of ["숫자키 1", "클릭"]) {
    describe(how, () => {
      const enter = async () => {
        await renderGame();
        if (how === "숫자키 1") press("1");
        else act(() => { fireEvent.click(screen.getByText("포켓몬")); });
        await act(async () => {});
        expect(inParty()).toBe(true);
      };
      it("Esc → 홈", async () => {
        await enter();
        press("Escape");
        expect(inParty()).toBe(false);
      });
      it("z → 메뉴 열림", async () => {
        await enter();
        press("z");
        expect(inMenu()).toBe(true);
      });
      it("Enter 는 확인이 아니다", async () => {
        await enter();
        press("Enter");
        expect(inMenu()).toBe(false);
      });
      it("화살표 → 선택 이동", async () => {
        await enter();
        press("ArrowDown");
        expect(document.querySelectorAll(".panel")[2]!.className).toContain("sel");
      });
    });
  }
});

describe("Enter 전체 채팅 열기", () => {
  afterEach(() => { act(() => setQuickOpen(false)); setControls("arrows"); });
  it("홈에서 Enter 를 누르면 빠른 입력이 열린다", async () => {
    await renderGame();
    press("Enter");
    expect(getOverlay().quickOpen).toBe(true);
  });
  it("메뉴 화면(파티)에서도 열리고 Enter 가 확인으로 쓰이지 않는다", async () => {
    await renderGame();
    press("1");
    await act(async () => {});
    press("Enter");
    expect(getOverlay().quickOpen).toBe(true);
    expect(inMenu()).toBe(false);
  });
  it("글자 입력칸에 포커스가 있으면 열리지 않는다", async () => {
    await renderGame();
    const input = document.createElement("input");
    document.body.appendChild(input);
    press("Enter", input);
    expect(getOverlay().quickOpen).toBe(false);
    input.remove();
  });
  it("열려 있는 동안 입력칸의 w/a/s/d 는 파티 선택을 움직이지 않는다(WASD)", async () => {
    setControls("wasd");
    await renderGame();
    press("1");
    await act(async () => {});
    press("Enter");
    const input = document.createElement("input");
    document.body.appendChild(input);
    press("s", input);
    expect(document.querySelectorAll(".panel")[2]!.className).not.toContain("sel");
    input.remove();
  });
});

describe("WASD 조작 방식", () => {
  afterEach(() => setControls("arrows"));
  const enter = async () => {
    setControls("wasd");
    await renderGame();
    press("1");
    await act(async () => {});
    expect(inParty()).toBe(true);
  };
  it(". 로 확인, / 로 돌아가기", async () => {
    await enter();
    press(".");
    expect(inMenu()).toBe(true);
    press("/");
    expect(inMenu()).toBe(false);
  });
  it("방향키는 이동하지 않고 s 는 이동한다", async () => {
    await enter();
    press("ArrowDown");
    expect(document.querySelectorAll(".panel")[2]!.className).not.toContain("sel");
    press("s");
    expect(document.querySelectorAll(".panel")[2]!.className).toContain("sel");
  });
  it("z 는 확인이 아니다", async () => {
    await enter();
    press("z");
    expect(inMenu()).toBe(false);
  });
  it("한글 입력기에서 key 가 달라도 code 로 동작한다", async () => {
    await enter();
    act(() => { fireEvent.keyDown(document.body, { key: "ㄴ", code: "KeyS" }); });
    expect(document.querySelectorAll(".panel")[2]!.className).toContain("sel");
  });
  it("입력칸에서 w/a/s/d 는 움직이지 않는다", async () => {
    await enter();
    const input = document.createElement("input");
    document.body.appendChild(input);
    press("s", input);
    expect(document.querySelectorAll(".panel")[2]!.className).not.toContain("sel");
    input.remove();
  });
});
