import { describe, expect, it } from "vitest";
import { ALPH_PUZZLES, ALPH_PUZZLE_ART, ALPH_PUZZLE_FORMS, alphPuzzleOfDoor, isAlphPuzzleId } from "./alph";
import { UNOWN_FORMS } from "./forms";

describe("알프 퍼즐 정의", () => {
  it("투구(A~J)와 프테라(R~V)가 있고, 퍼즐마다 글자·그림이 정해져 있다", () => {
    expect([...ALPH_PUZZLES]).toEqual(["kabuto", "aerodactyl"]);
    expect(ALPH_PUZZLE_FORMS.kabuto).toEqual([..."abcdefghij"]);
    expect(ALPH_PUZZLE_FORMS.aerodactyl).toEqual([..."rstuv"]);
    expect(ALPH_PUZZLE_ART.kabuto).toEqual({ speciesId: 140, nameKo: "투구" });
    expect(ALPH_PUZZLE_ART.aerodactyl).toEqual({ speciesId: 142, nameKo: "프테라" });
    for (const p of ALPH_PUZZLES) for (const f of ALPH_PUZZLE_FORMS[p]) expect(UNOWN_FORMS).toContain(f);
  });
  it("퍼즐 글자 범위가 서로 겹치지 않는다", () => {
    const all = ALPH_PUZZLES.flatMap((p) => ALPH_PUZZLE_FORMS[p]);
    expect(new Set(all).size).toBe(all.length);
  });
  it("모르는 퍼즐 id 는 거른다", () => {
    expect(isAlphPuzzleId("aerodactyl")).toBe(true);
    expect(isAlphPuzzleId("omanyte")).toBe(false);
    expect(isAlphPuzzleId(1)).toBe(false);
  });
  it("지도 문 실내 id 에서 퍼즐 id 를 읽는다", () => {
    expect(alphPuzzleOfDoor("jh-3-puzzle-kabuto")).toBe("kabuto");
    expect(alphPuzzleOfDoor("jh-3-puzzle-aerodactyl")).toBe("aerodactyl");
    expect(alphPuzzleOfDoor("jh-3-puzzle-omanyte")).toBeNull();
    expect(alphPuzzleOfDoor("jh-3-lab")).toBeNull();
  });
});
