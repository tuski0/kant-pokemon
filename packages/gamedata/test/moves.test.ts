import { describe, expect, it } from "vitest";
import { generationOfSpecies, buildMoveData, type MoveCsvTexts } from "../src/moves.js";

const csv: MoveCsvTexts = {
  moves:
    "id,identifier,generation_id,type_id,power,pp,accuracy,priority,target_id,damage_class_id,effect_id,effect_chance,contest_type_id,contest_effect_id,super_contest_effect_id\n" +
    "33,tackle,1,1,40,35,100,0,10,2,1,,5,1,5\n45,growl,1,1,,40,100,0,11,1,19,,5,1,5\n99,unused,1,1,10,10,100,0,10,2,1,,5,1,5\n",
  move_names: "move_id,local_language_id,name\n33,9,Tackle\n33,3,몸통박치기\n45,3,울음소리\n",
  move_meta:
    "move_id,meta_category_id,meta_ailment_id,min_hits,max_hits,min_turns,max_turns,drain,healing,crit_rate,ailment_chance,flinch_chance,stat_chance\n" +
    "33,0,0,,,,,0,0,0,0,0,0\n45,2,0,,,,,0,0,0,0,0,0\n",
  move_meta_stat_changes: "move_id,stat_id,change\n45,2,-1\n",
  pokemon_moves:
    "pokemon_id,version_group_id,move_id,pokemon_move_method_id,level,order,enhancement_level\n" +
    "1,1,33,1,1,1,\n1,1,45,1,3,2,\n1,2,33,1,1,1,\n1,1,45,4,0,3,\n1,3,99,1,5,1,\n152,1,33,1,1,1,\n",
  type_efficacy: "damage_type_id,target_type_id,damage_factor\n1,1,100\n1,2,200\n2,1,50\n",
  pokemon_species: "id,identifier,generation_id,evolves_from_species_id,evolution_chain_id,color_id,shape_id,habitat_id,gender_rate,capture_rate\n1,bulbasaur,1,,1,5,8,3,1,45\n2,ivysaur,1,1,1,5,8,3,1,45\n3,venusaur,1,2,1,5,8,3,1,45\n25,pikachu,1,172,10,10,8,3,4,190\n26,raichu,1,25,10,10,8,3,4,75\n64,kadabra,1,63,22,3,6,3,4,100\n65,alakazam,1,64,22,3,6,3,4,50\n152,chikorita,2,,2,5,8,3,1,45\n",
  pokemon_evolution:
    "id,evolved_species_id,evolution_trigger_id,trigger_item_id,minimum_level,gender_id,location_id,held_item_id,time_of_day,known_move_id,known_move_type_id,minimum_happiness,minimum_beauty,minimum_affection,relative_physical_stats,party_species_id,party_type_id,trade_species_id,needs_overworld_rain,turn_upside_down\n" +
    "1,2,1,,16,,,,,,,,,,,,,,0,0\n2,3,1,,32,,,,,,,,,,,,,,0,0\n3,26,3,83,,,,,,,,,,,,,,,0,0\n4,65,2,,,,,,,,,,,,,,,,0,0\n5,3,1,,,,,,night,,,,,,,,,,0,0\n",
  items: "id,identifier,category_id,cost,fling_power,fling_effect_id\n83,thunder-stone,8,3000,30,\n",
  pokemon: "id,identifier,species_id,height,weight,base_experience,order,is_default\n1,bulbasaur,1,7,69,64,1,1\n10033,venusaur-mega,3,24,1555,281,3,0\n152,chikorita,152,9,64,64,152,1\n",
};

describe("buildMoveData", () => {
  const d = buildMoveData(csv, 151);
  it("기술 설명문: 한국어 중 가장 최근 작품 것, 줄바꿈은 공백으로. 자료가 없으면 비운다", () => {
    expect(d.moves.find((m) => m.id === 33)?.flavorKo).toBeUndefined();
    const withFlavor: MoveCsvTexts = {
      ...csv,
      move_flavor_text:
        "move_id,version_group_id,language_id,flavor_text\n33,3,9,Pounds with forelegs\n33,15,3,\"상대를 향해서 몸 전체를\n부딪쳐 공격한다.\"\n33,17,3,\"온몸으로\n힘껏 부딪친다.\"\n45,16,3,\"울음소리를 들려준다.\"\n",
    };
    const f = buildMoveData(withFlavor, 151);
    expect(f.moves.find((m) => m.id === 33)?.flavorKo).toBe("온몸으로 힘껏 부딪친다.");
    expect(f.moves.find((m) => m.id === 45)?.flavorKo).toBe("울음소리를 들려준다.");
  });
  it("진화: 레벨·물건·교환, 특수 조건은 뺀다", () => {
    expect(d.evolutions["1"]).toEqual([{ to: 2, kind: "level", minLevel: 16, item: null }]);
    expect(d.evolutions["2"]).toEqual([{ to: 3, kind: "level", minLevel: 32, item: null }]);
    expect(d.evolutions["25"]).toEqual([{ to: 26, kind: "item", minLevel: null, item: "thunder-stone" }]);
    expect(d.evolutions["64"]).toEqual([{ to: 65, kind: "trade", minLevel: null, item: null }]);
  });
  it("학습 목록: 1세대 작품의 레벨업만, 종 번호 제한, 같은 기술은 한 번", () => {
    expect(d.learnsets["1"]).toEqual([[1, 33], [3, 45]]);
    expect(d.learnsets["152"]).toBeUndefined();
  });
  it("학습 목록에 나온 기술만 기술 표에 들어간다", () => {
    expect(d.moves.map((m) => m.id)).toEqual([33, 45]);
  });
  it("기술 정보: 이름·위력·분류·능력치 변화", () => {
    const t = d.moves.find((m) => m.id === 33)!;
    expect([t.nameKo, t.power, t.damageClass, t.accuracy, t.pp]).toEqual(["몸통박치기", 40, "physical", 100, 35]);
    const g = d.moves.find((m) => m.id === 45)!;
    expect([g.power, g.damageClass, g.metaCategory]).toEqual([null, "status", 2]);
    expect(g.statChanges).toEqual([{ stat: "atk", change: -1 }]);
  });
  it("기초 경험치는 기본 폼만, 종 번호 제한", () => {
    expect(d.baseExp).toEqual({ "1": 64 });
  });
  it("잡기 쉬운 정도는 종 번호 제한", () => {
    expect(d.captureRate["1"]).toBe(45);
    expect(d.captureRate["152"]).toBeUndefined();
  });
  it("비전머신 호환표: 방법 4, 1~5세대(그룹 ≤14), 종 번호 제한, 비전머신 기술은 학습 목록에 없어도 기술 표에 든다", () => {
    const withHm: MoveCsvTexts = {
      ...csv,
      moves: csv.moves + "15,cut,1,1,50,30,95,0,10,2,1,,5,1,5\n19,fly,1,2,90,15,95,0,10,2,1,,5,1,5\n57,surf,11,3,90,15,100,0,11,3,1,,5,1,5\n",
      move_names: csv.move_names + "15,3,풀베기\n19,3,공중날기\n57,3,파도타기\n",
      pokemon_moves:
        csv.pokemon_moves +
        "1,1,15,4,0,1,\n1,3,15,4,0,1,\n2,14,15,4,0,1,\n3,15,15,4,0,1,\n16,1,19,4,0,1,\n16,1,15,3,0,1,\n152,1,19,4,0,1,\n7,1,57,4,0,1,\n8,15,57,4,0,1,\n",
    };
    const h = buildMoveData(withHm, 151);
    expect(h.hmLearners).toEqual({ "15": [1, 2], "19": [16], "57": [7], "70": [], "127": [], "249": [], "431": [] }); // 57 파도타기: 8번은 버전 그룹 15(6세대)라 빠진다
    expect(h.moves.find((m) => m.id === 15)).toMatchObject({ nameKo: "풀베기", power: 50, accuracy: 95, pp: 30 });
    expect(h.moves.find((m) => m.id === 19)).toMatchObject({ nameKo: "공중날기", power: 90 });
    expect(h.learnsets["16"]).toBeUndefined(); // 비전머신 기술은 레벨업 목록에 들어가지 않는다
    expect(d.hmLearners).toEqual({ "15": [], "19": [], "57": [], "70": [], "127": [], "249": [], "431": [] });
  });
  it("타입 상성표는 배율로", () => {
    expect(d.typeChart["1"]).toEqual({ "1": 1, "2": 2 });
    expect(d.typeChart["2"]!["1"]).toBe(0.5);
  });
  it("종마다 자기 세대가 처음 나온 작품의 학습 목록을 쓴다(2세대까지 만들 때)", () => {
    expect(generationOfSpecies(1)).toBe(1);
    expect(generationOfSpecies(151)).toBe(1);
    expect(generationOfSpecies(152)).toBe(2);
    expect(generationOfSpecies(251)).toBe(2);
    expect(generationOfSpecies(252)).toBe(3);
    // 1번(1세대 종): 그룹 1 만, 152번(2세대 종): 그룹 3·4 만. 1세대로만 만들면 152번은 아예 없다.
    const t: MoveCsvTexts = { ...csv, pokemon_moves: "pokemon_id,version_group_id,move_id,pokemon_move_method_id,level,order,mastery\n1,1,33,1,1,1,\n1,3,99,1,5,1,\n152,3,33,1,1,1,\n152,1,45,1,1,1,\n152,4,75,1,9,1,\n" };
    const two = buildMoveData(t, 251, 2);
    expect(two.learnsets["1"]).toEqual([[1, 33]]);
    expect(two.learnsets["152"]).toEqual([[1, 33], [9, 75]]);
    const one = buildMoveData(t, 251, 1);
    expect(one.learnsets["152"]).toBeUndefined();
  });
  it("CD: 열린 세대 본가 기술머신 기술(비전머신 제외), 호환은 종의 최초 등장 세대 작품 기준", () => {
    const t: MoveCsvTexts = {
      ...csv,
      moves: csv.moves + "15,cut,1,1,50,30,95,0,10,2,1,,5,1,5\n",
      move_names: csv.move_names + "15,3,풀베기\n",
      pokemon_moves:
        "pokemon_id,version_group_id,move_id,pokemon_move_method_id,level,order,mastery\n" +
        // 1번(1세대 종): 그룹 1 에서 45(기술머신), 33(기술머신), 15(비전머신 → CD 아님), 그룹 3(2세대 작품)에서 99 는 열린 세대가 아니라 후보 아님
        "1,1,45,4,0,1,\n1,1,33,4,0,1,\n1,1,15,4,0,1,\n1,3,99,4,0,1,\n" +
        // 2번: 그룹 2(옐로)에서 33. 3번: 6세대 작품(그룹 15)은 무시. 152(2세대 종): 그룹 1 기록은 무시, 그룹 3 에서만 33
        "2,2,33,4,0,1,\n3,15,45,4,0,1,\n152,1,45,4,0,1,\n152,3,33,4,0,1,\n",
    };
    const one = buildMoveData(t, 251, 2, 1);
    expect(one.cdMoveIds).toEqual([33, 45]);
    expect(one.cdLearners).toEqual({ "33": [1, 2, 152], "45": [1] });
    expect(one.moves.map((m) => m.id)).toEqual(expect.arrayContaining([33, 45, 15]));
    expect(one.cdMoveIds).not.toContain(15);
    // 2세대까지 열면 2세대 작품(그룹 3)의 기술머신도 후보에 들어온다
    expect(buildMoveData(t, 251, 2, 2).cdMoveIds).toEqual([33, 45, 99]);
    expect(buildMoveData(t, 151).cdMoveIds).toEqual([33, 45]);
  });
  it("CD: 플래시(148)는 비전머신이었지만 후보에 들어가고, 다른 비전머신 기술은 여전히 뺀다", () => {
    const t: MoveCsvTexts = {
      ...csv,
      pokemon_moves: "pokemon_id,version_group_id,move_id,pokemon_move_method_id,level,order,mastery\n25,1,148,4,0,1,\n25,1,15,4,0,1,\n25,1,127,4,0,1,\n25,1,249,4,0,1,\n",
    };
    const d = buildMoveData(t, 151, 1, 1);
    expect(d.cdMoveIds).toEqual([148]);
    expect(d.cdLearners["148"]).toEqual([25]);
  });
});
