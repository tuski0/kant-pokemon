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
  it("게이트의 출입구와 막힌 영역을 구분한다", () => {
    const scene = mapToScene(map);
    scene.objects.push({ id: "routeGate", x: 2, y: 0 });
    const collision = buildCollision(scene);
    expect(collision[7]!.slice(2, 9)).toBe("##..###");
    expect(collision[4]!.slice(2, 9)).toBe("##..###");
  });
  it("여러 칸 소품의 충돌 범위를 적용한다", () => {
    const scene = mapToScene(map);
    scene.objects.push({ id: "bench", x: 2, y: 2 }, { id: "woodenSteps", x: 2, y: 4 }, { id: "waterfall", x: 8, y: 2 });
    const collision = buildCollision(scene);
    expect(collision[2]!.slice(2, 6)).toBe("####");
    expect(collision[4]!.slice(2, 6)).toBe("....");
    expect(collision[2]!.slice(8, 10)).toBe("~~");
  });
});
