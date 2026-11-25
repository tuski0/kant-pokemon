// 친구 상자 대신 열어 주기(2026-11-25): 친구 창의 몬스터볼을 누르면 내 입력 1,000회로 그 친구의 상자를 열어 준다.
// 보상은 상자 주인이 받는다. 여기는 문구만 모았다(서버 규칙은 서버 box-open.ts 의 openBoxFor).
import { withObjectParticle, withSubjectParticle } from "./josa";

type GiftReward = {
  kind: string;
  creature?: { nameKo: string };
  cd?: { nameKo: string };
};

/** 친구 창 몬스터볼 아래에 잠깐 보이는 짧은 오류 문구(서버·Rust 오류 코드 → 문구). */
const GIFT_ERROR_SHORT: Record<string, string> = {
  not_enough_input: "입력 부족",
  target_no_box: "이미 열림",
  invalid_target: "열 수 없음",
  network: "연결 실패",
  session_invalid: "다시 로그인",
};

export function giftErrorShort(code: unknown): string {
  return GIFT_ERROR_SHORT[String(code)] ?? "열 수 없음";
}

/** 대신 열어 준 사람에게: 친구가 받은 것을 한 줄로. */
export function giftDoneShort(reward: GiftReward): string {
  if (reward.kind === "creature" && reward.creature) return `${withSubjectParticle(reward.creature.nameKo)} 나왔다!`;
  return "알이 나왔다!";
}

/** 상자 주인에게: 누가 열어 줬고 무엇을 얻었는지(토스트 줄들). */
export function giftToastLines(ev: { byName: string; reward: GiftReward }): string[] {
  const who = ev.byName || "친구";
  const lines = [`${who}님이 내 상자를 열어 줬다!`];
  if (ev.reward.kind === "creature" && ev.reward.creature) lines.push(`${withObjectParticle(ev.reward.creature.nameKo)} 얻었다!`);
  else lines.push("전설·환상 포켓몬의 알을 얻었다!");
  if (ev.reward.cd) lines.push(`기술머신 CD 「${ev.reward.cd.nameKo}」도 얻었다!`);
  return lines;
}
