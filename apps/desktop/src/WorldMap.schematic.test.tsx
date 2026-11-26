// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("@tauri-apps/api/core", () => ({ invoke: () => Promise.reject("other") }));

import { WorldMapView, type WorldFocus } from "./WorldMap";
import { setFieldLoc } from "./fieldLoc";

const maps = [
  { id: "jh-town", name: "도라지시티", region: "yd", section: "town", x: 0, y: 0, w: 64, h: 72 },
  { id: "jh-2", name: "연두 ② 32번도로", region: "yd", section: "8", x: 0, y: 80, w: 34, h: 125 },
];
const focus = (over: Partial<WorldFocus> = {}): WorldFocus => ({ position: null, pick: "yd", node: "town", nameOf: () => "도라지시티", ...over });

afterEach(() => {
  cleanup();
  act(() => setFieldLoc(null));
});

describe("도식 타운맵 화면(연두)", () => {
  it("연두를 고르면 도트 그림이 보이고 위 띠에 고른 장소 이름이 뜬다", () => {
    act(() => setFieldLoc({ x: 5, y: 5, w: 100, h: 300, maps }));
    const { container } = render(<WorldMapView focus={focus({ node: "alph" })} />);
    expect(container.querySelector(".wm-sch img")?.getAttribute("src")?.startsWith("data:image/png;base64,")).toBe(true);
    expect(container.querySelector(".wm-now")?.textContent).toContain("알프의 유적");
  });
  it("커서가 내 위치 장소 위에 있으면 지금 여기를 적는다", () => {
    act(() => setFieldLoc({ x: 5, y: 5, w: 100, h: 300, maps }));
    const { container } = render(<WorldMapView focus={focus({ node: "town" })} />);
    expect(container.querySelector(".wm-now")?.textContent).toContain("지금 여기");
  });
  it("다른 장소 위면 지금 여기를 적지 않는다", () => {
    act(() => setFieldLoc({ x: 5, y: 5, w: 100, h: 300, maps }));
    const { container } = render(<WorldMapView focus={focus({ node: "silver" })} />);
    expect(container.querySelector(".wm-now")?.textContent).not.toContain("지금 여기");
  });
  it("장소를 누르면 onNode 로 id 를 알린다", () => {
    const onNode = vi.fn();
    const { container } = render(<WorldMapView focus={focus({ onNode })} />);
    const rects = container.querySelectorAll(".wm-sch-svg rect[fill=transparent]");
    expect(rects.length).toBe(10);
    fireEvent.click(rects[0]!);
    expect(onNode).toHaveBeenCalledWith("town");
  });
  it("도식 지도가 없는 지역(태초)은 예전 축소 지도로 보인다", () => {
    const { container } = render(<WorldMapView focus={focus({ pick: "tc", node: null })} />);
    expect(container.querySelector(".wm-sch")).toBeNull();
  });
});
