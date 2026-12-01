// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string) => (cmd === "get_server_url" ? Promise.resolve("http://s") : Promise.reject("other")) }));

import { WorldMapView, type WorldFocus } from "./WorldMap";
import type { ViewExit } from "./townView";

const exits: ViewExit[] = [
  { target: "jh-4", name: "42번도로", side: "up", spots: [{ x: 17, y: 4, w: 2, h: 1 }], anchor: { x: 17, y: 4, w: 2, h: 1 } },
  { target: "jh-2", name: "32번도로", side: "right", spots: [{ x: 43, y: 30, w: 1, h: 2 }], anchor: { x: 43, y: 30, w: 1, h: 2 } },
];
const focus = (over: Partial<WorldFocus> = {}): WorldFocus => ({ mapId: "jh-3", title: "알프의 유적", w: 50, h: 52, dot: { x: 10, y: 20 }, here: "지금 여기", exits, selected: 0, ...over });

afterEach(cleanup);

describe("WorldMapView(구간 한 장 + 출구)", () => {
  it("구간 이름·지금 여기 띠, 구간 그림 주소, 출구 이름표", async () => {
    const { container, findByAltText } = render(<WorldMapView focus={focus()} />);
    expect(container.querySelector(".wm-now")?.textContent).toContain("알프의 유적");
    expect(container.querySelector(".wm-now")?.textContent).toContain("지금 여기");
    const img = await findByAltText("알프의 유적");
    await vi.waitFor(() => expect(img.getAttribute("src")).toBe("http://s/field/map-jh-3.png"));
    const tags = [...container.querySelectorAll(".wm-tag")].map((t) => t.textContent);
    expect(tags).toEqual(["↑ 42번도로", "→ 32번도로"]);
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
  it("그림을 못 불러오면 안내만 보인다", () => {
    const { container } = render(<WorldMapView focus={focus()} />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector(".wm-mini-empty")?.textContent).toContain("지도 그림을 불러오지 못했습니다");
    expect(container.querySelector("img")).toBeNull();
  });
});
