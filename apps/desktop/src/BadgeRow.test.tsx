// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

let badges: string[] = [];
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(() => Promise.resolve({ badges, defeated: [] })) }));

import { BadgeRow, badgeLine, badgeName } from "./BadgeRow";

afterEach(cleanup);

describe("뱃지 표시", () => {
  it("id 를 한국어 이름으로 바꾼다", () => {
    expect(badgeName("boulder")).toBe("회색배지");
  });
  it("문구", () => {
    expect(badgeLine([])).toBe("뱃지: 없음 (0/5)");
    expect(badgeLine(["boulder"])).toBe("뱃지: 회색배지 (1/5)");
  });
  it("설정 줄이 서버에서 읽은 뱃지를 보인다", async () => {
    badges = ["boulder"];
    const { container } = render(<BadgeRow />);
    await act(async () => { await Promise.resolve(); });
    expect(container.textContent).toBe("뱃지: 회색배지 (1/5)");
  });
});
