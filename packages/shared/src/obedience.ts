// 말 안 듣기(교환받은 포켓몬이 뱃지 수에 따른 레벨 한도를 넘을 때). 야생·트레이너 전투에서만 쓴다(플레이어 대전은 제외).

/** 뱃지 0~4개일 때의 레벨 한도. 5개 이상은 제한 없음. */
export const OBEDIENCE_CAP_BY_BADGES = [20, 30, 40, 50, 70] as const;

export type DisobeyKind = "nap" | "loaf" | "ignore" | "hurt";
export const DISOBEY_KINDS: readonly DisobeyKind[] = ["nap", "loaf", "ignore", "hurt"];

/** 뱃지 수에 따른 레벨 한도. null 이면 제한 없음. */
export function obedienceCap(badges: number): number | null {
  const n = Math.max(0, Math.floor(badges));
  return n >= OBEDIENCE_CAP_BY_BADGES.length ? null : OBEDIENCE_CAP_BY_BADGES[n]!;
}

/** 이번 명령을 무시하는가. 말을 들을 확률 = 한도 / (레벨 + 한도). 한도 이하이거나 제한 없음(null)이면 항상 순종. */
export function disobeys(level: number, cap: number | null, rng: { int(n: number): number }): boolean {
  if (cap === null || level <= cap) return false;
  return rng.int(level + cap) >= cap;
}

/** 무시할 때 일어나는 일 네 가지 중 하나(같은 확률). */
export function pickDisobeyKind(rng: { int(n: number): number }): DisobeyKind {
  return DISOBEY_KINDS[rng.int(DISOBEY_KINDS.length)]!;
}
