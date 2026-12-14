// @vitest-environment happy-dom
import { artDot, regionArtOf } from "./townmap/regionArt";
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
  { id: "plaza", name: "광장", region: "plaza", section: "none", x: 300, y: 0, w: 40, h: 30 },
  { id: "jh-town", region: "yd", name: "도라지시티", section: "town", x: 0, y: 0, w: 64, h: 72 },
  { id: "jh-2", region: "yd", name: "연두 ② 32번도로", section: "8", x: 0, y: 100, w: 34, h: 125 },
  { id: "jh-3", region: "yd", name: "연두 ③ 알프의 유적", section: "9", x: 100, y: 0, w: 50, h: 52 },
  { id: "jh-4", region: "yd", name: "연두 ④ 42번도로", section: "10", x: 200, y: 0, w: 95, h: 24 },
];
const doors = [
  { x: 21, y: 42, interior: "jh-town-shop", name: "도라지 상점" },
  { x: 49, y: 55, interior: "jh-town-center", name: "도라지 센터" },
  { x: 11, y: 38, interior: "jh-town-house-1", name: "주민 집" },
  { x: 39, y: 12, interior: "jh-town-tower", name: "새싹탑(준비 중)" },
];
const exits: MapExit[] = [
  { map: "jh-town", target: "plaza", kind: "warp", spots: [sp(0, 10, 1, 2)] },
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
const at = (x: number, y: number) => act(() => setFieldLoc({ x, y, w: 400, h: 300, maps, exits, doors }));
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
    expect(rows(container)).toEqual(["↑ 42번도로", "→ 32번도로"]);
  });
  it("방향키는 출구를 고르기만 하고 지도는 넘기지 않는다, A 로 넘겨 본다(점 없음, 지금 위치로가 목록에 생긴다)", () => {
    at(110, 10);
    const { container } = mount();
    key("ArrowDown");
    expect(focus.mapId).toBe("jh-3");
    expect(focus.selected).toBe(1); // 아래쪽 = 32번도로(45° 밖이라도 그 쪽)
    key("z");
    expect(focus.mapId).toBe("jh-2");
    expect(focus.dot).toBeNull();
    expect(rows(container).at(-1)).toContain("지금 위치로");
  });
  it("넘겨 본 구간에서는 방금 온 쪽으로 돌아가는 출구가 처음부터 골라져 있다", () => {
    at(110, 10);
    mount();
    key("ArrowDown");
    key("z"); // 32번도로로
    expect(focus.exits[focus.selected].target).toBe("jh-3");
    key("z"); // A 한 번이면 되돌아간다
    expect(focus.mapId).toBe("jh-3");
  });
  it("그 쪽에 출구가 없으면 그대로이고, 넘겨 본 구간에서 방향키로 고른 뒤 A 로 계속 넘긴다", () => {
    at(110, 10);
    mount();
    key("ArrowLeft");
    expect(focus.mapId).toBe("jh-3");
    expect(focus.selected).toBeNull();
    key("ArrowDown");
    key("z"); // 32번도로
    key("ArrowUp"); // 32번도로 위쪽 = 도라지시티 출구 고르기
    expect(focus.mapId).toBe("jh-2");
    expect(focus.exits[focus.selected].target).toBe("jh-town");
    key("z");
    expect(focus.mapId).toBe("jh-town");
  });
  it("목록의 출구를 누르면(고르고 A) 넘겨 본다", () => {
    at(110, 10);
    const { container } = mount();
    act(() => { fireEvent.click([...container.querySelectorAll(".tm-item")][1]!); });
    expect(focus.mapId).toBe("jh-2");
  });
  it("B 는 넘겨 보는 중이면 지금 위치로 돌아오고, 지금 구간이면 닫는다", () => {
    at(110, 10);
    const { onBack } = mount();
    key("ArrowDown");
    key("z");
    key("x");
    expect(onBack).not.toHaveBeenCalled();
    expect(focus.mapId).toBe("jh-3");
    expect(focus.dot).toEqual({ x: 10, y: 10 });
    key("x");
    expect(onBack).toHaveBeenCalledTimes(1);
  });
  it("WASD 방식에서는 s 가 아래쪽, .(A)·/(B)를 쓴다", () => {
    at(110, 10);
    const { onBack } = mount();
    setControls("wasd");
    key("s");
    key(".");
    expect(focus.mapId).toBe("jh-2");
    key("/");
    expect(focus.mapId).toBe("jh-3");
    key("/");
    expect(onBack).toHaveBeenCalledTimes(1);
  });
  it("R 로 지금 지역 전체를 한 장으로 본다(실내·연결 조각 제외, 점은 바깥에서만), 방향키로 구간을 고르고 A 로 자세히 보기", () => {
    at(110, 10);
    mount();
    key("r");
    expect(focus.region.maps.map((m: any) => m.id).sort()).toEqual(["jh-2", "jh-3", "jh-4", "jh-town"]);
    expect(focus.region.selected).toBe("jh-3");
    // 점 = 알프의 유적(50x52칸) 안 칸 (10,10) 비율로, 원작 연두 지도 그림 위 알프 사각형 안에 놓인다
    const dot = artDot(regionArtOf("yd")!, "jh-3", { w: 50, h: 52 }, { x: 10, y: 10 })!;
    expect(focus.region.dot).toEqual(dot);
    expect(focus.region.region).toBe("yd");
    expect([focus.region.w, focus.region.h]).toEqual([1961, 1316]);
    expect(focus.region.unplaced).toEqual([]);
    // 방향키 = 그림 위 사각형 중심 기준 이웃
    key("ArrowUp");
    const next = focus.region.selected;
    expect(next).not.toBe("jh-3");
    expect(focus.region.maps.some((m: any) => m.id === next)).toBe(true);
    key("z");
    expect(focus.region).toBeUndefined();
    expect(focus.mapId).toBe(next);
    expect(focus.dot).toBeNull();
  });
  it("지역 전체 보기에서 R·B 는 돌아가고(타운맵은 닫지 않음), 지금 같은 구간부터 시작한다", () => {
    at(110, 10);
    const { onBack } = mount();
    key("r");
    key("x");
    expect(focus.region).toBeUndefined();
    key("r");
    key("r");
    expect(focus.region).toBeUndefined();
    expect(onBack).not.toHaveBeenCalled();
  });
  it("Space 로 모든 지도 목록(바깥·동굴 포함, 연결 조각 제외)을 열고 ↑↓ 로 고르면 위 화면이 그 지도로 바뀐다", () => {
    at(110, 10);
    const { container, onBack } = mount();
    key("Space");
    const list = () => [...container.querySelectorAll('[aria-label="모든 지도"] .tm-item')].map((b) => b.textContent);
    expect(list()[0]).toBe("[광장] 광장");
    expect(list().some((r) => r!.includes("[연두] 알프의 유적") && r!.includes("지금 여기"))).toBe(true);
    key("ArrowDown");
    expect(focus.mapId).not.toBe("jh-3");
    key("ArrowRight"); // 다음 지역으로
    key("z");
    expect(container.querySelector('[aria-label="모든 지도"]')).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
  });
  it("Tab 으로 공중날기 마을 목록을 열고 방향키로 골라 A 로 서버에 요청한 뒤 닫는다", async () => {
    at(110, 10);
    const { container, onBack } = mount();
    key("Tab");
    expect([...container.querySelectorAll(".tm-item")].map((b) => b.textContent)).toEqual(["▶ ✈ 광장", "✈ 태초마을", "✈ 도라지시티", "✈ 금빛시티", "✈ 석영고원"]);
    key("ArrowDown");
    key("ArrowDown");
    key("z");
    await flush();
    expect(invoke).toHaveBeenCalledWith("fly_to", { town: "jh-town" });
    expect(onBack).toHaveBeenCalled();
  });
  it("공중날기 목록에서 B·Tab 은 목록만 닫고, 지금 있는 마을은 서버를 부르지 않고 이유를 보인다", async () => {
    at(10, 10); // 도라지시티
    const { container, onBack } = mount();
    key("Tab");
    expect(container.textContent).toContain("도라지시티 (지금 여기)");
    expect(container.querySelector(".tm-item.on")!.textContent).toContain("광장"); // 지금 여기가 아닌 첫 마을
    key("ArrowDown");
    key("ArrowDown");
    key("z");
    await flush();
    expect(invoke).not.toHaveBeenCalled();
    expect(container.textContent).toContain("이미 여기에 있다");
    key("x");
    expect(onBack).not.toHaveBeenCalled();
    expect(container.querySelector('[aria-label="출구와 이동"]')).not.toBeNull();
    key("Tab");
    key("Tab");
    expect(container.querySelector('[aria-label="출구와 이동"]')).not.toBeNull();
  });
  it("서버가 거절하면 이유가 보이고 닫지 않는다", async () => {
    invoke.mockImplementationOnce(() => Promise.reject("no_badge"));
    at(10, 10);
    const { container, onBack } = mount();
    key("Tab");
    key("z");
    await flush();
    expect(container.textContent).toContain("뱃지가 없어 쓸 수 없다");
    expect(onBack).not.toHaveBeenCalled();
  });
  it("다른 지역으로 가는 출구는 이름표만 있고 목록·넘겨 보기에서 빠진다", () => {
    at(10, 10);
    const { container } = mount();
    expect(focus.exits.map((e: any) => [e.name, e.cross])).toEqual([["32번도로", false], ["광장", true]]);
    expect(rows(container)).toEqual(["↓ 32번도로"]);
    expect(focus.selected).toBeNull();
    key("ArrowLeft"); // 광장은 다른 지역이라 넘기지 않는다
    expect(focus.mapId).toBe("jh-town");
  });
  it("건물 이름이 위 화면에 가고(집·준비 중 꼬리 정리), 다른 지역으로 넘겨 보는 마을 버튼은 없다", () => {
    at(10, 10);
    const { container } = mount();
    expect(focus.buildings.map((b: any) => b.name)).toEqual(["도라지 상점", "도라지 센터", "새싹탑"]);
    expect(container.textContent).not.toContain("태초마을");
  });
  it("위치를 모르면(필드를 아직 못 불러옴) 위 화면을 바꾸지 않는다", () => {
    const { container } = mount();
    expect(focus).toBeNull();
    expect(container.textContent).toContain("불러오는 중");
  });
});
