import { TRAINER_NAME_MAX_HANGUL, TRAINER_NAME_MAX_LENGTH } from "@kant/shared";

/** 이름 입력용 한글 조합기와 미니 키패드 배치. 순수 함수라 테스트한다. */
const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
const JONG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];

export const isConsonant = (c: string) => CHO.includes(c);
export const isVowel = (c: string) => JUNG.includes(c);

/** 완성된 글자 + 지금 조합 중인 글자(초성·중성·종성). 없는 것은 "". */
export interface Composer {
  text: string;
  cho: string;
  jung: string;
  jong: string;
}
export const emptyComposer: Composer = { text: "", cho: "", jung: "", jong: "" };

function syllable(cho: string, jung: string, jong: string): string {
  if (!jung) return cho;
  return String.fromCharCode(0xac00 + (CHO.indexOf(cho) * 21 + JUNG.indexOf(jung)) * 28 + JONG.indexOf(jong));
}
const composing = (s: Composer) => (s.cho ? syllable(s.cho, s.jung, s.jong) : "");

/** 화면에 보이는 이름(조합 중인 글자 포함). */
export function display(s: Composer): string {
  return s.text + composing(s);
}

/** 조합 중인 글자를 확정한다. */
function commit(s: Composer): Composer {
  return { text: display(s), cho: "", jung: "", jong: "" };
}

export function fits(name: string): boolean {
  const chars = [...name];
  if (chars.length > TRAINER_NAME_MAX_LENGTH) return false;
  return chars.filter((c) => /[가-힣ㄱ-ㅣ]/.test(c)).length <= TRAINER_NAME_MAX_HANGUL;
}

const accept = (before: Composer, after: Composer) => (fits(display(after)) ? after : before);

/** 자음·모음 키. 규칙: 모음은 초성 뒤에만, 받침이 될 수 있는 자음이면 받침, 받침 뒤 모음은 받침을 다음 글자로 넘긴다. */
export function pressJamo(s: Composer, j: string): Composer {
  if (isConsonant(j)) {
    if (!s.cho) return accept(s, { ...s, cho: j });
    if (!s.jung) return accept(s, { ...commit(s), cho: j });
    if (!s.jong && JONG.includes(j)) return accept(s, { ...s, jong: j });
    return accept(s, { ...commit(s), cho: j });
  }
  if (!isVowel(j) || !s.cho) return s;
  if (!s.jung) return { ...s, jung: j };
  if (s.jong) {
    const moved = { text: s.text + syllable(s.cho, s.jung, ""), cho: s.jong, jung: j, jong: "" };
    return accept(s, moved);
  }
  return s;
}

/** 영문·숫자 키. */
export function pressChar(s: Composer, ch: string): Composer {
  return accept(s, { ...commit(s), text: commit(s).text + ch });
}

export function backspace(s: Composer): Composer {
  if (s.jong) return { ...s, jong: "" };
  if (s.jung) return { ...s, jung: "" };
  if (s.cho) return { ...s, cho: "" };
  return { ...s, text: [...s.text].slice(0, -1).join("") };
}

export type PadPage = "ko" | "upper" | "lower";
export const PAD_PAGES: { id: PadPage; label: string }[] = [
  { id: "ko", label: "한글" },
  { id: "upper", label: "ABC" },
  { id: "lower", label: "abc" },
];
export const PAD_COLS = 8;

function chunk(list: string[], n: number): string[][] {
  const rows: string[][] = [];
  for (let i = 0; i < list.length; i += n) rows.push(list.slice(i, i + n));
  return rows;
}

export type PadKey =
  | { kind: "char"; ch: string }
  | { kind: "page"; page: PadPage; label: string }
  | { kind: "back"; label: string }
  | { kind: "end"; label: string };

/** 현재 페이지의 키패드(맨 위 숫자 줄 + 글자 줄들 + 맨 아래 조작 줄). */
export function padRows(page: PadPage): PadKey[][] {
  const chars =
    page === "ko"
      ? [...CHO, ...JUNG]
      : page === "upper"
        ? [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"]
        : [..."abcdefghijklmnopqrstuvwxyz"];
  const toKeys = (list: string[]): PadKey[] => list.map((ch) => ({ kind: "char" as const, ch }));
  // 숫자는 페이지와 상관없이 맨 위 한 줄에 항상 있다.
  const rows: PadKey[][] = [toKeys([..."1234567890"]), ...chunk(chars, PAD_COLS).map(toKeys)];
  const controls: PadKey[] = [
    ...PAD_PAGES.map((p) => ({ kind: "page" as const, page: p.id, label: p.label })),
    { kind: "back", label: "지움" },
    { kind: "end", label: "끝" },
  ];
  return [...rows, controls];
}

/** 커서 이동. 가장자리에서는 멈추고, 줄 길이가 다르면 끝 칸으로 맞춘다. */
export function movePad(cur: { r: number; c: number }, key: string, rows: PadKey[][]): { r: number; c: number } {
  let { r, c } = cur;
  if (key === "ArrowLeft") c = Math.max(0, c - 1);
  else if (key === "ArrowRight") c = Math.min(rows[r]!.length - 1, c + 1);
  else if (key === "ArrowUp") r = Math.max(0, r - 1);
  else if (key === "ArrowDown") r = Math.min(rows.length - 1, r + 1);
  return { r, c: Math.min(c, rows[r]!.length - 1) };
}
