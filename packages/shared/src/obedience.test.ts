import { describe, expect, it } from "vitest";
import { OBEDIENCE_CAP_BY_BADGES, disobeys, obedienceCap, pickDisobeyKind } from "./index.js";

const fixed = (v: number) => ({ int: (n: number) => Math.min(v, n - 1) });

describe("말 안 듣기 판정", () => {
  it("한도 표: 0개 20, 1개 30, 2개 40, 3개 50, 4개 70, 5개 이상 제한 없음", () => {
    expect([...OBEDIENCE_CAP_BY_BADGES]).toEqual([20, 30, 40, 50, 70]);
    expect([0, 1, 2, 3, 4].map(obedienceCap)).toEqual([20, 30, 40, 50, 70]);
    expect(obedienceCap(5)).toBeNull();
    expect(obedienceCap(8)).toBeNull();
  });

  it("레벨이 한도 이하이거나 제한 없음이면 난수와 상관없이 항상 순종", () => {
    expect(disobeys(20, 20, fixed(999))).toBe(false);
    expect(disobeys(5, 20, fixed(999))).toBe(false);
    expect(disobeys(99, null, fixed(999))).toBe(false);
  });

  it("한도 초과: 말을 들을 확률 = 한도/(레벨+한도) 경계", () => {
    // 레벨 30, 한도 20 → 0..49 중 0..19 는 순종, 20..49 는 무시
    expect(disobeys(30, 20, fixed(19))).toBe(false);
    expect(disobeys(30, 20, fixed(20))).toBe(true);
    expect(disobeys(30, 20, fixed(49))).toBe(true);
    let n = 0;
    for (let i = 0; i < 50; i++) if (!disobeys(30, 20, fixed(i))) n++;
    expect(n).toBe(20);
  });

  it("무시 결과 네 가지는 같은 확률", () => {
    expect([0, 1, 2, 3].map((i) => pickDisobeyKind(fixed(i)))).toEqual(["nap", "loaf", "ignore", "hurt"]);
  });
});
