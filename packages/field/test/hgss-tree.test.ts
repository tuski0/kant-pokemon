import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compileMap, mapToScene, parseMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
import { renderTown } from "../scripts/render.js";

const map = parseMap(readFileSync(fileURLToPath(new URL("../maps/tc-1.map", import.meta.url)), "utf8"));

describe("HGSS 나무와 턱", () => {
  it("두꺼운 HGSS 턱과 낮은 턱은 서로 다른 그림이지만 같은 일방통행이다", () => {
    const scene = mapToScene(map);
    const thick = scene.ledges!.find((l) => l.id === "ledgeHgssDown")!;
    const thin = scene.ledges!.find((l) => l.id === "ledgeDown")!;
    expect(thick.source?.sheet).toBe("nature");
    expect(thin.source).toBeUndefined();
    const col = buildCollision(scene);
    expect(col[thick.y]![thick.x]).toBe("v");
    expect(col[thin.y]![thin.x]).toBe("v");
  });
  it("서로 다른 나무를 하나의 2×2 나무로 묶지 않는다", () => {
    const mixed = parseMap("id: mixed\nname: mixed\nregion: tc\nsection: 1\nstart: 0,0\nlegend: X = treeHgss\nground:\nTX\nXX\nend\n");
    expect(compileMap(mixed).errors.some((e) => e.includes("2x2"))).toBe(true);
  });
  it("①의 길·풀숲·나무 아래에도 HGSS 바닥을 깐다", () => {
    const scene = mapToScene(map);
    expect(scene.ground[10]![10]).toBe("grassHgss");
    expect(scene.ground[15]![15]).toBe("grassHgss");
    expect(scene.ground[10]![6]).toBe("grassHgss");
    const image = renderTown({ w: 1, h: 1, ground: [["grassHgss"]], auto: [[null]], decals: [], stretches: [], objects: [] });
    const colors = new Set<string>();
    for (let i = 0; i < image.data.length; i += 4) colors.add([...image.data.slice(i, i + 3)].join(","));
    expect(colors.has("104,208,152")).toBe(true);
  });
  it("① 지도에 HGSS 나무를 배치하고 2×2 막힘을 유지한다", () => {
    const scene = mapToScene(map);
    expect(scene.objects.some((o) => o.id === "treeHgss")).toBe(true);
    expect(scene.objects.some((o) => o.id === "tree")).toBe(false);
    const tree = scene.objects.find((o) => o.id === "treeHgss" && o.x >= 0 && o.y >= 0)!;
    const col = buildCollision(scene);
    for (let y = tree.y + 2; y <= tree.y + 3; y++)
      for (let x = tree.x + 1; x <= tree.x + 2; x++) expect(col[y]![x]).toBe("#");
  });
  it("나무 원본에 딸린 초록 바닥은 다른 바닥 위에 그리지 않는다", () => {
    const scene = { w: 5, h: 5, ground: Array.from({ length: 5 }, () => Array(5).fill("sand" as const)), auto: Array.from({ length: 5 }, () => Array(5).fill(null)), decals: [], stretches: [], objects: [{ id: "treeHgss" as const, x: 0, y: 0 }] };
    const image = renderTown(scene);
    const background = renderTown({ ...scene, objects: [] });
    // 나무 그림 위쪽은 투명해야 이웃 나무의 잘린 사각형이 나타나지 않는다.
    for (let x = 32; x < 96; x++) {
      const i = (32 * image.w + x) * 4;
      expect([...image.data.slice(i, i + 4)]).toEqual([...background.data.slice(i, i + 4)]);
    }
    let leaves = 0;
    for (let i = 0; i < image.data.length; i += 4) {
      const r = image.data[i]!, g = image.data[i + 1]!, b = image.data[i + 2]!;
      if (g > r && g > b && b < 80) leaves++;
      expect(r === 112 && g === 216 && b === 168).toBe(false);
    }
    expect(leaves).toBeGreaterThan(100);
  });
});
