import { describe, expect, it } from "vitest";
import { giftDoneShort, giftErrorShort, giftToastLines } from "./boxGift";

describe("친구 상자 대신 열기 문구", () => {
  it("오류 코드를 짧은 문구로 바꾸고 모르는 코드는 열 수 없음", () => {
    expect(giftErrorShort("not_enough_input")).toBe("입력 부족");
    expect(giftErrorShort("target_no_box")).toBe("이미 열림");
    expect(giftErrorShort("network")).toBe("연결 실패");
    expect(giftErrorShort("something_else")).toBe("열 수 없음");
    expect(giftErrorShort(undefined)).toBe("열 수 없음");
  });
  it("연 사람에게는 친구가 받은 것을 조사까지 맞춰 한 줄로", () => {
    expect(giftDoneShort({ kind: "creature", creature: { nameKo: "피카츄" } })).toBe("피카츄가 나왔다!");
    expect(giftDoneShort({ kind: "creature", creature: { nameKo: "꼬부기" } })).toBe("꼬부기가 나왔다!");
    expect(giftDoneShort({ kind: "creature", creature: { nameKo: "리자몽" } })).toBe("리자몽이 나왔다!");
    expect(giftDoneShort({ kind: "egg" })).toBe("알이 나왔다!");
  });
  it("주인에게는 누가 열어 줬는지와 얻은 것(CD 포함)을 줄로 알린다", () => {
    expect(giftToastLines({ byName: "민수", reward: { kind: "creature", creature: { nameKo: "피카츄" } } })).toEqual([
      "민수님이 내 상자를 열어 줬다!",
      "피카츄를 얻었다!",
    ]);
    expect(giftToastLines({ byName: "", reward: { kind: "egg", cd: { nameKo: "불꽃세례" } } })).toEqual([
      "친구님이 내 상자를 열어 줬다!",
      "전설·환상 포켓몬의 알을 얻었다!",
      "기술머신 CD 「불꽃세례」도 얻었다!",
    ]);
  });
});
