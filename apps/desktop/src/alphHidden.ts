// 알프 숨은 아이템 방(퍼즐 방 벽 글씨 힌트로 열린다) 화면 쪽 순수 도우미. 서버가 조건을 확인하고, 여기서는 문장과 칸 계산만 한다.
import { ALPH_HIDDEN, type AlphHiddenOpenResponse, type AlphPuzzleId } from "@kant/shared";

/** 이 방의 몬스터볼 칸(items.cells 번호) 중 이미 주운 것 */
export function pickedBallIndexes(puzzle: AlphPuzzleId, taken: ReadonlySet<string>): number[] {
  return ALPH_HIDDEN[puzzle].pickups.flatMap((p, i) => (taken.has(p.id) ? [i] : []));
}

/** 벽 글씨 판을 읽고 묻는 대사(퍼즐을 푼 뒤) */
export const hiddenAskText = (puzzle: AlphPuzzleId): string =>
  `벽에 새겨진 문자를 읽어 보니 "${ALPH_HIDDEN[puzzle].hint}" 라는 뜻 같다. ${ALPH_HIDDEN[puzzle].question}`;

/** 열렸을 때 대사 */
export function hiddenOpenedText(r: AlphHiddenOpenResponse): string {
  if (r.used === "escape-rope") return "동굴탈출로프를 사용했다! 벽이 와르르 무너지며 안쪽으로 길이 열렸다...";
  if (r.used === "flash") return `${r.byNameKo ?? "포켓몬"}의 플래시! 빛이 벽의 틈을 비추자 벽이 무너지며 안쪽으로 길이 열렸다...`;
  if (r.used === "hooh-party") return "파티의 칠색조가 벽 글씨에 응하듯 날개를 펼쳤다! 벽이 와르르 무너지며 안쪽으로 길이 열렸다...";
  if (r.used === "water-stone") return "물의돌을 벽에 대자 물빛이 번지며 벽이 무너졌다! 안쪽으로 길이 열렸다...";
  return "벽은 이미 무너져 안쪽으로 길이 열려 있다.";
}

const HIDDEN_ERRORS: Record<string, string> = {
  no_rope: "동굴탈출로프를 가지고 있지 않다.",
  no_flash_pokemon: "플래시를 쓸 수 있는 포켓몬이 파티에 없다.",
  no_hooh_pokemon: "파티에 칠색조가 없다.",
  no_water_stone: "물의돌을 가지고 있지 않다.",
  not_solved: "아무 일도 일어나지 않았다.",
  battle_active: "지금은 쓸 수 없다.",
  duel_active: "지금은 쓸 수 없다.",
  trade_active: "지금은 쓸 수 없다.",
};

export function hiddenErrorText(e: unknown): string {
  return HIDDEN_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
}
