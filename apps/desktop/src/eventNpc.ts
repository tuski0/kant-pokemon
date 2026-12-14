// 이스터에그 ① 크리스마스·새해(2026-12-14): 기간에만 광장에 서는 이벤트 NPC 와 연출 종류를 정하는 순수 도우미.
// 기간 판정은 서버 시각(KST, shared eventAt)이고, 선물은 서버가 계정당 해마다 한 번 준다(event_gift). 앱은 말만 보여 준다.
import { EVENT_NPC_LOCAL, type EventGiftResponse, type EventKind } from "@kant/shared";
import type { FieldTrainer } from "./fieldTrainers";
import type { OverlayKind, WeatherKind } from "./weather";

/** 이벤트 NPC 말 걸기 id 접두사(필드 말 거는 사람 `npc-` 규칙을 따른다 → 싸움 판정에서 빠지고 길을 막는다). */
export const EVENT_NPC_ID = "npc-event";
export const isEventNpc = (t: Pick<FieldTrainer, "id">): boolean => t.id === EVENT_NPC_ID;

/** 산타 = 노인(guide) 시트(원작 자료에 산타 그림이 없어 가장 가까운 흰 수염 할아버지), 새해 인사 = 미녀(beauty) 시트. 둘 다 이미 내보내는 시트다. */
const LOOKS: Record<EventKind, { sheet: string; nameKo: string; line: string }> = {
  christmas: { sheet: "guide", nameKo: "산타", line: "메리 크리스마스! 올해도 열심히 걸었구나. 선물을 가져왔단다." },
  newyear: { sheet: "beauty", nameKo: "새해 인사", line: "새해 복 많이 받으렴! 올해도 즐거운 모험이 되길." },
};

/** 지금 이벤트의 광장 NPC(없으면 null). plaza = world.json 의 광장 지도 왼쪽 위 월드 칸. */
export function eventNpcFor(event: EventKind | null, plaza: { x: number; y: number } | null): FieldTrainer | null {
  if (!event || !plaza) return null;
  const look = LOOKS[event];
  return { id: EVENT_NPC_ID, x: plaza.x + EVENT_NPC_LOCAL.x, y: plaza.y + EVENT_NPC_LOCAL.y, dir: "down", sheet: look.sheet, nameKo: look.nameKo, line: look.line, afterLine: look.line };
}

/** 선물 응답 → 보여 줄 말. 이미 받았으면 인사만. */
export function eventGiftText(event: EventKind, r: Pick<EventGiftResponse, "already" | "input" | "nameKo" | "qty">): string {
  const hello = LOOKS[event].line.split("! ")[0] + "!";
  if (r.already) return event === "christmas" ? `${hello} 선물은 벌써 줬지. 따뜻한 연말 보내렴.` : `${hello} 선물은 이미 줬단다. 올 한 해 건강하렴.`;
  const parts: string[] = [];
  if (r.input) parts.push(`입력 ${r.input.toLocaleString("en-US")}회`);
  if (r.nameKo && r.qty) parts.push(`${r.nameKo} ${r.qty}개`);
  return `${LOOKS[event].line} ${parts.join(", ")} 받았다!`;
}

const GIFT_ERRORS: Record<string, string> = {
  no_event: "이벤트 기간이 끝났다.",
  too_far: "조금 더 가까이 와 보렴.",
  battle_active: "지금은 받을 수 없다.",
  duel_active: "지금은 받을 수 없다.",
  trade_active: "지금은 받을 수 없다.",
};
export const eventGiftError = (e: unknown): string => GIFT_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";

/** 그 자리의 날씨 덧씌움: 크리스마스 기간 광장은 눈, 새해 당일 광장은 불꽃, 그 밖엔 지도 `weather:` 줄 그대로. 건물·동굴 안(indoor)은 호출하는 쪽이 이미 걸러 낸다. */
export function effectiveWeather(areaId: string | undefined, mapWeather: WeatherKind | undefined, event: EventKind | null): OverlayKind | null {
  if (areaId === "plaza") {
    if (event === "christmas") return "snow";
    if (event === "newyear") return "fireworks";
  }
  return mapWeather ?? null;
}
