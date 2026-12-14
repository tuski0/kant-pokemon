import { describe, expect, it } from "vitest";
import { foeSendOutText, mainMenuItems, rewardLines, trainerIntro } from "./trainerBattle";
import type { WildBattleView } from "@kant/shared";

describe("트레이너 전투 문구", () => {
  it("시작·내보내기 문장", () => {
    expect(trainerIntro("웅")).toBe("웅이 승부를 걸어왔다!");
    expect(trainerIntro("스카우트")).toBe("스카우트가 승부를 걸어왔다!");
    expect(foeSendOutText("웅", "바위몬")).toBe("웅은 바위몬을 내보냈다!");
  });
  it("트레이너 전투 메뉴에는 도망이 없다", () => {
    expect(mainMenuItems({})).toEqual(["싸운다", "가방", "포켓몬", "도망"]);
    expect(mainMenuItems({ trainer: { id: "x", nameKo: "웅", remaining: 2, total: 2 } } as Pick<WildBattleView, "trainer">)).toEqual(["싸운다", "가방", "포켓몬"]);
  });
  it("관장 보상 줄: 뱃지, 입력, 비전머신 순서", () => {
    expect(rewardLines({ badge: "boulder", input: 3000, items: [{ item: "hm-cut", qty: 1 }] })).toEqual(["회색배지를 받았다!", "입력 3,000회를 받았다!", "풀베기를 받았다!"]);
    expect(rewardLines({ badge: "zephyr", input: 0, items: [] })[0]).toBe("제퍼배지를 받았다!");
    expect(rewardLines({ badge: "plain", input: 0, items: [] })[0]).toBe("플레인배지를 받았다!");
    expect(rewardLines({ items: [{ item: "tm-157", qty: 1, nameKo: "스톤샤워" }] })).toEqual(["기술머신 CD 스톤샤워를 받았다!"]);
    expect(rewardLines({})).toEqual([]);
  });
});
