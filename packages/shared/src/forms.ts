// 모양(폼)이 여럿인 종. 지금은 안농(유니온)만: 글자 a~z 와 !(exclamation)·?(question).
// 모양은 그림만 바꾼다(능력치·타입·도감 칸은 같다). 그림 파일 이름은 "<종 번호>-<모양>"(PokéAPI 와 같은 이름)이다.

export const UNOWN_SPECIES_ID = 201;
export const UNOWN_FORMS = [..."abcdefghijklmnopqrstuvwxyz", "exclamation", "question"] as const;
export type UnownForm = (typeof UNOWN_FORMS)[number];

/** 이 종에 쓸 수 있는 모양인가(안농 + 목록의 글자만). */
export function isValidForm(speciesId: number, form: string): boolean {
  return speciesId === UNOWN_SPECIES_ID && (UNOWN_FORMS as readonly string[]).includes(form);
}

/** 그림 파일 이름 앞부분: 모양이 있으면 "201-b", 없으면 "201". 안 맞는 모양은 무시한다. */
export function spriteKey(speciesId: number, form?: string | null): string {
  return form && isValidForm(speciesId, form) ? `${speciesId}-${form}` : String(speciesId);
}

/** 화면에 붙이는 글자 표시: a -> "A", exclamation -> "!", question -> "?" */
export function formLabel(form?: string | null): string {
  if (!form) return "";
  if (form === "exclamation") return "!";
  if (form === "question") return "?";
  return form.toUpperCase();
}

/** 안농 모양 범위(a 부터 j 까지처럼 양 끝 포함). 퍼즐 방마다 나오는 글자가 다르다. */
export function unownRange(from: UnownForm, to: UnownForm): UnownForm[] {
  const i = UNOWN_FORMS.indexOf(from);
  const j = UNOWN_FORMS.indexOf(to);
  return UNOWN_FORMS.slice(Math.min(i, j), Math.max(i, j) + 1);
}
