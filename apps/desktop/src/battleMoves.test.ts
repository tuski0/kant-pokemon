import { describe, expect, it } from "vitest";
import { clsKo, moveGridNext, statText } from "./battleMoves";

describe("moveGridNext", () => {
  it("4개: 격자 안에서 상하좌우", () => {
    expect(moveGridNext(0, "ArrowRight", 4)).toBe(1);
    expect(moveGridNext(1, "ArrowLeft", 4)).toBe(0);
    expect(moveGridNext(0, "ArrowDown", 4)).toBe(2);
    expect(moveGridNext(3, "ArrowUp", 4)).toBe(1);
    expect(moveGridNext(1, "ArrowRight", 4)).toBe(1);
    expect(moveGridNext(0, "ArrowLeft", 4)).toBe(0);
    expect(moveGridNext(0, "ArrowUp", 4)).toBe(0);
    expect(moveGridNext(3, "ArrowDown", 4)).toBe(3);
  });
  it("3개: 빈 칸(3)으로는 가지 않는다", () => {
    expect(moveGridNext(2, "ArrowRight", 3)).toBe(2);
    expect(moveGridNext(1, "ArrowDown", 3)).toBe(1);
    expect(moveGridNext(0, "ArrowDown", 3)).toBe(2);
  });
  it("2개: 한 줄뿐", () => {
    expect(moveGridNext(0, "ArrowDown", 2)).toBe(0);
    expect(moveGridNext(0, "ArrowRight", 2)).toBe(1);
  });
  it("1개: 어디로도 못 간다", () => {
    for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"] as const) expect(moveGridNext(0, k, 1)).toBe(0);
  });
});

describe("기술 정보 문자열", () => {
  it("위력·명중이 null 이면 '-'", () => {
    expect(statText(null)).toBe("-");
    expect(statText(undefined)).toBe("-");
    expect(statText(0)).toBe("0");
    expect(statText(95)).toBe("95");
  });
  it("분류 이름", () => {
    expect(clsKo("physical")).toBe("물리");
    expect(clsKo("special")).toBe("특수");
    expect(clsKo("status")).toBe("변화");
  });
});
