import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap, mapToScene, stepOnGrid, type GridMap } from "../src/gridmap.js";
import { buildCollision, wallKinds } from "../src/town.js";

/** 작은 시험 지도(10x8, 시작 (4,3)). heights 가 있으면 height 블록을 붙인다. */
function small(rows: string[], heights?: string[], extra = ""): GridMap {
  const h = heights ? `height:\n${heights.join("\n")}\nend\n` : "";
  return parseMap(`id: t\nname: 시험\nregion: tc\nsection: 1\nstart: 4,3\n${extra}ground:\n${rows.join("\n")}\nend\n${h}`);
}
const errs = (m: GridMap) => validateMap(m).filter((e) => !e.includes("연결·출구가 아니다")).join("\n");

const FLAT = Array.from({ length: 8 }, () => "..........");
const cell = (rows: string[], x: number, y: number, c: string) => rows.map((r, j) => (j === y ? r.slice(0, x) + c + r.slice(x + 1) : r));
/** 위 3줄(0~2)이 높이 1, 나머지 0. */
const HEIGHTS = ["1111111111", "1111111111", "1111111111", "0000000000", "0000000000", "0000000000", "0000000000", "0000000000"];

describe("높이층: 이동 규칙(stepOnGrid)", () => {
  // 가운데 열 x=2: 위(y0~1)는 높이 1, 아래(y3~)는 0. 계단 두 칸이 (2,1)(2,2)에 있다.
  const col = ["...", "...", ".^.", "...", "..."].map((r) => r);
  const heights = [[1, 1, 1], [1, 1, 1], [1, 1, 1], [0, 0, 0], [0, 0, 0]];
  const stairCol = ["...", ".^.", ".^.", "...", "..."];
  it("높이가 다른 평범한 칸으로는 바로 못 간다", () => {
    expect(stepOnGrid(col, 0, 2, "down", heights)).toBeNull();
    expect(stepOnGrid(col, 0, 3, "up", heights)).toBeNull();
    expect(stepOnGrid(col, 0, 1, "down", heights)).toEqual({ x: 0, y: 2 }); // 같은 높이는 간다
  });
  it("높이를 안 주면(heights 없음) 예전처럼 걷는다", () => {
    expect(stepOnGrid(col, 0, 2, "down")).toEqual({ x: 0, y: 3 });
  });
  it("계단으로는 위아래로 한 단씩 오르내린다", () => {
    expect(stepOnGrid(stairCol, 1, 3, "up", heights)).toEqual({ x: 1, y: 2 }); // 아래 땅 -> 계단 아래 칸(높이 차 1)
    expect(stepOnGrid(stairCol, 1, 2, "up", heights)).toEqual({ x: 1, y: 1 });
    expect(stepOnGrid(stairCol, 1, 1, "up", heights)).toEqual({ x: 1, y: 0 });
    expect(stepOnGrid(stairCol, 1, 2, "down", heights)).toEqual({ x: 1, y: 3 }); // 내려감
  });
  it("계단 칸으로 옆에서 들어갈 때는 높이가 같아야 한다", () => {
    expect(stepOnGrid(stairCol, 0, 2, "right", heights)).toEqual({ x: 1, y: 2 }); // 같은 높이 1
    expect(stepOnGrid(stairCol, 0, 3, "right", heights)).toEqual({ x: 1, y: 3 });
    const h2 = heights.map((r) => [...r]);
    h2[2]![1] = 0; // 계단 칸 높이를 0 으로 하면 높이 1 인 옆 칸에서는 못 들어온다
    expect(stepOnGrid(stairCol, 0, 2, "right", h2)).toBeNull();
  });
  it("높이 차가 2 이상이면 계단으로도 못 간다", () => {
    const h = [[0], [2], [2]];
    expect(stepOnGrid([".", "^", "."], 0, 0, "down", h)).toBeNull();
  });
  it("턱: 같은 높이에서 들어가 같거나 낮은 칸으로 내려선다. 높은 칸으로는 못 간다", () => {
    const c = [".", ".", "v", ".", "."];
    const flat = [[1], [1], [1], [0], [0]];
    expect(stepOnGrid(c, 0, 1, "down", flat)).toEqual({ x: 0, y: 3 }); // 높이 1 -> 0
    expect(stepOnGrid(c, 0, 3, "up", flat)).toBeNull(); // 반대쪽
    const rising = [[0], [0], [0], [1], [1]];
    expect(stepOnGrid(c, 0, 1, "down", rising)).toBeNull(); // 내려설 칸이 더 높다
    const mismatch = [[1], [1], [0], [0], [0]];
    expect(stepOnGrid(c, 0, 1, "down", mismatch)).toBeNull(); // 들어가는 쪽과 턱 높이가 다르다
  });
  it("건물 문 칸은 높이와 상관없이 들어가고 나온다", () => {
    const c = ["D", "."];
    const h = [[2], [1]];
    expect(stepOnGrid(c, 0, 1, "up", h)).toEqual({ x: 0, y: 0 });
    expect(stepOnGrid(c, 0, 0, "down", h)).toEqual({ x: 0, y: 1 });
  });
});

describe("높이층: 벽면·충돌", () => {
  it("높은 단 남쪽 가장자리 2칸이 벽면(foot, top)이고 막힌다", () => {
    const m = small(FLAT, HEIGHTS);
    const scene = mapToScene(m);
    const walls = wallKinds(scene);
    expect(walls[2]![5]).toBe("foot");
    expect(walls[1]![5]).toBe("top");
    expect(walls[0]![5]).toBeNull();
    expect(walls[3]![5]).toBeNull();
    const col = buildCollision(scene);
    expect(col[1]![5]).toBe("#");
    expect(col[2]![5]).toBe("#");
    expect(col[0]![5]).toBe(".");
  });
  it("계단 칸은 벽이 아니고 충돌 문자 '^' 이며, 계단 위 칸은 벽 윗줄이 되지 않는다", () => {
    const m = small(cell(cell(FLAT, 4, 1, "^"), 4, 2, "^"), HEIGHTS);
    const scene = mapToScene(m);
    const walls = wallKinds(scene);
    expect(walls[1]![4]).toBeNull();
    expect(walls[2]![4]).toBeNull();
    const col = buildCollision(scene);
    expect(col[1]![4]).toBe("^");
    expect(col[2]![4]).toBe("^");
  });
  it("높이가 같으면 벽이 없다", () => {
    const scene = mapToScene(small(FLAT));
    expect(wallKinds(scene).flat().every((w) => w === null)).toBe(true);
  });
  it("높이 1 이상인 칸의 물체 아래 바닥은 바위 바닥이다", () => {
    const m = small(cell(FLAT, 4, 0, "o"), HEIGHTS);
    expect(mapToScene(m).ground[0]![4]).toBe("rockFloor");
    expect(mapToScene(small(cell(FLAT, 4, 5, "o"), HEIGHTS)).ground[5]![4]).toBe("grass");
  });
});

describe("높이층: 검증(BFS)", () => {
  const exitTop = "exit: 4,0-5,0 -> pending 산\n";
  it("계단이 없으면 높은 단의 출구에 못 간다", () => {
    const m = small(FLAT, HEIGHTS, exitTop);
    expect(errs(m)).toContain("에서 출구 칸 (4,0) 에 갈 수 없다");
  });
  it("계단 두 칸이 있으면 오를 수 있다", () => {
    const m = small(cell(cell(FLAT, 4, 1, "^"), 4, 2, "^"), HEIGHTS, exitTop);
    expect(errs(m)).toBe("");
  });
  it("계단이 높이 1 차이가 아니면 오류", () => {
    const tall = ["2222222222", "2222222222", "2222222222", "0000000000", "0000000000", "0000000000", "0000000000", "0000000000"];
    const m = small(cell(cell(FLAT, 4, 1, "^"), 4, 2, "^"), tall, exitTop);
    expect(errs(m)).toContain("높이가 1 차이여야 한다");
  });
  it("계단 칸 높이가 위쪽 단 높이와 다르면 오류", () => {
    const m = small(cell(cell(FLAT, 4, 1, "^"), 4, 2, "^"), ["1111111111", "1111011111", "1111111111", "0000000000", "0000000000", "0000000000", "0000000000", "0000000000"], exitTop);
    expect(errs(m)).toContain("높이는 위쪽 단 높이");
  });
  it("height 크기·숫자 오류", () => {
    expect(errs(small(FLAT, HEIGHTS.slice(1)))).toContain("height 줄 수");
    expect(errs(small(FLAT, ["11", ...HEIGHTS.slice(1)]))).toContain("height 줄 0");
    expect(errs(small(FLAT, ["9111111111", ...HEIGHTS.slice(1)]))).toContain("0~3");
  });
  it("높이층 턱: 아래로 내려서는 턱은 통과, 올라가는 턱은 오류", () => {
    // 위(y0~3) 높이 1, 턱 줄(y4)도 높이 1, 아래(y5~) 0
    const h = ["1111111111", "1111111111", "1111111111", "1111111111", "1111111111", "0000000000", "0000000000", "0000000000"];
    const ledgeRows = cell(cell(FLAT, 4, 4, "v"), 5, 4, "v");
    const ok = small(ledgeRows, h, "exit: 4,7-5,7 -> pending 아래\n");
    expect(errs(ok)).toBe("");
    const bad = small(ledgeRows, ["0000000000", "0000000000", "0000000000", "0000000000", "0000000000", "1111111111", "1111111111", "1111111111"], "exit: 4,7-5,7 -> pending 아래\n");
    expect(errs(bad)).toContain("내려설 칸이 턱보다 높다");
  });
});

describe("실제 태초 ③", () => {
  const m = parseMap(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../maps/tc-3.map"), "utf8"));
  const scene = mapToScene(m);
  it("원작 위치를 참고한 계단과 막힌 바위산을 표시한다", () => {
    const collision = buildCollision(scene);
    for (const [x, y] of [[15, 17], [13, 24], [85, 23]] as const) {
      expect(collision[y]!.slice(x, x + 2)).toBe("^^");
      expect(scene.heights![y - 1]![x]).toBe(1);
      expect(scene.heights![y + 1]![x]).toBe(0);
      expect(stepOnGrid(collision, x, y + 1, "up", scene.heights)).toEqual({ x, y });
      expect(stepOnGrid(collision, x, y, "up", scene.heights)).toEqual({ x, y: y - 1 });
      expect(stepOnGrid(collision, x, y - 1, "down", scene.heights)).toEqual({ x, y });
      expect(stepOnGrid(collision, x, y, "down", scene.heights)).toEqual({ x, y: y + 1 });
    }
    expect(new Set(m.heights.join(""))).toEqual(new Set(["0", "1", "2", "3"]));
    expect(buildCollision(scene).some((row) => row.includes("#"))).toBe(true);
  });
  it("센터 문과 통과할 수 있는 동굴 입구가 있다", () => {
    expect(m.doors.map((d) => d.interior)).toEqual(["tc-3-center"]);
    expect(m.buildings.some((b) => b.id === "cavePassage")).toBe(true);
  });
  it("시작 칸에서 동굴 문까지 걸어간다(검증 통과)", () => {
    expect(validateMap(m)).toEqual([]);
  });
});
