/** 기술 고르기 화면(2×2 격자)의 순수 계산. */

export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

/** 2×2 격자에서 방향키로 옮긴 칸. n 은 기술 수(1~4). 빈 칸이나 격자 밖으로는 가지 않고 그대로 둔다. */
export function moveGridNext(sel: number, key: ArrowKey, n: number): number {
  let t = sel;
  if (key === "ArrowLeft") t = sel % 2 === 1 ? sel - 1 : sel;
  else if (key === "ArrowRight") t = sel % 2 === 0 ? sel + 1 : sel;
  else if (key === "ArrowUp") t = sel - 2;
  else t = sel + 2;
  return t >= 0 && t < n ? t : sel;
}

const CLS_KO = { physical: "물리", special: "특수", status: "변화" } as const;

export const clsKo = (cls: "physical" | "special" | "status") => CLS_KO[cls];
/** 위력·명중 표시. 없으면(변화기 등) "-". */
export const statText = (v: number | null | undefined) => (v === null || v === undefined ? "-" : String(v));
