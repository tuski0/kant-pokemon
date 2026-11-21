import type { EvolutionOption } from "@kant/shared";

/** 전투가 끝난 뒤 자동으로 묻는 진화: 레벨 조건만(물건 필요·교환 진화는 묻지 않는다), 지금 할 수 있는 것만. */
export function levelEvolutionOptions(options: EvolutionOption[] | undefined): EvolutionOption[] {
  return (options ?? []).filter((o) => o.ready && o.kind === "level" && o.item === null);
}

export interface EvoTarget<C> {
  creature: C;
  options: EvolutionOption[];
}

/**
 * 이번 전투에서 레벨이 오른 파티 포켓몬 중, 기절하지 않았고 레벨 진화가 가능한 것을 파티 순서대로 고른다.
 * party 는 파티 순서의 개체 목록, evos 는 개체 id → 진화 경로.
 */
export function pickEvolutionTargets<C extends { id: string; hp?: number }>(
  levelUpIds: Iterable<string>,
  party: C[],
  evos: Record<string, EvolutionOption[]>,
): EvoTarget<C>[] {
  const ups = new Set(levelUpIds);
  const out: EvoTarget<C>[] = [];
  for (const c of party) {
    if (!ups.has(c.id) || (c.hp ?? 1) <= 0) continue;
    const options = levelEvolutionOptions(evos[c.id]);
    if (options.length > 0) out.push({ creature: c, options });
  }
  return out;
}
