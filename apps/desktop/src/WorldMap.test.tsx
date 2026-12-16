// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string) => (cmd === "get_server_url" ? Promise.resolve("http://s") : Promise.reject("other")) }));

import { WorldMapView, type WorldFocus } from "./WorldMap";
import type { ViewExit } from "./townView";
import { setControls } from "./keymap";

const exits: ViewExit[] = [
  { target: "jh-4", name: "42번도로", side: "up", spots: [{ x: 17, y: 4, w: 2, h: 1 }], anchor: { x: 17, y: 4, w: 2, h: 1 }, cross: false },
  { target: "jh-2", name: "32번도로", side: "right", spots: [{ x: 43, y: 30, w: 1, h: 2 }], anchor: { x: 43, y: 30, w: 1, h: 2 }, cross: false },
];
const focus = (over: Partial<WorldFocus> = {}): WorldFocus => ({ mapId: "jh-3", title: "알프의 유적", w: 50, h: 52, dot: { x: 10, y: 20 }, here: "지금 여기", exits, selected: 0, ...over });

afterEach(() => { cleanup(); setControls("arrows"); });

describe("WorldMapView(구간 한 장 + 출구)", () => {
  it("구간 이름·지금 여기 띠, 구간 그림 주소, 출구 이름표", async () => {
    const { container, findByAltText } = render(<WorldMapView focus={focus()} />);
    expect(container.querySelector(".wm-now")?.textContent).toContain("알프의 유적");
    expect(container.querySelector(".wm-now")?.textContent).toContain("지금 여기");
    const img = await findByAltText("알프의 유적");
    await vi.waitFor(() => expect(img.getAttribute("src")).toBe("http://s/field/map-jh-3.png"));
    const tags = [...container.querySelectorAll(".wm-tag")].map((t) => t.textContent);
    expect(tags).toEqual(["↑ 42번도로 Z ▶", "→ 32번도로"]); // 고른 출구에만 실제 확인 키
  });
  it("조작 방식을 WASD로 바꾸면 지도 위 확인 키도 마침표로 바뀐다", () => {
    const { container } = render(<WorldMapView focus={focus()} />);
    expect(container.querySelector(".wm-go")?.textContent).toBe(" Z ▶");
    act(() => setControls("wasd"));
    expect(container.querySelector(".wm-go")?.textContent).toBe(" . ▶");
  });
  it("서버 주소를 받기 전에는 그림을 그리지 않는다(첫 화면이 '불러오지 못함'에 갇히던 문제), 실패는 그 그림에만 남는다", async () => {
    const { container, findByAltText, rerender } = render(<WorldMapView focus={focus()} />);
    expect(container.querySelector(".wm-mini-box img")).toBeNull();
    expect(container.querySelector(".wm-mini-empty")).toBeNull();
    const img = await findByAltText("알프의 유적");
    expect(img.getAttribute("src")).toBe("http://s/field/map-jh-3.png");
    fireEvent.error(img);
    expect(container.querySelector(".wm-mini-empty")).not.toBeNull();
    rerender(<WorldMapView focus={focus({ mapId: "jh-4", title: "42번도로" })} />);
    expect((await findByAltText("42번도로")).getAttribute("src")).toBe("http://s/field/map-jh-4.png");
  });
  it("고른 출구만 강조하고 내 위치 점은 칸 가운데 백분율에 찍는다", () => {
    const { container } = render(<WorldMapView focus={focus({ selected: 1 })} />);
    const tags = container.querySelectorAll(".wm-tag");
    expect(tags[0]!.className).toBe("wm-tag");
    expect(tags[1]!.className).toBe("wm-tag sel");
    expect(container.querySelectorAll(".wm-spot.sel")).toHaveLength(1);
    const dot = container.querySelector<HTMLElement>(".wm-mini-dot")!;
    expect(dot.style.left).toBe(`${(10.5 / 50) * 100}%`);
    expect(dot.style.top).toBe(`${(20.5 / 52) * 100}%`);
  });
  it("바라보는 방향 화살표, 건물 이름표, 다른 지역 출구(흐림·눌러도 무반응)", () => {
    const onSelect = vi.fn();
    const ex: ViewExit[] = [{ ...exits[0]!, cross: true }];
    const { container } = render(<WorldMapView focus={focus({ facing: "right", buildings: [{ name: "도라지 센터", x: 10, y: 12 }], exits: ex, selected: null, onSelect })} />);
    expect(container.querySelector<HTMLElement>(".wm-face")!.style.transform).toContain("rotate(90deg)");
    expect(container.querySelector(".wm-bld")!.textContent).toBe("도라지 센터");
    const tag = container.querySelector(".wm-tag")!;
    expect(tag.className).toBe("wm-tag far");
    fireEvent.click(tag);
    expect(onSelect).not.toHaveBeenCalled();
  });
  it("넘겨 보는 중(점 없음)이면 점과 지금 여기가 없다", () => {
    const { container } = render(<WorldMapView focus={focus({ dot: null, here: null, selected: null })} />);
    expect(container.querySelector(".wm-mini-dot")).toBeNull();
    expect(container.querySelector(".wm-now")?.textContent).not.toContain("지금 여기");
    expect(container.querySelector(".wm-spot.sel")).toBeNull();
  });
  it("이름표를 누르면 그 출구 번호를 알린다", () => {
    const onSelect = vi.fn();
    const { container } = render(<WorldMapView focus={focus({ onSelect })} />);
    fireEvent.click(container.querySelectorAll(".wm-tag")[1]!);
    expect(onSelect).toHaveBeenCalledWith(1);
  });
  it("그림을 못 불러오면 안내만 보인다", async () => {
    const { container, findByAltText } = render(<WorldMapView focus={focus()} />);
    fireEvent.error(await findByAltText("알프의 유적"));
    expect(container.querySelector(".wm-mini-empty")?.textContent).toContain("지도 그림을 불러오지 못했습니다");
    expect(container.querySelector("img")).toBeNull();
  });
});
