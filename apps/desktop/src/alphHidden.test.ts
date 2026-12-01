import { describe, expect, it } from "vitest";
import { hiddenAskText, hiddenErrorText, hiddenOpenedText, pickedBallIndexes } from "./alphHidden";

describe("알프 숨은 방 도우미", () => {
  it("주운 볼 번호는 그 방의 줍기 id 로 센다(다른 방 id 는 무시)", () => {
    expect(pickedBallIndexes("kabuto", new Set())).toEqual([]);
    expect(pickedBallIndexes("kabuto", new Set(["alph-kabuto-hidden-2", "alph-kabuto-hidden-4", "alph-aerodactyl-hidden-1"]))).toEqual([1, 3]);
    expect(pickedBallIndexes("aerodactyl", new Set(["alph-aerodactyl-hidden-1"]))).toEqual([0]);
  });
  it("벽 글씨를 읽은 문장에 힌트와 질문이 들어 있다", () => {
    expect(hiddenAskText("kabuto")).toContain("ESCAPE");
    expect(hiddenAskText("kabuto")).toContain("동굴탈출로프를 사용할까?");
    expect(hiddenAskText("aerodactyl")).toContain("LIGHT");
    expect(hiddenAskText("aerodactyl")).toContain("플래시를 사용할까?");
  });
  it("열렸을 때 대사: 로프·플래시 사용자 이름·이미 열림", () => {
    expect(hiddenOpenedText({ solved: ["kabuto"], opened: ["kabuto"], used: "escape-rope" })).toContain("동굴탈출로프를 사용했다");
    expect(hiddenOpenedText({ solved: [], opened: ["aerodactyl"], used: "flash", byNameKo: "피카츄" })).toContain("피카츄의 플래시");
    expect(hiddenOpenedText({ solved: [], opened: ["kabuto"], used: null })).toContain("이미");
  });
  it("오류 코드별 안내", () => {
    expect(hiddenErrorText("no_rope")).toBe("동굴탈출로프를 가지고 있지 않다.");
    expect(hiddenErrorText("no_flash_pokemon")).toContain("플래시");
    expect(hiddenErrorText("network")).toBe("서버에 연결할 수 없습니다");
  });
});
