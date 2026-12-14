// 이스터에그 ⑤ 희귀 아이템볼: 서버가 구간에 들어설 때 3% 로 내게만 하나 내려 준다. 앱은 받은 볼(id·칸)만 메모리에 두고,
// 내용은 줍기 전에는 모른다. 구간을 나가면 지운다. 입력 문자열·키는 다루지 않는다.
import type { RareBall, RareBallPickResponse } from "@kant/shared";
import { withObjectParticle } from "./josa";
import type { PickupCell } from "./rockSmash";

/** 줍기 아이템 칸 규칙(그림·막기·바라보고 A)을 그대로 쓰려고 볼을 PickupCell 로 바꾼다. id 는 `rare:` 로 구분한다. */
export const RARE_PREFIX = "rare:";
export const rareCell = (b: RareBall | null): PickupCell[] => (b ? [{ id: `${RARE_PREFIX}${b.id}`, item: "rare-ball", qty: 1, x: b.x, y: b.y }] : []);
export const isRareCell = (p: { id: string }): boolean => p.id.startsWith(RARE_PREFIX);
export const rareIdOf = (p: { id: string }): string => p.id.slice(RARE_PREFIX.length);

/** 바깥·동굴 구간(실내 제외)의 id. 그 밖이면 null. */
export function outdoorMapId(maps: readonly { id: string; indoor?: boolean; x: number; y: number; w: number; h: number }[], x: number, y: number): string | null {
  return maps.find((m) => !m.indoor && x >= m.x && x < m.x + m.w && y >= m.y && y < m.y + m.h)?.id ?? null;
}

export const rarePickText = (v: Pick<RareBallPickResponse, "nameKo">): string => `${withObjectParticle(v.nameKo)} 주웠다!`;

const ERRORS: Record<string, string> = {
  too_far: "조금 더 가까이 가야 한다.",
  gone: "아이템볼이 사라졌다.",
  not_found: "아이템볼이 사라졌다.",
  battle_active: "지금은 주울 수 없다.",
  duel_active: "지금은 주울 수 없다.",
  trade_active: "지금은 주울 수 없다.",
};
export const rareErrorText = (e: unknown): string => ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
