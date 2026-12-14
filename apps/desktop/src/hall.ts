// 명예의 전당(챔피언로드 4단계): 장면 대사와 목록 표시용 순수 함수.
import { spriteKey, type HallEntry, type HallMember } from "@kant/shared";

const KST_MS = 9 * 3600 * 1000;

/** 우승한 날(KST) "2026.12.14" */
export function hallDate(ms: number): string {
  const d = new Date(ms + KST_MS);
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** 파티 한 마리 줄: "플라이곤 Lv.90" (이로치면 ★) */
export const hallMemberLabel = (m: HallMember): string => `${m.nameKo}${m.shiny ? "★" : ""} Lv.${m.level}`;

/** 서버 주소 뒤에 붙는 큰 그림 경로(이로치는 /sprites/shiny) */
export const hallArt = (m: HallMember): string => `${m.shiny ? "/sprites/shiny" : "/sprites"}/${spriteKey(m.speciesId, m.form)}.png`;

export type HallStep = { art: string | null; caption?: string; text: string };

/** 전당 장면의 대사 순서: 소개 → 파티 한 마리씩 → 기록 완료 → (첫 우승이면) 보상 안내. */
export function hallSteps(entry: HallEntry): HallStep[] {
  const steps: HallStep[] = [{ art: null, text: "축하한다! 포켓몬리그를 제패했다! 함께 싸운 포켓몬들을 명예의 전당에 기록한다." }];
  for (const m of entry.party) steps.push({ art: hallArt(m), caption: hallMemberLabel(m), text: `${m.nameKo}${m.shiny ? "(이로치)" : ""} · Lv.${m.level}` });
  steps.push({ art: null, text: `${entry.name}와(과) 포켓몬들이 명예의 전당에 기록되었다!` });
  if (entry.reward) {
    const items = entry.reward.items.map((i) => `${i.nameKo} ${i.qty}개`).join(", ");
    steps.push({ art: null, text: `첫 우승 보상으로 입력 ${entry.reward.input.toLocaleString("ko-KR")}회${items ? `와 ${items}` : ""}를 받았다!` });
  }
  return steps;
}

/** 기록판 위 화면 글: 이름·날짜와 파티 줄 */
export function hallDetail(e: HallEntry): string {
  return `${e.name}${e.redBeaten ? " ✦레드를 이긴 트레이너" : ""} · ${hallDate(e.clearedAtMs)}\n${e.party.map(hallMemberLabel).join(" / ") || "(파티 기록 없음)"}`;
}
