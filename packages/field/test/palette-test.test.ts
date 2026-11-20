import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { mapToScene, parseMap, validateMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

describe("독립 팔레트 시험 지도", () => {
  const map = parseMap(readFileSync(fileURLToPath(new URL("../maps/_palette-test.map", import.meta.url)), "utf8"));
  it("독립적으로 유효하고 타일 충돌이 적용된다", () => {
    expect(validateMap(map)).toEqual([]);
    expect(map.connects).toEqual([]);
    const collision = buildCollision(mapToScene(map));
    expect(collision[3]![2]).toBe("."); // 아스팔트
    expect(collision[3]![4]).toBe("#"); // 가로등
    expect(collision[5]![7]).toBe("~"); // 바다
  });
});
