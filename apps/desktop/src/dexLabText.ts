// 태초마을 연구소(2026-12-18): 컴퓨터 앞 연구원이 도감 세대별 현황을 알려 주고, 받을 수 있는 세대 보상이 있으면 그 자리에서 받게 한다.
// 판정·지급은 서버(GET /pokedex, POST /pokedex/reward)가 하고 앱은 문장만 만든다.
import type { DexGenReward, DexRewardStage } from "@kant/shared";
import { claimableStages } from "./dexGen";

const stageName = (s: DexRewardStage) => (s === "half" ? "절반" : "완성");

/** 받을 수 있는 (세대, 단계) 목록. 세대 순, 절반 → 완성 순. */
export function dexLabClaims(rewards: DexGenReward[] | undefined): { generation: number; stage: DexRewardStage }[] {
  return (rewards ?? []).flatMap((r) => claimableStages(r).map((stage) => ({ generation: r.generation, stage })));
}

/** 세대별 잡은 수 안내(받을 보상이 있으면 끝에 덧붙인다). 보상 정보를 못 받았으면 전체 잡은 수만 말한다. */
export function dexLabSummary(rewards: DexGenReward[] | undefined, caught: number): string {
  if (!rewards || rewards.length === 0) return `지금까지 ${caught}마리를 잡았구나. 기록은 잘 받아 적었어.`;
  const lines = rewards.map((r) => `${r.generation}세대 ${r.caught}/${r.total}마리`).join(", ");
  const claims = dexLabClaims(rewards);
  const tail = claims.length
    ? ` 어라, 받을 수 있는 보상이 있네! (${claims.map((c) => `${c.generation}세대 ${stageName(c.stage)}`).join(", ")})`
    : " 절반을 넘기면 입력 횟수, 전부 채우면 입력 횟수와 하이퍼볼을 보상으로 줄게. 환상의 포켓몬은 빼고 센다.";
  return `네 도감을 확인했어. ${lines}를 잡았구나.${tail}`;
}

export const DEX_LAB_ERROR = "지금은 기록을 확인할 수 없어. 잠시 뒤에 다시 와 줘.";
