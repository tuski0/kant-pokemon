import { describe, expect, it } from "vitest";
import { bagCountsFromShop, stackPocketEntries } from "./bagCounts";

describe("bagCountsFromShop", () => {
  it("bag 이 있으면 상점에서 안 파는 물건(이상한사탕)도 센다", () => {
    const counts = bagCountsFromShop({ items: [{ id: "potion", stack: true, count: 2 }], bag: { potion: 2, "rare-candy": 3 } });
    expect(counts["rare-candy"]).toBe(3);
  });
  it("bag 이 없는 옛 서버 응답은 items 로 센다", () => {
    const counts = bagCountsFromShop({
      items: [
        { id: "potion", stack: true, count: 2 },
        { id: "bicycle", stack: false, count: 0 },
      ],
    });
    expect(counts).toEqual({ potion: 2 });
  });
});

describe("stackPocketEntries", () => {
  it("회복 주머니에 가진 이상한사탕·열매가 보이고, 0개는 안 보인다", () => {
    const heal = stackPocketEntries("heal", { "rare-candy": 3, "oran-berry": 1, potion: 0 });
    const ids = heal.map((e) => e.id);
    expect(ids).toContain("rare-candy");
    expect(ids).toContain("oran-berry");
    expect(ids).not.toContain("potion");
    expect(heal.find((e) => e.id === "rare-candy")!.count).toBe(3);
  });
  it("마스터볼은 볼 주머니, 열매 중 상태 회복은 상태 주머니에 나온다", () => {
    const counts = { "master-ball": 1, "cheri-berry": 2 };
    expect(stackPocketEntries("ball", counts).map((e) => e.id)).toEqual(["master-ball"]);
    expect(stackPocketEntries("status", counts).map((e) => e.id)).toEqual(["cheri-berry"]);
  });
});
