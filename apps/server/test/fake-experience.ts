import type { GrowthGroup } from "@kant/gamedata";

/** 시험용 경험치표: 모든 그룹을 n³(원작 "보통" 그룹 모양)으로 채운다. 실제 데이터는 쓰지 않는다. */
export const FAKE_EXPERIENCE = Object.fromEntries(
  (["slow", "medium-fast", "fast", "medium-slow", "slow-then-very-fast", "fast-then-very-slow"] as GrowthGroup[]).map((g) => [
    g,
    Array.from({ length: 100 }, (_, i) => (i + 1) ** 3),
  ]),
) as Record<GrowthGroup, number[]>;
