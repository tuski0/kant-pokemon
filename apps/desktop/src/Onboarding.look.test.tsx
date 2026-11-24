// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => new Promise(() => {})) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => new Promise(() => {})) }));

import { StrictMode, useState, type ReactNode } from "react";
import { LookStep, OnboardTop } from "./Onboarding";
import { UiContext } from "./ui";

function Provider({ children }: { children: ReactNode }) {
  const [scene, setScene] = useState<any>(null);
  return (
    <UiContext.Provider value={{ townName: "", setTownName: () => {}, reward: null, setReward: () => {}, summary: null, setSummary: () => {}, summaryPage: 0, setSummaryPage: () => {}, worldFocus: null, setWorldFocus: () => {}, chatView: null, setChatView: () => {}, bagView: null, setBagView: () => {}, dexView: null, setDexView: () => {}, boxView: null, setBoxView: () => {}, trainer: null, setTrainer: () => {}, scene, setScene, owned: [], setOwned: () => {}, battle: null, setBattle: () => {}, place: null, setPlace: () => {}, interior: null, setInterior: () => {} }}>
      {children}
    </UiContext.Provider>
  );
}

afterEach(cleanup);

describe("주인공 고르기", () => {
  it("커서를 옮기면 위 화면 그림이 바로 바뀐다", async () => {
    const { container } = render(<StrictMode><Provider><div className="top"><OnboardTop /></div><LookStep onDone={() => {}} /></Provider></StrictMode>);
    await act(async () => {});
    const topImg = () => container.querySelector(".top img")?.getAttribute("src") ?? "";
    expect(topImg()).toContain("/sprites/trainers/ethan.png");
    await act(async () => { fireEvent.keyDown(window, { key: "ArrowRight", code: "ArrowRight" }); });
    expect(topImg()).toContain("/sprites/trainers/lyra.png");
    await act(async () => { fireEvent.keyDown(window, { key: "z", code: "KeyZ" }); });
    expect(topImg()).toContain("/sprites/trainers/lyra.png");
  });

  it("마우스로 칸을 누르면 확인 화면에 그 주인공이 보인다", async () => {
    const { container, getByLabelText } = render(<StrictMode><Provider><div className="top"><OnboardTop /></div><LookStep onDone={() => {}} /></Provider></StrictMode>);
    await act(async () => {});
    await act(async () => { fireEvent.click(getByLabelText("빛나")); });
    expect(container.querySelector(".top img")?.getAttribute("src")).toContain("/sprites/trainers/dawn.png");
  });
});
