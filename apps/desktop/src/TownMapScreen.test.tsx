// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { MapExit } from "@kant/field";

const invoke = vi.fn((cmd: string, _a?: unknown) => (cmd === "fly_to" ? Promise.resolve({ ok: true, x: 59, y: 247, nameKo: "도라지시티", byNameKo: "피죤" }) : Promise.reject("other")));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (c: string, a?: unknown) => invoke(c, a) }));

import { useContext, type ReactNode } from "react";
import { TownMapScreen } from "./Game";
import { UiContext, type UiState } from "./ui";
import { setFieldLoc } from "./fieldLoc";
import { keyInit } from "./testKeys";
import { setControls } from "./keymap";

const sp = (x: number, y: number, w = 1, h = 1) => ({ x, y, w, h });
const maps = [
  { id: "plaza", name: "광장", section: "none", x: 300, y: 0, w: 40, h: 30 },
  { id: "jh-town", name: "도라지시티", section: "town", x: 0, y: 0, w: 64, h: 72 },
  { id: "jh-2", name: "연두 ② 32번도로", section: "8", x: 0, y: 100, w: 34, h: 125 },
  { id: "jh-3", name: "연두 ③ 알프의 유적", section: "9", x: 100, y: 0, w: 50, h: 52 },
  { id: "jh-4", name: "연두 ④ 42번도로", section: "10", x: 200, y: 0, w: 95, h: 24 },
];
const exits: MapExit[] = [
  { map: "jh-town", target: "jh-2", kind: "connect", spots: [sp(43, 71, 4)] },
  { map: "jh-2", target: "jh-town", kind: "connect", spots: [sp(24, 0, 4)] },
  { map: "jh-2", target: "jh-3", kind: "warp", spots: [sp(5, 7, 2)] },
  { map: "jh-3", target: "jh-4", kind: "warp", spots: [sp(17, 4, 2)] },
  { map: "jh-3", target: "jh-2", kind: "warp", spots: [sp(43, 30, 1, 2)] },
  { map: "jh-4", target: "jh-3", kind: "warp", spots: [sp(3, 13, 1, 2)] },
];

let focus: any = null;
function Provider({ children }: { children: ReactNode }) {
  const def = useContext(UiContext);
  const value: UiState = { ...def, setWorldFocus: (f) => { focus = f; } };
  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}
const mount = (onBack = vi.fn()) => ({ onBack, ...render(<Provider><TownMapScreen onBack={onBack} /></Provider>) });
const at = (x: number, y: number) => act(() => setFieldLoc({ x, y, w: 400, h: 300, maps, exits }));
const key = (k: string) => act(() => { fireEvent.keyDown(window, keyInit(k)); });
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const rows = (c: HTMLElement) => [...c.querySelectorAll(".tm-item")].map((b) => b.textContent);

afterEach(() => { cleanup(); act(() => setFieldLoc(null)); focus = null; invoke.mockClear(); setControls("arrows"); });

describe("TownMapScreen(지금 구간 한 장 + 출구)", () => {
  it("열면 지금 있는 구간과 내 위치 점이 위 화면에 뜨고 출구가 목록에 나온다", () => {
    at(110, 10);
    const { container } = mount();
    expect(focus.mapId).toBe("jh-3");
    expect(focus.title).toBe("알프의 유적");
    expect(focus.dot).toEqual({ x: 10, y: 10 });
    expect(rows(container)).toEqual(["▶ ↑ 42번도로", "→ 32번도로"]);
  });
  it("방향키로 출구를 고르고 A 로 이웃 구간을 넘겨 본다(점 없음, 지금 위치로가 목록에 생긴다)", () => {
    at(110, 10);
    const { container } = mount();
    key("ArrowRight");
    expect(focus.selected).toBe(1);
    key("z");
    expect(focus.mapId).toBe("jh-2");
    expect(focus.dot).toBeNull();
    expect(rows(container).at(-1)).toContain("지금 위치로");
  });
  it("넘겨 본 구간은 방금 온 쪽이 아닌 출구를 먼저 고른다", () => {
    at(110, 10);
    mount();
    key("ArrowRight");
    key("z"); // 32번도로로
    expect(focus.exits.map((e: any) => e.target)).toEqual(["jh-town", "jh-3"]);
    expect(focus.selected).toBe(0); // 방금 온 알프(jh-3)가 아닌 도라지시티
  });
  it("지금 위치로 A 를 누르면 내 구간과 점으로 돌아온다", () => {
    at(110, 10);
    const { container } = mount();
    key("ArrowRight");
    key("z");
    const i = rows(container).findIndex((r) => r!.includes("지금 위치로"));
    for (let k = 0; k < 5; k++) { if (rows(container)[i]!.startsWith("▶")) break; key("ArrowDown"); }
    key("z");
    expect(focus.mapId).toBe("jh-3");
    expect(focus.dot).toEqual({ x: 10, y: 10 });
  });
  it("B 는 닫고, WASD 방식에서는 .(A)와 /(B)를 쓴다", () => {
    at(110, 10);
    const { onBack } = mount();
    key("x");
    expect(onBack).toHaveBeenCalledTimes(1);
    setControls("wasd");
    key("d");
    expect(focus.selected).toBe(1);
    key(".");
    expect(focus.mapId).toBe("jh-2");
  });
  it("공중날기 마을을 보면 공중날기 선택지가 생기고 A 로 서버에 요청한 뒤 닫는다", async () => {
    at(10, 10); // 도라지시티
    const { container, onBack } = mount();
    expect(rows(container).at(-1)).toContain("공중날기로 이동");
    key("ArrowDown"); // 출구(32번도로) → 공중날기
    key("z");
    await flush();
    expect(invoke).toHaveBeenCalledWith("fly_to", { town: "jh-town" });
    expect(onBack).toHaveBeenCalled();
  });
  it("서버가 거절하면 이유가 보이고 닫지 않는다", async () => {
    invoke.mockImplementationOnce(() => Promise.reject("no_badge"));
    at(10, 10);
    const { container, onBack } = mount();
    key("ArrowDown");
    key("z");
    await flush();
    expect(container.textContent).toContain("뱃지가 없어 쓸 수 없다");
    expect(onBack).not.toHaveBeenCalled();
  });
  it("공중날기 마을이 아니면 공중날기 선택지가 없다", () => {
    at(110, 10);
    const { container } = mount();
    expect(container.textContent).not.toContain("공중날기로 이동");
  });
  it("Tab 과 마을 버튼으로 다른 공중날기 마을 지도를 불러온다(점 없음)", () => {
    at(110, 10);
    const { getByText } = mount();
    key("Tab");
    expect(focus.mapId).toBe("plaza");
    fireEvent.click(getByText(/도라지시티/));
    expect(focus.mapId).toBe("jh-town");
    expect(focus.dot).toBeNull();
  });
  it("위치를 모르면(필드를 아직 못 불러옴) 위 화면을 바꾸지 않는다", () => {
    const { container } = mount();
    expect(focus).toBeNull();
    expect(container.textContent).toContain("불러오는 중");
  });
});
