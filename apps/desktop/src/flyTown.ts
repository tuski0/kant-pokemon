import { type Pick, getRegion } from "@kant/shared";

/** 서버 공중날기 도착지 id(월드 지도 구간 id 와 같다). 광장 = plaza, 1세대 지역 = tc-town. */
export type FlyTownId = "plaza" | "tc-town";

/** 타운맵에서 고른 지역 → 서버 마을 id. 아직 열리지 않은 지역(1세대 밖)은 null(버튼 없음). */
export function flyTownOf(pick: Pick): FlyTownId | null {
  if (pick === "plaza") return "plaza";
  return getRegion(pick).generation === 1 ? "tc-town" : null;
}

export const FLY_HERE_TEXT = "이미 여기에 있다.";
export const FLY_INDOOR_TEXT = "건물 안에서는 쓸 수 없다.";

/** 서버 오류 코드 → 안내 문구. */
const FLY_ERRORS: Record<string, string> = {
  already_here: FLY_HERE_TEXT,
  no_badge: "뱃지가 없어 쓸 수 없다. 체육관 관장을 이기자.",
  no_fly_pokemon: "공중날기를 쓸 수 있는 포켓몬이 파티에 없다.",
  not_visited: "아직 가 본 적 없는 곳이다.",
  battle_active: "전투 중에는 쓸 수 없다.",
  duel_active: "대전·교환 중에는 쓸 수 없다.",
  trade_active: "대전·교환 중에는 쓸 수 없다.",
  town_not_found: "그곳으로는 갈 수 없다.",
  invalid_town: "그곳으로는 갈 수 없다.",
};
export function flyErrorText(e: unknown): string {
  return FLY_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
}

/** 필드에 보내는 `kant:fly` 이벤트의 내용. */
export interface FlyDetail {
  x: number;
  y: number;
  nameKo: string;
  byNameKo: string;
}

/** 도착 대사 한 줄. */
export const flyArriveText = (d: Pick2): string => `${d.byNameKo}의 공중날기! ${d.nameKo}에 도착했다.`;
type Pick2 = { nameKo: string; byNameKo: string };
