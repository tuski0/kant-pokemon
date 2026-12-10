import { describe, expect, it } from "vitest";
import { BerryDay, berryErrorText, berryInFront, berrySuccessText } from "./berryTrees";

const T = [{ id: "b-x-5-5", item: "oran-berry", frame: 0, x: 5, y: 5 }];
describe("열매나무 앞 칸", () => {
  it("바라보는 방향 한 칸만", () => {
    expect(berryInFront(T, { x: 5, y: 6, facing: "up" })?.id).toBe("b-x-5-5");
    expect(berryInFront(T, { x: 5, y: 6, facing: "down" })).toBeNull();
    expect(berryInFront(undefined, { x: 5, y: 6, facing: "up" })).toBeNull();
  });
});
describe("BerryDay", () => {
  it("한국 시간 자정에 비워진다", () => {
    const d = new BerryDay();
    const kst2300 = Date.UTC(2026, 11, 10, 14, 0, 0);
    d.add("t", kst2300);
    expect(d.has("t", kst2300 + 3000 * 1000)).toBe(true); // KST 23:50
    expect(d.has("t", Date.UTC(2026, 11, 10, 15, 0, 1))).toBe(false); // KST 00:00:01 다음 날
  });
  it("서버 응답으로 바꾼다", () => {
    const d = new BerryDay();
    const now = Date.UTC(2026, 11, 10, 3, 0, 0);
    d.load(["a"], Math.floor((now + 9 * 3600e3) / 86400000));
    expect(d.has("a", now)).toBe(true);
  });
  it("문구", () => {
    expect(berryErrorText("already_picked")).toContain("내일");
    expect(berrySuccessText("오렌열매", 2)).toBe("오렌열매을(를) 2개 땄다!");
  });
});
