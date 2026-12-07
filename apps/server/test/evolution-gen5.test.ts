import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadGameData, loadMoveData } from "@kant/gamedata";
import { SHOP_ITEMS } from "@kant/shared";
import { optionsFor } from "../src/evolution.js";

// 5세대를 연 뒤(2026-12-07) 3~5세대 진화 경로를 실제 데이터로 검사한다(data/generated 가 없으면 건너뜀).
const gdPath = fileURLToPath(new URL("../../../data/generated/gamedata.json", import.meta.url));
const mdPath = fileURLToPath(new URL("../../../data/generated/movedata.json", import.meta.url));
const has = existsSync(gdPath) && existsSync(mdPath);

describe.skipIf(!has)("3~5세대 진화(실제 데이터)", () => {
  const data = has ? loadGameData(gdPath) : null!;
  const moves = has ? loadMoveData(mdPath) : null!;
  const shopIds = new Set(SHOP_ITEMS.map((i) => i.id as string));
  /** 이 개체(종, 레벨)가 지금 갖는 선택지를 "도착종:종류:레벨또는물건" 으로 */
  const opts = (species: number, level: number, bag: Record<string, number> = {}) =>
    optionsFor(data, moves, { species_id: species, level }, bag).map((o) => `${o.to}:${o.kind}:${o.item ?? o.minLevel}`).sort();

  it("1~649번 종의 모든 진화형은 레벨·돌·교환·가방 물건 중 하나로 도달할 수 있다(상점에 없는 물건 진화는 없다)", () => {
    for (const s of data.species) {
      if (s.id > 649 || s.evolvesFromId === null) continue;
      const list = (moves.evolutions[String(s.evolvesFromId)] ?? []).filter((e) => e.to === s.id && (e.item === null || shopIds.has(e.item)));
      expect(list.length, `${s.nameKo}(#${s.id}) <- #${s.evolvesFromId}`).toBeGreaterThan(0);
    }
  });

  it("이브이: 돌 5종(물·천둥·불꽃·리프·얼음) + 레벨 20(친밀도 대체)로 에브이·블래키", () => {
    expect(opts(133, 20)).toEqual(["134:item:water-stone", "135:item:thunder-stone", "136:item:fire-stone", "196:level:20", "197:level:20", "470:item:leaf-stone", "471:item:ice-stone"].sort());
  });
  it("낮밤·친밀도 진화는 Lv.20: 리오르(447)→루카리오, 꼬몽울(406)→로젤리아, 먹고자(446)→잠만보", () => {
    expect(opts(447, 20)).toEqual(["448:level:20"]);
    expect(opts(406, 20)).toEqual(["315:level:20"]);
    expect(opts(446, 20)).toEqual(["143:level:20"]);
  });
  it("기술을 알면 진화하는 종은 그 기술을 배우는 레벨(없으면 32): 흉내내(439)→마임맨, 에이팜(190)→겟핸보숭", () => {
    expect(opts(439, 10)).toEqual(["122:level:18"]);
    expect(opts(190, 10)).toEqual(["424:level:32"]);
  });
  it("진화 물건: 날카로운손톱(포푸니→포푸니라)·어둠의돌(니로우→돈크로우)·각성의돌(킬리아→엘레이드)·프로텍터·괴상한패치", () => {
    expect(opts(215, 30)).toEqual(["461:item:razor-claw"]);
    expect(opts(198, 30)).toEqual(["430:item:dusk-stone"]);
    expect(opts(281, 30)).toContain("475:item:dawn-stone");
    expect(opts(281, 30)).toContain("282:level:30");
    expect(opts(112, 40)).toEqual(["464:item:protector"]);
    expect(opts(233, 40)).toEqual(["474:item:dubious-disc"]);
    expect(opts(349, 20)).toEqual(["350:item:prism-scale"]); // 빈티나는 고운비늘(미모 진화 대체), 상점 밖 물건(운석)은 선택지에서 빠진다
  });
  it("교환 진화는 교환 없이 직접(trade): 근육몬(67)·딱정곤(588)·쪼마리(616), 왕의징표석은 가방 물건 진화", () => {
    expect(opts(67, 10)).toEqual(["68:trade:null"]);
    expect(opts(588, 10)).toEqual(["589:trade:null"]);
    expect(opts(61, 30)).toEqual(expect.arrayContaining(["186:item:kings-rock", "62:item:water-stone"]));
  });
  it("장소 진화(레어코일·코코파스)는 천둥의돌, 지역 폼 전용 줄(찌리리공 리프의돌 등)은 없다", () => {
    expect(opts(82, 40)).toEqual(["462:item:thunder-stone"]);
    expect(opts(299, 40)).toEqual(["476:item:thunder-stone"]);
    expect(opts(100, 40)).toEqual(["101:level:30"]);
  });
  it("진화 물건은 가방에 있을 때만 ready", () => {
    const get = (bag: Record<string, number>) => optionsFor(data, moves, { species_id: 198, level: 30 }, bag)[0]!;
    expect(get({}).ready).toBe(false);
    expect(get({ "dusk-stone": 1 }).ready).toBe(true);
    expect(get({}).itemNameKo).toBe("어둠의돌");
  });
  it("토중몬(290)은 레벨 20 에 아이스크(291)와 껍질몬(292) 중 고른다", () => {
    expect(opts(290, 20)).toEqual(["291:level:20", "292:level:20"]);
  });
});
