// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("@tauri-apps/api/core", () => ({ invoke: () => Promise.reject("none") }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

import { PartyIcon } from "./hooks";

afterEach(cleanup);

describe("PartyIcon 아이콘이 없을 때", () => {
  it("아이콘 로드가 실패하면 큰 그림으로 대신하고, 같은 칸의 다음 포켓몬에는 그 실패가 남지 않는다", () => {
    const { container, rerender } = render(<PartyIcon url="http://x" speciesId={9999} box={34} />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")!.getAttribute("src")).toBe("http://x/sprites/9999.png");
    rerender(<PartyIcon url="http://x" speciesId={25} box={34} />);
    expect(container.querySelector("img")!.getAttribute("src")).toBe("http://x/sprites/icons/25.png");
  });
});
