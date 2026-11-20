import { describe, expect, it } from "vitest";
import { validateTrainerName } from "./index";

const ok = (s: string) => validateTrainerName(s) !== null;

describe("validateTrainerName", () => {
  it("한글 5자 통과, 6자 거절", () => {
    expect(ok("가나다라마")).toBe(true);
    expect(ok("가나다라마바")).toBe(false);
  });
  it("영문 7자 통과, 8자 거절", () => {
    expect(ok("abcdefg")).toBe(true);
    expect(ok("abcdefgh")).toBe(false);
  });
  it("섞어서 7자 통과(한글 5 + 영문 2), 한글 6이면 거절", () => {
    expect(ok("가나다라마ab")).toBe(true);
    expect(ok("가나다라마바a")).toBe(false);
    expect(ok("가나a1b2c")).toBe(true);
  });
  it("자모 낱자·공백·기호·빈 문자열 거절", () => {
    for (const s of ["ㄱㅏ", "ㅋㅋ", "a b", "가 나", "a_b", "a!", "😀", "", "   "]) expect(ok(s)).toBe(false);
  });
  it("앞뒤 공백은 자르고 키는 소문자", () => {
    expect(validateTrainerName("  Ab1  ")).toEqual({ name: "Ab1", key: "ab1" });
  });
  it("문자열이 아니면 거절", () => {
    expect(validateTrainerName(5)).toBeNull();
    expect(validateTrainerName(null)).toBeNull();
  });
});
