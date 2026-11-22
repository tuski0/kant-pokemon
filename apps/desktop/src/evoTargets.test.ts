import { describe, expect, it } from "vitest";
import type { EvolutionOption } from "@kant/shared";
import { levelEvolutionOptions, pickEvolutionTargets } from "./evoTargets";

const opt = (o: Partial<EvolutionOption>): EvolutionOption => ({ to: 2, nameKo: "x", kind: "level", minLevel: 16, item: null, itemNameKo: null, ready: true, ...o });

describe("levelEvolutionOptions", () => {
  it("레벨형이고 준비된 것만 남긴다", () => {
    const r = levelEvolutionOptions([opt({}), opt({ to: 3, ready: false }), opt({ to: 4, kind: "item", item: "stone" }), opt({ to: 5, kind: "trade" }), opt({ to: 6, item: "x" })]);
    expect(r.map((o) => o.to)).toEqual([2]);
    expect(levelEvolutionOptions(undefined)).toEqual([]);
  });
});

describe("pickEvolutionTargets", () => {
  const party = [
    { id: "a", hp: 10 },
    { id: "b", hp: 0 },
    { id: "c", hp: 5 },
    { id: "d", hp: 5 },
  ];
  const evos = { a: [opt({})], b: [opt({})], c: [opt({ kind: "item", item: "s" })], d: [opt({})] };
  it("레벨업한 것 중 기절하지 않고 레벨 진화가 가능한 것만 파티 순서대로", () => {
    const r = pickEvolutionTargets(["d", "a", "b", "c"], party, evos);
    expect(r.map((t) => t.creature.id)).toEqual(["a", "d"]);
  });
  it("레벨업하지 않은 것은 제외", () => {
    expect(pickEvolutionTargets(["a"], party, evos).map((t) => t.creature.id)).toEqual(["a"]);
    expect(pickEvolutionTargets([], party, evos)).toEqual([]);
  });
});
