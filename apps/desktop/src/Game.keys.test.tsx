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

function Provider({ children }: { children: ReactNode }) {
  const [townName, setTownName] = useState("");
  const [reward, setReward] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [summaryPage, setSummaryPage] = useState(0);
  const [worldFocus, setWorldFocus] = useState<any>(null);
  const [chatView, setChatView] = useState<any>(null);
  return (
    <UiContext.Provider value={{ townName, setTownName, reward, setReward, summary, setSummary, summaryPage, setSummaryPage, worldFocus, setWorldFocus, chatView, setChatView, bagView: null, setBagView: () => {}, boxView: null, setBoxView: () => {}, trainer: null, setTrainer: () => {}, scene: null, setScene: () => {}, owned: [], setOwned: () => {}, battle: null, setBattle: () => {}, place: null, setPlace: () => {}, interior: null, setInterior: () => {} }}>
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
  act(() => { fireEvent.keyDown(target, { key }); });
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
      it("Enter → 메뉴 열림", async () => {
        await enter();
        press("Enter");
        expect(inMenu()).toBe(true);
      });
      it("화살표 → 선택 이동", async () => {
        await enter();
        press("ArrowDown");
        expect(document.querySelectorAll(".panel")[2]!.className).toContain("sel");
      });
    });
  }
});
