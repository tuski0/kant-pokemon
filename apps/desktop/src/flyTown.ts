import type { FlyTownId } from "@kant/shared";

export type { FlyTownId };

/** 공중날기로 갈 수 있는 마을(서버 FLY_TOWNS 와 같다). id 는 그 마을 지도 파일 id 와 같아서 타운맵이 그 구간을 보고 있으면 바로 날 수 있다. */
export const FLY_TOWNS: { id: FlyTownId; nameKo: string }[] = [
  { id: "plaza", nameKo: "광장" },
  { id: "tc-town", nameKo: "태초마을" },
  { id: "jh-town", nameKo: "도라지시티" },
  { id: "jh-goldenrod", nameKo: "금빛시티" },
  { id: "indigo-plateau", nameKo: "석영고원" },
];

/** 지도 id 가 공중날기 마을이면 그 마을, 아니면 null. */
export const flyTownOfMap = (mapId: string): { id: FlyTownId; nameKo: string } | null => FLY_TOWNS.find((t) => t.id === mapId) ?? null;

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
