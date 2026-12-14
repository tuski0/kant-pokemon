// 이스터에그 ④ 보물찾기: 단서 칸을 바라보고 A. 어느 칸이 차례인지·보상 판정은 모두 서버가 한다(treasure_search). 앱은 바라보는 칸을 찾고 문장만 보여 준다.
import { TREASURE_CLUES, TREASURE_SPOTS, TREASURE_STEPS, type TreasureSearchResponse } from "@kant/shared";
import type { Dir } from "@kant/field";

const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

type MapPos = { id: string; x: number; y: number };

/** 조사 칸의 월드 칸 좌표 목록(지도를 못 찾으면 null). */
export function treasureCells(maps: readonly MapPos[] | undefined): ({ x: number; y: number } | null)[] {
  return TREASURE_SPOTS.map((s) => {
    const m = maps?.find((mm) => mm.id === s.map);
    return m ? { x: m.x + s.x, y: m.y + s.y } : null;
  });
}

/** 바로 앞 칸이 조사 칸이면 그 번호(0~6), 아니면 null. */
export function treasureInFront(maps: readonly MapPos[] | undefined, me: { x: number; y: number; facing: Dir }): number | null {
  const [dx, dy] = STEP[me.facing];
  const i = treasureCells(maps).findIndex((c) => c && c.x === me.x + dx && c.y === me.y + dy);
  return i < 0 ? null : i;
}

/** 조사 결과 → 보여 줄 말(nothing 은 null: 아무 반응 없음). */
export function treasureText(r: Pick<TreasureSearchResponse, "status" | "spot" | "reward">): string | null {
  if (r.status === "nothing") return null;
  if (r.status === "again") return r.spot === TREASURE_STEPS - 1 ? "상자가 있던 자리다. 보물은 이미 찾았다." : TREASURE_CLUES[r.spot] ?? null;
  const clue = TREASURE_CLUES[r.spot] ?? "";
  return r.reward ? `${clue} 뮤${r.reward.mew.shiny ? "(이로치!)" : ""} Lv.${r.reward.mew.level}와 알을 받았다! (알은 가방에서 부화시킬 수 있다. 반짝이는 무언가가 태어날 것 같다.)` : clue;
}

const ERRORS: Record<string, string> = {
  too_far: "조금 더 가까이 가야 한다.",
  battle_active: "지금은 살펴볼 수 없다.",
  duel_active: "지금은 살펴볼 수 없다.",
  trade_active: "지금은 살펴볼 수 없다.",
};
export const treasureError = (e: unknown): string => ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";

/** 가방 '보물 지도' 줄: 찾은 단서마다 한 줄(1 = 표지판 단서 …). */
export function treasureMapEntries(progress: number): { id: string; nameKo: string; desc: string }[] {
  const n = Math.min(progress, TREASURE_STEPS - 1);
  return Array.from({ length: n }, (_, i) => ({ id: `treasure-map-${i + 1}`, nameKo: `보물 지도 단서 ${i + 1}`, desc: TREASURE_CLUES[i]! }));
}
