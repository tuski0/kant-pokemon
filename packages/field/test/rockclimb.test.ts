import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, rockClimbRings, validateMap } from "../src/gridmap.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const text = (id: string) => readFileSync(join(mapsDir, `${id}.map`), "utf8");

/** 가로 길 한가운데 막힌 칸(암벽) 하나. 양쪽 끝 exit. */
const room = (extra: string) =>
  parseMap(`id: r\nname: 방\nregion: tc\nsection: 1\nstart: 0,1\n${extra}exit: 0,1-0,1 -> pending 왼쪽\nexit: 7,1-7,1 -> pending 오른쪽\nground:\nffffffff\n...f....\nffffffff\nend\n`);

describe("암벽오르기 암벽(rockclimb:, 표시용)", () => {
  it("지도 줄을 읽는다", () => {
    expect(room("rockclimb: 3,1-3,1\n").rockClimbs).toEqual([{ x0: 3, y0: 1, x1: 3, y1: 1 }]);
    expect(() => parseMap(text("jh-5-cave-3f").replace("rockclimb: 14,5-14,19", "rockclimb: 14,5"))).toThrow(/rockclimb 형식/);
  });
  it("암벽이 없으면 막힌 칸 때문에 반대편 출구에 못 간다", () => {
    expect(validateMap(room("")).join()).toContain("에 갈 수 없다");
  });
  it("암벽 둘레의 걸을 수 있는 칸은 이어진 것으로 보고 검증을 통과한다", () => {
    expect(validateMap(room("rockclimb: 3,1-3,1\n"))).toEqual([]);
  });
  it("걸을 수 있는 칸이 암벽 칸이면 오류", () => {
    expect(validateMap(room("rockclimb: 2,1-2,1\n")).join()).toContain("막힌 칸이어야 한다");
  });
  it("닿는(모서리 포함) 암벽 직사각형은 한 암벽으로 묶인다(대각선 길)", () => {
    const rings = rockClimbRings(
      [
        { x0: 1, y0: 1, x1: 1, y1: 1 },
        { x0: 2, y0: 2, x1: 2, y1: 2 },
        { x0: 10, y0: 10, x1: 10, y1: 10 },
      ],
      () => true,
    );
    expect(rings).toHaveLength(2);
    expect(rings.some((r) => r.has("0,1") && r.has("3,2"))).toBe(true);
  });
  it("실제 동굴 지도의 암벽이 검증을 통과한다", () => {
    for (const id of ["jh-4-cave", "jh-4-low", "jh-5-cave-1f", "jh-5-cave-3f", "jh-5-cave-moltres"]) {
      const m = parseMap(text(id));
      expect(m.rockClimbs.length, id).toBeGreaterThan(0);
      expect(validateMap(m), id).toEqual([]);
    }
  });
});
