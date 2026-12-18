import { describe, expect, it } from "vitest";
import { BOX_TAB_SHINY, boxTabLabel, boxTabShort, cycleBoxTab, filterBoxCreatures, filterTitle, pageCount, pageSlots } from "./boxFilter";

const cs = [
  { id: "a", speciesId: 1 },
  { id: "b", speciesId: 152 },
  { id: "c", speciesId: 4, shiny: true },
  { id: "d", speciesId: 25 },
  { id: "e", speciesId: 649 },
];
const get = (id: string) => cs.find((c) => c.id === id);
const boxes = [
  { box: 2, slots: ["d", null, "c"] },
  { box: 1, slots: ["a", "b", null, "e"] },
];

describe("filterBoxCreatures", () => {
  it("세대 탭은 박스·칸 순서대로 그 세대만, 이로치는 뺀다", () => {
    expect(filterBoxCreatures(boxes, get, 1).map((c) => c.id)).toEqual(["a", "d"]);
    expect(filterBoxCreatures(boxes, get, 2).map((c) => c.id)).toEqual(["b"]);
    expect(filterBoxCreatures(boxes, get, 5).map((c) => c.id)).toEqual(["e"]);
  });
  it("이로치 탭은 이로치만", () => {
    expect(filterBoxCreatures(boxes, get, BOX_TAB_SHINY).map((c) => c.id)).toEqual(["c"]);
  });
  it("없는 id 는 건너뛴다", () => {
    expect(filterBoxCreatures([{ box: 1, slots: ["zz", "a"] }], get, 1).map((c) => c.id)).toEqual(["a"]);
  });
});

describe("쪽·탭", () => {
  it("쪽 수와 30칸 채우기", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(30)).toBe(1);
    expect(pageCount(31)).toBe(2);
    const list = Array.from({ length: 31 }, (_, i) => i);
    expect(pageSlots(list, 0)).toHaveLength(30);
    expect(pageSlots(list, 1).slice(0, 2)).toEqual([30, null]);
  });
  it("탭 순환·이름·머리글", () => {
    expect(cycleBoxTab(6, 1)).toBe(0);
    expect(cycleBoxTab(0, -1)).toBe(6);
    expect(boxTabLabel(0)).toBe("전체");
    expect(boxTabShort(0)).toBe("전체");
    expect(boxTabShort(3)).toBe("3");
    expect(boxTabShort(6)).toBe("★");
    expect(boxTabLabel(3)).toBe("3세대");
    expect(boxTabLabel(6)).toBe("★이로치");
    expect(filterTitle(2, 41, 1, 2)).toBe("2세대 41마리 2/2쪽");
  });
});
