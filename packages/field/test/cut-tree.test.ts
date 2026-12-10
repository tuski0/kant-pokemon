import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MapSyntaxError, parseMap, validateMap } from "../src/gridmap.js";
import { drawCutTree, TREE_CUT_SIZE } from "../src/tree-cut.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");

/** 가로 한 줄 길 한가운데 칸(3,1)만 열려 있는 방. 양쪽 끝(0,1)·(6,1)은 exit 로 이어 도달 검사를 건다. */
const corridor = (extra: string, rows = ["fffffff", "......."  , "fffffff"]) =>
  parseMap(`id: c\nname: 길\nregion: tc\nsection: 1\nstart: 0,1\n${extra}exit: 0,1-0,1 -> pending 왼쪽\nexit: 6,1-6,1 -> pending 오른쪽\nground:\n${rows.join("\n")}\nend\n`);

describe("tree 줄", () => {
  it("칸을 읽는다(여러 줄 가능)", () => {
    const m = corridor("tree: 3,1\ntree: 4,1\n");
    expect(m.cutTrees).toEqual([{ x: 3, y: 1 }, { x: 4, y: 1 }]);
  });
  it("형식이 틀리면 예외", () => {
    expect(() => corridor("tree: 3\n")).toThrow(MapSyntaxError);
  });
  it("걸을 수 있는 칸이면 오류가 없고, 통과 가능으로 보아 도달 검사도 통과한다", () => {
    expect(validateMap(corridor("tree: 3,1\n"))).toEqual([]);
  });
  it("걸을 수 없는 칸·지도 밖·중복은 오류", () => {
    expect(validateMap(corridor("tree: 3,0\n")).join("\n")).toContain("걸을 수 있는 땅 칸이어야 한다");
    expect(validateMap(corridor("tree: 9,9\n")).join("\n")).toContain("지도 밖");
    expect(validateMap(corridor("tree: 3,1\ntree: 3,1\n")).join("\n")).toContain("둘 이상");
  });
  it("tc-3 에 (90,7) 한 그루가 있고 그 칸은 걸을 수 있는 땅이다", () => {
    const tc3 = parseMap(readFileSync(join(mapsDir, "tc-3.map"), "utf8"));
    expect(tc3.cutTrees).toEqual([{ x: 90, y: 7 }]);
    expect(validateMap(tc3)).toEqual([]);
  });
  it("다른 지도에는 아직 나무가 없다(연두 ② 32번도로·④ 42번도로·28번도로의 풀베기 나무 하나씩은 예외)", () => {
    for (const f of readdirSync(mapsDir).filter((n) => n.endsWith(".map") && n !== "tc-3.map" && n !== "jh-2.map" && n !== "jh-4.map" && n !== "jh-r28.map"))
      expect(parseMap(readFileSync(join(mapsDir, f), "utf8")).cutTrees).toEqual([]);
    expect(parseMap(readFileSync(join(mapsDir, "jh-2.map"), "utf8")).cutTrees).toEqual([{ x: 16, y: 30 }]);
    expect(parseMap(readFileSync(join(mapsDir, "jh-4.map"), "utf8")).cutTrees).toEqual([{ x: 41, y: 17 }]);
    expect(parseMap(readFileSync(join(mapsDir, "jh-r28.map"), "utf8")).cutTrees).toEqual([{ x: 8, y: 13 }]);
  });
});

describe("풀베기 나무 그림", () => {
  it("24x24 이고 투명 바탕에 불투명 픽셀이 있다", () => {
    const img = drawCutTree();
    expect(img.w).toBe(TREE_CUT_SIZE);
    expect(img.h).toBe(TREE_CUT_SIZE);
    let opaque = 0;
    for (let i = 3; i < img.data.length; i += 4) if (img.data[i] === 255) opaque++;
    expect(opaque).toBeGreaterThan(150);
    expect(img.data[3]).toBe(0); // 왼쪽 위 모서리는 비어 있다
  });
});
