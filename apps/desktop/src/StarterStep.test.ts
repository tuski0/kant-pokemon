import { describe, expect, it } from "vitest";
import { moveStarterFocus } from "./StarterStep";

describe("스타팅 포커스", () => {
  it("볼 3개는 좌우로, 가장자리에서 멈춘다", () => {
    expect(moveStarterFocus(0, "ArrowLeft")).toBe(0);
    expect(moveStarterFocus(0, "ArrowRight")).toBe(1);
    expect(moveStarterFocus(2, "ArrowRight")).toBe(2);
  });
  it("아래는 다시 뽑기 버튼, 위는 볼로 돌아간다", () => {
    expect(moveStarterFocus(1, "ArrowDown")).toBe(3);
    expect(moveStarterFocus(3, "ArrowUp")).toBe(1);
    expect(moveStarterFocus(3, "ArrowLeft")).toBe(2);
    expect(moveStarterFocus(3, "ArrowRight")).toBe(3);
  });
});
