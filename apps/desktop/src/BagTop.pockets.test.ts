import { describe, expect, it } from "vitest";
import { SHOP_CATEGORIES } from "@kant/shared";
import { BAG_COLOR } from "./BagTop";

// 가방 주머니(= 상점 종류)마다 색이 있어야 한다. 없으면 가방에서 그 주머니로 갈 때 화면이 검게 멈췄다(v1.2.0 "도구").
describe("BAG_COLOR", () => {
  it("모든 상점 종류와 기술머신 주머니에 색이 있다", () => {
    for (const c of SHOP_CATEGORIES) expect(BAG_COLOR[c.id], c.id).toBeTruthy();
    expect(BAG_COLOR.tm).toBeTruthy();
  });
});
