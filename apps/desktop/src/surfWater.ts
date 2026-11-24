// 파도타기: 물가를 바라보고 A 로 올라타고, 물 위를 걷다가 땅을 밟으면 내린다.
// 조건(뱃지·파티의 파도타기)과 올라탄 위치는 서버가 확인하고, 앱은 자기 걷기(물 칸 통과)만 정한다.
import type { Dir } from "@kant/field";

const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export const isWaterCell = (collision: readonly string[], x: number, y: number): boolean => collision[y]?.[x] === "~";

/** 바로 앞 칸이 물이면 그 칸(없으면 null). */
export function waterInFront(collision: readonly string[], me: { x: number; y: number; facing: Dir }): { x: number; y: number } | null {
  const [dx, dy] = STEP[me.facing];
  const x = me.x + dx;
  const y = me.y + dy;
  return isWaterCell(collision, x, y) ? { x, y } : null;
}

const SURF_ERRORS: Record<string, string> = {
  no_badge: "바다가 펼쳐져 있다. 아직 뱃지가 없어 건널 수 없다.",
  no_move_pokemon: "바다가 펼쳐져 있다. 파도타기를 쓸 수 있는 포켓몬이 있으면 건널 수 있을 것 같다.",
  battle_active: "지금은 쓸 수 없다.",
  duel_active: "지금은 쓸 수 없다.",
  trade_active: "지금은 쓸 수 없다.",
  no_position: "잠시 뒤에 다시 해 보자.",
  too_far: "잠시 뒤에 다시 해 보자.",
};

/** 서버 오류 코드 → 안내 문구(그 밖의 오류는 짧은 연결 안내). */
export function surfErrorText(e: unknown): string {
  return SURF_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
}

/** 올라탈 때 대사 한 줄. */
export const surfSuccessText = (byNameKo: string): string => `${byNameKo}의 파도타기!`;

/** 도착한 칸이 물이 아니면 내린다. */
export const dismounts = (collision: readonly string[], x: number, y: number): boolean => !isWaterCell(collision, x, y);

const FISH_ERRORS: Record<string, string> = {
  no_rod: "낚싯대가 없다.",
  nothing_here: "여기서는 아무것도 낚이지 않을 것 같다.",
  not_water: "물가를 바라보고 있어야 한다.",
  too_far: "잠시 뒤에 다시 해 보자.",
  no_position: "잠시 뒤에 다시 해 보자.",
  surfing: "파도타기 중에는 낚시를 할 수 없다.",
  battle_active: "지금은 쓸 수 없다.",
  duel_active: "지금은 쓸 수 없다.",
  trade_active: "지금은 쓸 수 없다.",
  too_soon: "조금 있다가 다시 해 보자.",
};

/** 낚시 서버 오류 코드 → 안내 문구. */
export function fishErrorText(e: unknown): string {
  return FISH_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
}
