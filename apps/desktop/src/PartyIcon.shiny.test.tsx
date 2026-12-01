// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("@tauri-apps/api/core", () => ({ invoke: () => Promise.reject("none") }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

import { PartyIcon } from "./hooks";

afterEach(cleanup);

describe("PartyIcon 이로치 표시", () => {
  it("이로치면 아이콘 그림은 그대로(/sprites/icons)이고 칸에 반짝임 클래스만 더한다", () => {
    const { container } = render(<PartyIcon url="http://x" speciesId={25} box={34} shiny />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("http://x/sprites/icons/25.png");
    const wrap = container.firstElementChild!;
    expect(wrap.classList.contains("shiny-spark")).toBe(true);
    expect(wrap.classList.contains("mini")).toBe(true);
    expect(wrap.getAttribute("style")).toContain("34px");
  });
  it("이로치가 아니면 반짝임이 없다", () => {
    const { container } = render(<PartyIcon url="http://x" speciesId={25} box={34} />);
    expect(container.querySelector(".shiny-spark")).toBeNull();
    expect(container.querySelector("img")!.getAttribute("src")).toBe("http://x/sprites/icons/25.png");
  });
});
