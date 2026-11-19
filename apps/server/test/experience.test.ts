import { describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import { MAX_LEVEL } from "@kant/shared";
import { expForLevel, expToNext } from "../src/experience.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const data = { experience: FAKE_EXPERIENCE } as unknown as LoadedGameData;
const sp = { growth: "medium-fast" as const };

describe("경험치 곡선", () => {
  it("레벨 시작 누적 경험치를 표에서 읽는다", () => {
    expect(expForLevel(data, sp, 1)).toBe(1);
    expect(expForLevel(data, sp, 5)).toBe(125);
    expect(expForLevel(data, sp, 99)).toBe(99 ** 3);
  });
  it("다음 레벨 경험치, 최대 레벨(99)은 null", () => {
    expect(expToNext(data, sp, 5)).toBe(216);
    expect(expToNext(data, sp, MAX_LEVEL - 1)).toBe(99 ** 3);
    expect(expToNext(data, sp, MAX_LEVEL)).toBeNull();
  });
  it("음수 곡선 값은 0으로 맞춘다", () => {
    const neg = { experience: { "medium-slow": [-54, 9] } } as unknown as LoadedGameData;
    expect(expForLevel(neg, { growth: "medium-slow" }, 1)).toBe(0);
  });
});
