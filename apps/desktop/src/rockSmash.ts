// 바위깨기 바위와 고정 위치 줍기 아이템(알프의 유적 등). 부순 바위·주운 아이템 목록은 필드 화면 메모리에만 둔다
// (부순 바위는 앱을 다시 켜면 다시 놓이고, 주운 아이템은 서버가 계정별로 기억한다). 입력 문자열·키는 다루지 않는다.
import type { Dir } from "@kant/field";
import type { TreeCell } from "./cutTree";

const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export type PickupCell = { id: string; item: string; qty: number; x: number; y: number };

/** 아직 놓인 줍기 아이템 = world.json 의 pickups 중 이미 주운 것(서버 기록·방금 주운 것)을 뺀 것. */
export function standingPickups(all: readonly PickupCell[] | undefined, taken: ReadonlySet<string>): PickupCell[] {
  return (all ?? []).filter((p) => !taken.has(p.id));
}

/** 바로 앞 칸의 줍기 아이템(없으면 null). */
export function pickupInFront(pickups: readonly PickupCell[], me: { x: number; y: number; facing: Dir }): PickupCell | null {
  const [dx, dy] = STEP[me.facing];
  return pickups.find((p) => p.x === me.x + dx && p.y === me.y + dy) ?? null;
}

export type { TreeCell as RockCell };

const ROCK_ERRORS: Record<string, string> = {
  no_badge: "작은 바위다. 아직 뱃지가 없어 부술 수 없다.",
  no_move_pokemon: "작은 바위다. 바위깨기를 쓸 수 있는 포켓몬이 있으면 부술 수 있을 것 같다.",
  battle_active: "지금은 쓸 수 없다.",
  duel_active: "지금은 쓸 수 없다.",
  trade_active: "지금은 쓸 수 없다.",
};

/** 서버 오류 코드 → 안내 문구(그 밖의 오류는 짧은 연결 안내). */
export function rockErrorText(e: unknown): string {
  return ROCK_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
}

/** 성공 대사 한 줄. */
export const rockSuccessText = (byNameKo: string): string => `${byNameKo}의 바위깨기!`;

const PICKUP_ERRORS: Record<string, string> = {
  already_taken: "이미 주운 자리다.",
  not_opened: "아직 손댈 수 없다.",
  too_far: "조금 더 가까이 가야 한다.",
  battle_active: "지금은 주울 수 없다.",
  duel_active: "지금은 주울 수 없다.",
  trade_active: "지금은 주울 수 없다.",
};

export function pickupErrorText(e: unknown): string {
  return PICKUP_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
}

/** 주운 뒤 대사 한 줄(개수가 2 이상이면 개수를 붙인다). */
export const pickupSuccessText = (nameKo: string, qty: number): string => `${nameKo}${qty > 1 ? ` ${qty}개를` : "을(를)"} 주웠다!`;
