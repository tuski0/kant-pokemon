import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { mapToScene, parseMap, validateMap } from "../src/gridmap.js";
import { buildCollision, type TownScene } from "../src/town.js";
import { renderTown } from "../scripts/render.js";

const map = parseMap(readFileSync(fileURLToPath(new URL("../maps/tc-4.map", import.meta.url)), "utf8"));

describe("HGSS 19번도로 바다", () => {
  it("파란 물결을 원본 바다 타일에서 그린다", () => {
    const scene: TownScene = { w: 1, h: 1, ground: [["grassHgss"]], auto: [["ocean"]], decals: [], stretches: [], objects: [] };
    const image = renderTown(scene);
    const colors = new Set<string>();
    for (let i = 0; i < image.data.length; i += 4) colors.add([...image.data.slice(i, i + 3)].join(","));
    expect(colors.has("16,104,224")).toBe(true);
    expect(colors.size).toBeGreaterThan(1);
    expect(buildCollision(scene)[0]).toBe("~");
  });
  it("바다 바위는 물 위에 놓이며 그 영역은 막힌다", () => {
    expect(validateMap(map)).toEqual([]);
    const scene = mapToScene(map);
    const rock = scene.objects.find((o) => o.id === "oceanRock")!;
    expect(rock).toBeDefined();
    const col = buildCollision(scene);
    for (let y = rock.y; y < rock.y + 2; y++) for (let x = rock.x; x < rock.x + 2; x++) {
      expect(scene.auto[y]![x]).toBe("ocean");
      expect(col[y]![x]).toBe("#");
    }
    expect(scene.objects.some((o) => o.id === "waterfall")).toBe(false);
  });
});
