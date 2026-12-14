import { cdMoveIdOf, HM_ITEMS, SHOP_ITEMS, type TrainerRewardEvent, type WildBattleView } from "@kant/shared";
import { withObjectParticle, withSubjectParticle, withTopicParticle } from "./josa";

/** 뱃지 id → 이름(지금 구현된 뱃지만). 설정 화면 뱃지 줄(BadgeRow)도 이 표를 쓴다. */
export const BADGE_NAMES: Record<string, string> = { boulder: "회색배지", zephyr: "제퍼배지", plain: "플레인배지" };

/** 트레이너 전투를 시작했을 때의 첫 문장 */
export const trainerIntro = (nameKo: string): string => `${withSubjectParticle(nameKo)} 승부를 걸어왔다!`;

/** 상대 트레이너가 다음 포켓몬을 내보낼 때의 문장 */
export const foeSendOutText = (trainerNameKo: string, creatureNameKo: string): string => `${withTopicParticle(trainerNameKo)} ${withObjectParticle(creatureNameKo)} 내보냈다!`;

/** 메인 메뉴: 트레이너 전투에서는 도망이 없다. */
export const mainMenuItems = (view: Pick<WildBattleView, "trainer">): string[] => (view.trainer ? ["싸운다", "가방", "포켓몬"] : ["싸운다", "가방", "포켓몬", "도망"]);

const itemName = (id: string, nameKo?: string): string =>
  cdMoveIdOf(id) !== null ? `기술머신 CD ${nameKo ?? "?"}` : (HM_ITEMS.find((i) => i.id === id)?.nameKo ?? SHOP_ITEMS.find((i) => i.id === id)?.nameKo ?? id);

/** 관장 승리 보상 팝업의 줄들(A 로 한 줄씩 넘긴다). */
export function rewardLines(ev: Pick<TrainerRewardEvent, "badge" | "input" | "items">): string[] {
  const out: string[] = [];
  if (ev.badge) out.push(`${withObjectParticle(BADGE_NAMES[ev.badge] ?? "뱃지")} 받았다!`);
  if (ev.input) out.push(`입력 ${ev.input.toLocaleString("en-US")}회를 받았다!`);
  for (const it of ev.items ?? []) out.push(`${withObjectParticle(itemName(it.item, it.nameKo))} 받았다!${it.qty > 1 ? ` (${it.qty}개)` : ""}`);
  return out;
}
