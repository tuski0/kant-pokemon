import { describe, expect, it } from "vitest";
import type { HallEntry } from "@kant/shared";
import { hallArt, hallDate, hallDetail, hallSteps } from "./hall";

const entry = (over: Partial<HallEntry> = {}): HallEntry => ({
  id: 1, name: "앨리스", clearedAtMs: Date.UTC(2026, 11, 14, 16, 0), mine: true,
  party: [{ speciesId: 149, nameKo: "망나뇽", level: 90 }, { speciesId: 25, nameKo: "피카츄", level: 88, shiny: true }], ...over,
});

describe("명예의 전당 표시", () => {
  it("날짜는 KST 기준이다(UTC 16시 = 다음 날 01시)", () => {
    expect(hallDate(Date.UTC(2026, 11, 14, 16, 0))).toBe("2026.12.15");
  });
  it("이로치는 /sprites/shiny 그림을 쓴다", () => {
    expect(hallArt(entry().party[0]!)).toBe("/sprites/149.png");
    expect(hallArt(entry().party[1]!)).toBe("/sprites/shiny/25.png");
  });
  it("장면은 소개 → 파티 한 마리씩 → 기록 완료이고, 첫 우승이면 보상 안내가 마지막에 붙는다", () => {
    const plain = hallSteps(entry());
    expect(plain).toHaveLength(1 + 2 + 1);
    expect(plain[1]).toMatchObject({ art: "/sprites/149.png", caption: "망나뇽 Lv.90" });
    expect(plain[3]!.text).toContain("명예의 전당에 기록되었다");
    const first = hallSteps(entry({ reward: { input: 20000, items: [{ item: "master-ball", nameKo: "마스터볼", qty: 1 }] } }));
    expect(first).toHaveLength(5);
    expect(first[4]!.text).toBe("첫 우승 보상으로 입력 20,000회와 마스터볼 1개를 받았다!");
  });
  it("기록판 글은 이름·날짜·파티 줄이다", () => {
    expect(hallDetail(entry())).toBe("앨리스 · 2026.12.15\n망나뇽 Lv.90 / 피카츄★ Lv.88");
  });
});
