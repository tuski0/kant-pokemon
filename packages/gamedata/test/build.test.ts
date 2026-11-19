import { describe, expect, it } from "vitest";
import {
  buildGameData,
  computeCandidates,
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
    ]);
    expect(r.townCandidates["1"]).toEqual([1]);
    expect(r.townCandidates["2"]).toEqual([5]);
    expect(r.townCandidates["3"]).toEqual([]);
    expect(r.eggCandidates).toEqual([3, 4]);
    expect(r.review).toEqual([]);
  });
  it("이전 단계가 더 나중 세대면 자기 세대 시점의 첫 단계로 보고 자기 세대 마을에 넣는다", () => {
    const r = computeCandidates([sp(10, 1, 20), sp(20, 2, null), sp(11, 1, 10)]);
    expect(r.review).toEqual([{ id: 10, generation: 1, evolvesFromId: 20, evolvesFromGeneration: 2 }]);
    expect(r.townCandidates["1"]).toEqual([10]);
    expect(r.townCandidates["2"]).toEqual([20]);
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

describe("buildGameData (가짜 CSV)", () => {
  it("기본 폼 기준으로 종을 만든다", () => {
    const csv = {
      languages: "id,iso639,iso3166,identifier,official,order\n1,ja,jp,ja,1,1\n3,ko,kr,ko,1,2\n9,en,us,en,1,3\n",
      pokemon_species:
        "id,identifier,generation_id,evolves_from_species_id,evolution_chain_id,is_legendary,is_mythical\n1,sproutling,1,,1,0,0\n",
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
    expect(d.types.map((t) => t.id)).toEqual([4, 12]);
    expect(d.abilities.map((a) => a.id)).toEqual([34, 65]);
    expect(d.abilities.find((a) => a.id === 34)?.nameKo).toBe("leaf-guard");
    expect(d.natures[0]).toMatchObject({ increasedStat: null, decreasedStat: null });
    expect(d.natures[1]).toMatchObject({ increasedStat: "atk", decreasedStat: "def" });
    expect(d.townCandidates["1"]).toEqual([1]);
    expect(d.towns).toHaveLength(9);
    // 보정표가 데이터 이름(영어 "Fake One")보다 우선한다.
    expect(d.towns[0]).toEqual({ generation: 1, identifier: "pallet-town", nameKo: TOWN_NAME_KO_OVERRIDES["pallet-town"] });
    expect(d.towns[2]!.nameKo).toBe("가짜마을");
    // 보정표에 없고 이름 데이터도 없으면 identifier.
    expect(d.towns[5]!.nameKo).toBe("vaniville-town");
  });
});
