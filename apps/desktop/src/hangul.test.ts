import { describe, expect, it } from "vitest";
import { validateTrainerName } from "@kant/shared";
import { backspace, display, emptyComposer, movePad, padRows, pressChar, pressJamo, type Composer } from "./hangul";

const type = (jamo: string, from: Composer = emptyComposer) => [...jamo].reduce((s, j) => pressJamo(s, j), from);

describe("한글 조합", () => {
  it("초성+중성+종성", () => {
    expect(display(type("ㅍㅣㅋ"))).toBe("핔");
    expect(display(type("ㅍㅣ"))).toBe("피");
    expect(display(type("ㅍ"))).toBe("ㅍ");
  });
  it("받침 뒤 모음은 받침을 다음 글자로 넘긴다", () => {
    expect(display(type("ㅍㅣㅋㅏ"))).toBe("피카");
    expect(display(type("ㅍㅣㅋㅏㅊㅜ"))).toBe("피카추");
  });
  it("받침이 될 수 없는 자음은 새 글자를 시작한다", () => {
    expect(display(type("ㅍㅣㄸㅏ"))).toBe("피따");
  });
  it("모음만 먼저는 무시한다", () => {
    expect(display(type("ㅏ"))).toBe("");
  });
  it("지우기는 종성 → 중성 → 초성 → 앞 글자 순", () => {
    let s: Composer;
    s = type("ㅍㅣㅋ");
    s = backspace(s);
    expect(display(s)).toBe("피");
    s = backspace(s);
    expect(display(s)).toBe("ㅍ");
    s = backspace(s);
    expect(display(s)).toBe("");
    s = backspace(type("ㅍㅣㅋㅏ", emptyComposer));
    expect(display(s)).toBe("피ㅋ");
  });
  it("한글 5자, 전체 7자를 넘기지 않는다", () => {
    const six = type("ㄱㅏㄴㅏㄷㅏㄹㅏㅁㅏㅂㅏ");
    expect(display(six)).toBe("가나다라맙");
    let s = emptyComposer;
    for (const ch of "ab") s = pressChar(s, ch);
    s = type("ㄱㅏㄴㅏㄷㅏ", s);
    expect(display(s)).toBe("ab가나다");
    for (const ch of "cdefg") s = pressChar(s, ch);
    expect([...display(s)].length).toBe(7);
  });
  it("완성된 이름은 서버 규칙을 통과한다", () => {
    expect(validateTrainerName(display(type("ㅍㅣㅋㅏㅊㅜ")))?.name).toBe("피카추");
    expect(validateTrainerName(display(type("ㅍ")))).toBeNull();
  });
  it("영문은 조합 중인 한글을 먼저 확정한다", () => {
    expect(display(pressChar(type("ㅍㅣㅋ"), "A"))).toBe("핔A");
  });
});

describe("키패드", () => {
  it("숫자 줄은 모든 페이지 맨 위에 있다", () => {
    for (const page of ["ko", "upper", "lower"] as const) {
      const rows = padRows(page);
      expect(rows[0]!.map((k) => (k.kind === "char" ? k.ch : "")).join("")).toBe("1234567890");
      expect(rows.at(-1)!.length).toBe(5);
    }
    expect(padRows("ko").length).toBe(7);
  });
  it("커서는 가장자리에서 멈추고 짧은 줄은 끝 칸으로 맞춘다", () => {
    const rows = padRows("upper");
    expect(movePad({ r: 0, c: 0 }, "ArrowLeft", rows)).toEqual({ r: 0, c: 0 });
    expect(movePad({ r: 0, c: 9 }, "ArrowDown", rows)).toEqual({ r: 1, c: 7 });
    expect(movePad({ r: 3, c: 7 }, "ArrowDown", rows)).toEqual({ r: 4, c: 1 });
    expect(movePad({ r: 4, c: 1 }, "ArrowDown", rows)).toEqual({ r: 5, c: 1 });
  });
});
