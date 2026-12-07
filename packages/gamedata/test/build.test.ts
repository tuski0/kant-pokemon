import { describe, expect, it } from "vitest";
import {
  buildGameData,
  cleanFlavor,
  pickFlavors,
  computeCandidates,
  MAX_GENERATION,
  STARTERS,
  TOWN_IDENTIFIERS,
  TOWN_NAME_KO_OVERRIDES,
  validateStarters,
  type CsvTexts,
} from "../src/build.js";

const sp = (
  id: number,
  generation: number,
  evolvesFromId: number | null,
  special: "L" | "M" | null = null,
) => ({ id, generation, evolvesFromId, isLegendary: special === "L", isMythical: special === "M" });

describe("computeCandidates", () => {
  it("첫 단계 일반 종만 마을 후보, 전설·환상 첫 단계는 알 후보", () => {
    const r = computeCandidates([
      sp(1, 1, null), // Sproutling
      sp(2, 1, 1), // 진화형
      sp(3, 1, null, "L"),
      sp(4, 2, null, "M"),
      sp(5, 2, null),
      sp(6, 3, 5), // 후기 세대에서 진화형이지만 앞 세대 종이 이전 단계
    ], 5);
    expect(r.townCandidates["1"]).toEqual([1]);
    expect(r.townCandidates["2"]).toEqual([5]);
    expect(r.townCandidates["3"]).toEqual([]);
    expect(r.eggCandidates).toEqual([3, 4]);
    expect(r.review).toEqual([]);
  });
  it("이전 단계가 더 나중 세대면 자기 세대 시점의 첫 단계로 보고 자기 세대 마을에 넣는다", () => {
    const r = computeCandidates([sp(10, 1, 20), sp(20, 2, null), sp(11, 1, 10)], 5);
    expect(r.review).toEqual([{ id: 10, generation: 1, evolvesFromId: 20, evolvesFromGeneration: 2 }]);
    expect(r.townCandidates["1"]).toEqual([10]);
    expect(r.townCandidates["2"]).toEqual([20]);
  });
});

describe("수록 범위(1~5세대)", () => {
  it("5세대까지 열림: 스타팅 15마리(세대별 풀·불·물 3마리씩), 마을(지도가 있는 지역)은 태초·연두 2곳, 모두 #649 이하", () => {
    expect(MAX_GENERATION).toBe(5);
    expect(STARTERS).toEqual([[1, 4, 7], [152, 155, 158], [252, 255, 258], [387, 390, 393], [495, 498, 501]]);
    expect(STARTERS.flat().every((id) => id <= 649)).toBe(true);
    expect(TOWN_IDENTIFIERS).toEqual(["pallet-town", "new-bark-town"]);
  });
  it("6세대 이후 종은 마을·알 후보에서 빠진다", () => {
    const r = computeCandidates([
      sp(1, 1, null),
      sp(649, 5, null),
      sp(650, 6, null),
      sp(700, 7, null, "L"),
      sp(494, 5, null, "M"),
      sp(150, 1, null, "L"),
    ], 5);
    expect(Object.keys(r.townCandidates)).toEqual(["1", "2", "3", "4", "5"]);
    expect(r.townCandidates["5"]).toEqual([649]);
    expect(Object.values(r.townCandidates).flat().every((id) => id <= 649)).toBe(true);
    expect(r.eggCandidates).toEqual([494, 150]);
  });
  it("상한을 올리면 다시 늘어난다", () => {
    const r = computeCandidates([sp(650, 6, null), sp(700, 7, null, "L")], 7);
    expect(r.townCandidates["6"]).toEqual([650]);
    expect(r.eggCandidates).toEqual([700]);
  });
});

describe("validateStarters", () => {
  it("세대와 첫 단계 검사", () => {
    const species = [sp(1, 1, null), sp(2, 1, 1), sp(3, 2, null)];
    expect(validateStarters(species, [[1, 3, 9]])).toEqual([
      "스타팅 #3: 세대 2 (기대 1)",
      "스타팅 #9: 종 없음",
    ]);
    expect(validateStarters(species, [[1, 2, 1]])).toEqual(["스타팅 #2: 진화 계열의 첫 단계가 아님"]);
  });
});

// 가짜 성장 그룹 6개, 레벨 1~100. 그룹 4(medium-slow)만 n^3 + 1000, 나머지는 n^3.
const GROWTH_IDS = ["slow", "medium-fast", "fast", "medium-slow", "slow-then-very-fast", "fast-then-very-slow"];
const GROWTH_CSV = "id,identifier,formula\n" + GROWTH_IDS.map((x, i) => `${i + 1},${x},f`).join("\n") + "\n";
const EXP_CSV =
  "growth_rate_id,level,experience\n" +
  GROWTH_IDS.flatMap((_, g) =>
    Array.from({ length: 100 }, (_, i) => `${g + 1},${i + 1},${(i + 1) ** 3 + (g === 3 ? 1000 : 0)}`),
  ).join("\n") +
  "\n";

describe("buildGameData (가짜 CSV)", () => {
  it("기본 폼 기준으로 종을 만든다", () => {
    const csv = {
      languages: "id,iso639,iso3166,identifier,official,order\n1,ja,jp,ja,1,1\n3,ko,kr,ko,1,2\n9,en,us,en,1,3\n",
      pokemon_species:
        "id,identifier,generation_id,evolves_from_species_id,evolution_chain_id,growth_rate_id,is_legendary,is_mythical\n1,sproutling,1,,1,4,0,0\n",
      pokemon_species_names: 'pokemon_species_id,local_language_id,name,genus\n1,3,새싹이,"x, y"\n1,9,Sproutling,z\n',
      pokemon: "id,identifier,species_id,is_default\n1,sproutling,1,1\n10001,sproutling-alt,1,0\n",
      pokemon_types: "pokemon_id,type_id,slot\n1,12,1\n1,4,2\n10001,1,1\n",
      types: "id,identifier\n4,poison\n12,grass\n10001,shadow\n",
      type_names: "type_id,local_language_id,name\n12,3,풀\n4,3,독\n",
      pokemon_stats:
        "pokemon_id,stat_id,base_stat,effort\n1,1,45,0\n1,2,49,0\n1,3,49,0\n1,4,65,1\n1,5,65,0\n1,6,45,0\n",
      stats:
        "id,damage_class_id,identifier\n1,,hp\n2,2,attack\n3,2,defense\n4,3,special-attack\n5,3,special-defense\n6,,speed\n",
      pokemon_abilities: "pokemon_id,ability_id,is_hidden,slot\n1,65,0,1\n1,34,1,3\n",
      abilities: "id,identifier\n34,leaf-guard\n65,overgrow\n99,unused\n",
      ability_names: "ability_id,local_language_id,name\n65,3,심록\n",
      natures: "id,identifier,decreased_stat_id,increased_stat_id\n1,hardy,2,2\n2,lonely,3,2\n",
      nature_names: "nature_id,local_language_id,name\n1,3,노력\n2,3,외로움\n",
      generations: "id,main_region_id,identifier\n1,1,generation-i\n",
      locations: "id,region_id,identifier\n"+["pallet-town","new-bark-town","littleroot-town","twinleaf-town","nuvema-town","vaniville-town","iki-town","postwick","cabo-poco"].map((x, i) => `${i + 1},1,${x}`).join("\n")+"\n",
      growth_rates: GROWTH_CSV,
      experience: EXP_CSV,
      location_names: "location_id,local_language_id,name,subtitle\n1,9,Fake One,\n3,3,가짜마을,\n3,9,Fake Three,\n",
    } as CsvTexts;
    // 1025종 제한을 우회하기 위해 id 1만 존재: buildGameData는 존재하는 종만 만든다.
    const d = buildGameData(csv, { repo: "r", ref: "x", generatedAt: "t" });
    expect(d.species).toHaveLength(1);
    expect(d.species[0]).toMatchObject({
      id: 1,
      nameKo: "새싹이",
      nameEn: "Sproutling",
      types: [12, 4],
      baseStats: { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
      abilities: { normal: [65], hidden: 34 },
      evolvesFromId: null,
    });
    expect(d.species[0]!.growth).toBe("medium-slow");
    expect(d.experience["medium-fast"]).toHaveLength(100);
    expect(d.experience["medium-fast"][4]).toBe(125);
    expect(d.experience["medium-slow"][4]).toBe(1125);
    expect(d.types.map((t) => t.id)).toEqual([4, 12]);
    expect(d.abilities.map((a) => a.id)).toEqual([34, 65]);
    expect(d.abilities.find((a) => a.id === 34)?.nameKo).toBe("leaf-guard");
    expect(d.natures[0]).toMatchObject({ increasedStat: null, decreasedStat: null });
    expect(d.natures[1]).toMatchObject({ increasedStat: "atk", decreasedStat: "def" });
    expect(d.townCandidates["1"]).toEqual([1]);
    expect(d.towns).toHaveLength(2);
    // 보정표가 데이터 이름(영어 "Fake One")보다 우선한다.
    expect(d.towns[0]).toEqual({ generation: 1, identifier: "pallet-town", nameKo: TOWN_NAME_KO_OVERRIDES["pallet-town"] });
    expect(d.towns[1]).toEqual({ generation: 2, identifier: "new-bark-town", nameKo: "연두마을" });
  });
});

describe("도감 설명문 고르기", () => {
  const row = (species_id: string, version_id: string, language_id: string, flavor_text: string) => ({ species_id, version_id, language_id, flavor_text });
  it("한국어만, 4·5세대 게임 문장이 있으면 그것을 먼저 쓴다", () => {
    const m = pickFlavors(
      [row("1", "17", "9", "english"), row("1", "23", "3", "엑스 문장"), row("1", "12", "3", "다이아 문장"), row("1", "17", "3", "블랙 문장")],
      "3",
    );
    expect(m.get(1)).toBe("블랙 문장");
  });
  it("DS 게임 문장이 없으면 번호가 가장 낮은(오래된) 한국어 버전을 쓴다", () => {
    const m = pickFlavors([row("2", "33", "3", "소드"), row("2", "24", "3", "와이"), row("2", "23", "3", "엑스")], "3");
    expect(m.get(2)).toBe("엑스");
  });
  it("한국어가 없는 종은 빠지고, 줄바꿈은 공백 한 칸으로 정리한다", () => {
    expect(pickFlavors([row("3", "17", "9", "only english")], "3").has(3)).toBe(false);
    expect(cleanFlavor("씨앗을 지고\n태어나\f자란다.")).toBe("씨앗을 지고 태어나 자란다.");
  });
});
