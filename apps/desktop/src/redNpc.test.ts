import { describe, expect, it } from "vitest";
import { RED_SPOT } from "@kant/shared";
import { redNpcFor, isRed } from "./redNpc";
import { sightedFieldTrainer, trainerBlockCells, trainerInFront } from "./fieldTrainers";
import { hallDetail } from "./hall";

const MAP = { x: 100, y: 200 };

describe("이스터에그 ② 레드 표시", () => {
  it("서버가 열어 주지 않았거나(우승 전) 지도 위치를 모르면 없다", () => {
    expect(redNpcFor(false, MAP)).toBeNull();
    expect(redNpcFor(true, null)).toBeNull();
  });
  it("열리면 은빛산 정상 지정 칸에 서고 대사는 …… 뿐이다", () => {
    const r = redNpcFor(true, MAP)!;
    expect(r).toMatchObject({ id: "red", sheet: "red", nameKo: "레드", line: "……", afterLine: "……", x: MAP.x + RED_SPOT.x, y: MAP.y + RED_SPOT.y });
    expect(isRed(r)).toBe(true);
  });
  it("시야 전투가 아니라 바라보고 A 로만 싸우며, 서 있는 칸은 막는다", () => {
    const r = redNpcFor(true, MAP)!;
    expect(sightedFieldTrainer([r], new Set(), [], r.x, r.y + 1)).toBeNull();
    expect(trainerInFront([r], { x: r.x, y: r.y + 1, facing: "up" })?.id).toBe("red");
    expect(trainerBlockCells([r])).toContainEqual({ x: r.x, y: r.y });
  });
  it("전당 기록판 글에 칭호가 붙는다", () => {
    const e = { id: 1, name: "앨리스", clearedAtMs: 0, party: [], mine: false, redBeaten: true as const };
    expect(hallDetail(e)).toContain("레드를 이긴 트레이너");
    expect(hallDetail({ ...e, redBeaten: undefined as never })).not.toContain("레드");
  });
});
