import type { DexEntry, DexGenReward, DexRewardResponse, DexRewardStage } from "@kant/shared";

/** 세대별 마지막 전국도감 번호(1세대 #1~151, 2세대 #152~251, …). */
export const GEN_LAST = [151, 251, 386, 493, 649];

/** 도감 번호의 세대(1~5). 범위 밖이면 0. */
export function genOf(id: number): number {
  if (id < 1) return 0;
  const i = GEN_LAST.findIndex((last) => id <= last);
  return i + 1;
}

/** 탭: 0 = 전체, 1~N = N세대. N 은 도감 항목에 들어 있는 가장 높은 세대(= 열린 세대). */
export function genTabs(entries: DexEntry[]): number[] {
  const max = entries.reduce((m, e) => Math.max(m, genOf(e.id)), 0);
  return Array.from({ length: max + 1 }, (_, i) => i);
}

/** 탭(0 = 전체)에 맞는 항목만 거른다. */
export function filterGen(entries: DexEntry[], tab: number): DexEntry[] {
  return tab === 0 ? entries : entries.filter((e) => genOf(e.id) === tab);
}

/** 항목들의 본 수·잡은 수·이로치로 잡은 수·전체 수. 본 수는 잡은 것도 포함한다. */
export function countGen(entries: DexEntry[]) {
  let seen = 0, caught = 0, shinyCaught = 0;
  for (const e of entries) {
    if (e.status !== "unseen") seen++;
    if (e.status === "caught") caught++;
    if (e.shinyCaught) shinyCaught++;
  }
  return { seen, caught, shinyCaught, total: entries.length };
}

/** 다음/이전 탭(끝에서 반대쪽 끝으로 돌아간다). */
export function cycleTab(tab: number, count: number, dir: 1 | -1): number {
  return (tab + dir + count) % count;
}

export const tabLabel = (tab: number) => (tab === 0 ? "전체" : `${tab}세대`);

/** 세대 탭(1~N)의 보상 상태. 전체 탭(0)이거나 서버가 안 보냈으면 null. */
export function rewardOfTab(rewards: DexGenReward[] | undefined, tab: number): DexGenReward | null {
  return tab === 0 ? null : (rewards ?? []).find((r) => r.generation === tab) ?? null;
}

/** 지금 받을 수 있는 단계들(절반 → 완성 순). */
export function claimableStages(r: DexGenReward | null): DexRewardStage[] {
  if (!r) return [];
  const out: DexRewardStage[] = [];
  if (r.half.claimable) out.push("half");
  if (r.full.claimable) out.push("full");
  return out;
}

/** 받을 수 있는 보상이 어느 세대에든 하나라도 있는가(홈 도감 버튼의 작은 점). */
export function hasClaimable(rewards: DexGenReward[] | undefined): boolean {
  return (rewards ?? []).some((r) => claimableStages(r).length > 0);
}

/** 목록 화면에 보이는 줄 수(◀▶ 로 한 번에 옮길 칸 수). 크기를 못 재면(0) fallback. */
export function visibleRows(listHeight: number, rowHeight: number, gap: number, fallback = 10): number {
  if (!(listHeight > 0) || !(rowHeight > 0)) return fallback;
  return Math.max(1, Math.floor((listHeight + gap) / (rowHeight + gap)));
}

/** 받은 뒤 안내 문장. */
export function rewardNotice(r: DexRewardResponse): string {
  const name = r.stage === "half" ? "절반" : "완성";
  const parts = [`입력 ${r.input.toLocaleString("ko-KR")}회`, ...r.items.map((i) => `${i.nameKo} ${i.qty}개`)];
  return `${r.generation}세대 ${name} 보상: ${parts.join(", ")}을(를) 받았다!`;
}
