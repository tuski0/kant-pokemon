import { describe, expect, it } from "vitest";
import { type PartyMode, backStep, menuItems, movePanel, partyErrorText, wrapPage } from "./party";

describe("movePanel", () => {
  it("좌우는 열만 바꾸고 가장자리에서 멈춘다", () => {
    expect(movePanel(0, "ArrowRight")).toBe(1);
    expect(movePanel(1, "ArrowRight")).toBe(1);
    expect(movePanel(3, "ArrowLeft")).toBe(2);
    expect(movePanel(2, "ArrowLeft")).toBe(2);
  });
  it("상하는 줄을 바꾸고 가장자리에서 멈춘다", () => {
    expect(movePanel(0, "ArrowDown")).toBe(2);
    expect(movePanel(4, "ArrowDown")).toBe(4);
    expect(movePanel(5, "ArrowUp")).toBe(3);
    expect(movePanel(1, "ArrowUp")).toBe(1);
  });
});

describe("menuItems", () => {
  it("1번이면 대표로를 숨긴다", () => {
    expect(menuItems(0).map((m) => m.action)).toEqual(["summary", "moves", "swap", "close"]);
    expect(menuItems(0, true).map((m) => m.action)).toEqual(["summary", "moves", "evolve", "swap", "close"]);
    expect(menuItems(2).map((m) => m.action)).toEqual(["summary", "moves", "swap", "leader", "close"]);
  });
});

describe("wrapPage·오류 문구", () => {
  it("쪽은 돌아간다", () => {
    expect(wrapPage(2, 1)).toBe(0);
    expect(wrapPage(0, -1)).toBe(2);
  });
  it("party_min 문구", () => {
    expect(partyErrorText("party_min")).toBe("파티에 한 마리는 남아야 합니다");
    expect(partyErrorText("zzz")).toBe("처리하지 못했습니다");
  });
});

describe("backStep", () => {
  it("기본 → 메뉴 → 강점 보기 → x → 기본(요약 닫힘) → x → 홈", () => {
    let mode: PartyMode = "menu";
    expect(backStep(mode)).toEqual({ mode: "panels", closeSummary: false, goHome: false });
    mode = "summary";
    const closed = backStep(mode);
    expect(closed).toEqual({ mode: "panels", closeSummary: true, goHome: false });
    expect(backStep(closed.mode)).toEqual({ mode: "panels", closeSummary: false, goHome: true });
  });
  it("교환 중 x 는 기본으로만 돌아간다", () => {
    expect(backStep("swap")).toEqual({ mode: "panels", closeSummary: false, goHome: false });
  });
});
