import { describe, expect, it } from "vitest";
import { initialStep, moveFocus, nextStep } from "./onboardFlow";

describe("처음 시작 흐름", () => {
  it("트레이너가 없으면 인사부터", () => {
    expect(initialStep({ hasTrainer: false, hasName: false, hasStarter: false })).toBe("greet");
  });
  it("트레이너가 있으면 인사·모습을 건너뛴다", () => {
    expect(initialStep({ hasTrainer: true, hasName: true, hasStarter: false })).toBe("starter");
    expect(initialStep({ hasTrainer: true, hasName: true, hasStarter: true })).toBe("home");
  });
  it("인사 → 모습 → 스타팅/홈", () => {
    const c = { hasTrainer: true, hasName: true, hasStarter: false };
    expect(nextStep("greet", c)).toBe("look");
    expect(nextStep("look", c)).toBe("starter");
    expect(nextStep("look", { ...c, hasStarter: true })).toBe("home");
    expect(nextStep("starter", c)).toBe("home");
  });
});

describe("이름 단계", () => {
  it("트레이너는 있는데 이름이 없으면 이름 단계부터", () => {
    expect(initialStep({ hasTrainer: true, hasName: false, hasStarter: false })).toBe("name");
  });
  it("모습 → 이름 → 스타팅", () => {
    const c = { hasTrainer: true, hasName: false, hasStarter: false };
    expect(nextStep("look", c)).toBe("name");
    expect(nextStep("name", c)).toBe("starter");
    expect(nextStep("name", { ...c, hasStarter: true })).toBe("home");
  });
});

describe("moveFocus", () => {
  it("3x3 격자에서 가장자리는 멈춘다", () => {
    expect(moveFocus(0, "ArrowLeft", 9)).toBe(0);
    expect(moveFocus(2, "ArrowRight", 9)).toBe(2);
    expect(moveFocus(0, "ArrowUp", 9)).toBe(0);
    expect(moveFocus(8, "ArrowDown", 9)).toBe(8);
    expect(moveFocus(4, "ArrowRight", 9)).toBe(5);
    expect(moveFocus(4, "ArrowDown", 9)).toBe(7);
  });
});
