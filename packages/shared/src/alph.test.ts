import { describe, expect, it } from "vitest";
import { ALPH_HIDDEN, ALPH_PUZZLES, ALPH_PUZZLE_ART, ALPH_PUZZLE_FORMS, FLASH_MOVE_ID, alphPuzzleOfDoor, isAlphPuzzleId } from "./alph";
import { SHOP_ITEMS } from "./index";
import { UNOWN_FORMS } from "./forms";

describe("알프 퍼즐 정의", () => {
  it("투구(A~J)·프테라(R~V)·칠색조(W~Z)·암나이트(K~Q)가 있고, 퍼즐마다 글자·그림이 정해져 있다", () => {
    expect([...ALPH_PUZZLES]).toEqual(["kabuto", "aerodactyl", "hooh", "omanyte"]);
    expect(ALPH_PUZZLE_FORMS.hooh).toEqual([..."wxyz"]);
    expect(ALPH_PUZZLE_FORMS.omanyte).toEqual([..."klmnopq"]);
    expect(ALPH_PUZZLE_ART.hooh).toEqual({ speciesId: 250, nameKo: "칠색조" });
    expect(ALPH_PUZZLE_ART.omanyte).toEqual({ speciesId: 138, nameKo: "암나이트" });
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
    expect(isAlphPuzzleId("omanyte")).toBe(true);
    expect(isAlphPuzzleId("ditto")).toBe(false);
    expect(isAlphPuzzleId(1)).toBe(false);
  });
  it("지도 문 실내 id 에서 퍼즐 id 를 읽는다", () => {
    expect(alphPuzzleOfDoor("jh-3-puzzle-kabuto")).toBe("kabuto");
    expect(alphPuzzleOfDoor("jh-3-puzzle-aerodactyl")).toBe("aerodactyl");
    expect(alphPuzzleOfDoor("jh-3-puzzle-omanyte")).toBe("omanyte");
    expect(alphPuzzleOfDoor("jh-3-puzzle-hooh")).toBe("hooh");
    expect(alphPuzzleOfDoor("jh-3-puzzle-ditto")).toBeNull();
    expect(alphPuzzleOfDoor("jh-3-lab")).toBeNull();
  });
});

describe("알프 숨은 아이템 방 정의", () => {
  it("투구 = 동굴탈출로프(ESCAPE), 프테라 = 플래시(LIGHT)이고 볼은 4개씩, id 는 모두 다르다", () => {
    expect(ALPH_HIDDEN.kabuto).toMatchObject({ hint: "ESCAPE", use: "escape-rope", question: "동굴탈출로프를 사용할까?" });
    expect(ALPH_HIDDEN.aerodactyl).toMatchObject({ hint: "LIGHT", use: "flash", question: "플래시를 사용할까?" });
    expect(FLASH_MOVE_ID).toBe(148);
    const ids = ALPH_PUZZLES.flatMap((p) => ALPH_HIDDEN[p].pickups.map((q) => q.id));
    expect(ids).toHaveLength(16);
    expect(new Set(ids).size).toBe(16);
    expect(ALPH_HIDDEN.hooh).toMatchObject({ hint: "HO-OH", use: "hooh-party" });
    expect(ALPH_HIDDEN.omanyte).toMatchObject({ hint: "WATER", use: "water-stone" });
    for (const p of ALPH_PUZZLES) for (const [i, q] of ALPH_HIDDEN[p].pickups.entries()) expect(q.id).toBe(`alph-${p}-hidden-${i + 1}`);
  });
  it("아이템은 모두 이 게임의 쌓이는 물건이고(줍기 규칙), 대체표대로다", () => {
    for (const p of ALPH_PUZZLES) for (const q of ALPH_HIDDEN[p].pickups) expect(SHOP_ITEMS.some((i) => i.id === q.item && i.stack)).toBe(true);
    expect(ALPH_HIDDEN.kabuto.pickups.map((q) => q.item)).toEqual(["potion", "paralyze-heal", "super-potion", "revive"]);
    expect(ALPH_HIDDEN.aerodactyl.pickups.map((q) => q.item)).toEqual(["potion", "revive", "moon-stone", "super-potion"]);
  });
  it("동굴탈출로프는 도구 주머니에서 파는 쌓이는 물건, 1,100회", () => {
    expect(SHOP_ITEMS.find((i) => i.id === "escape-rope")).toMatchObject({ nameKo: "동굴탈출로프", price: 1100, stack: true, cat: "tool" });
  });
});
