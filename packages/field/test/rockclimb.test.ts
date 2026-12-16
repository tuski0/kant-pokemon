import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mapToScene, parseMap, rockClimbRings, stepOnGrid, validateMap, type Dir } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
import { rockClimbLines, rockClimbMove } from "../src/rockclimb.js";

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

describe("암벽오르기 줄의 양 끝 계산(rockClimbMove)", () => {
  const all = () => true;
  const vertical = [{ x0: 5, y0: 4, x1: 5, y1: 9 }];
  // 계단처럼 이어진 대각선(몰타르산 동굴 모양)
  const diagonal = [
    { x0: 73, y0: 36, x1: 73, y1: 37 },
    { x0: 72, y0: 37, x1: 72, y1: 38 },
    { x0: 71, y0: 38, x1: 71, y1: 38 },
    { x0: 70, y0: 38, x1: 70, y1: 39 },
    { x0: 69, y0: 39, x1: 69, y1: 40 },
  ];
  it("세로 암벽: 아래 끝에서 위를 보면 위 끝 바로 위 칸으로 오른다", () => {
    expect(rockClimbMove(vertical, all, { x: 5, y: 10, facing: "up" })).toEqual({ kind: "up", toX: 5, toY: 3, dir: "up" });
  });
  it("세로 암벽: 위 끝에서 아래를 보면 아래 끝 바로 아래 칸으로 내려간다", () => {
    expect(rockClimbMove(vertical, all, { x: 5, y: 3, facing: "down" })).toEqual({ kind: "down", toX: 5, toY: 10, dir: "down" });
  });
  it("암벽 앞이 아니면 null (바라보는 방향이 반대이거나 멀다)", () => {
    expect(rockClimbMove(vertical, all, { x: 5, y: 10, facing: "down" })).toBeNull();
    expect(rockClimbMove(vertical, all, { x: 5, y: 12, facing: "up" })).toBeNull();
    expect(rockClimbMove(undefined, all, { x: 5, y: 10, facing: "up" })).toBeNull();
  });
  it("대각선 암벽: 위 끝에서 시작하면 줄을 따라 아래 끝 칸으로, 아래 끝에서는 위 끝 칸으로 간다", () => {
    expect(rockClimbMove(diagonal, all, { x: 73, y: 35, facing: "down" })).toEqual({ kind: "down", toX: 69, toY: 41, dir: "down" });
    expect(rockClimbMove(diagonal, all, { x: 69, y: 41, facing: "up" })).toEqual({ kind: "up", toX: 73, toY: 35, dir: "up" });
  });
  it("실제 몰타르산 동굴 대각선: 위쪽 오른편 칸에서 왼쪽 아래 칸으로, 아래 칸에서 위로", () => {
    const m = parseMap(text("jh-4-cave"));
    const rows = text("jh-4-cave").split("ground:\n")[1]!.split("\n");
    const walkable = (x: number, y: number) => ".g".includes(rows[y]?.[x] ?? "B");
    const down = rockClimbMove(m.rockClimbs, walkable, { x: 74, y: 36, facing: "left" });
    expect(down).not.toBeNull();
    expect(down!.toY).toBeGreaterThanOrEqual(39);
    expect(walkable(down!.toX, down!.toY)).toBe(true);
    const up = rockClimbMove(m.rockClimbs, walkable, { x: down!.toX, y: down!.toY, facing: "right" });
    expect(up).toMatchObject({ toX: 74, kind: "up" });
  });
  it("끝 칸을 걸을 수 없으면 null", () => {
    expect(rockClimbMove(vertical, (x, y) => x === 5 && y === 10, { x: 5, y: 10, facing: "up" })).toBeNull();
  });
  it("세로로 넓은 암벽은 서 있는 칸과 같은 x 의 끝 칸으로 간다", () => {
    const wide = [{ x0: 2, y0: 4, x1: 4, y1: 6 }];
    expect(rockClimbMove(wide, all, { x: 4, y: 7, facing: "up" })).toEqual({ kind: "up", toX: 4, toY: 3, dir: "up" });
  });
  it("실제 지도의 모든 암벽 줄은 위·아래 끝이 있다(몰타르산 동굴 대각선 포함)", () => {
    const lines = rockClimbLines(parseMap(text("jh-4-cave")).rockClimbs);
    expect(lines.length).toBeGreaterThan(0);
    for (const id of ["jh-4-cave", "jh-4-low", "jh-5-cave-1f", "jh-5-cave-3f", "jh-5-cave-moltres"]) expect(validateMap(parseMap(text(id))), id).toEqual([]);
  });
});

it("불의 새 단상은 아래에서 걸어 올라갈 수 없고 양쪽 암벽으로만 왕복한다", () => {
  const map = parseMap(text("jh-5-cave-moltres"));
  const scene = mapToScene(map);
  const collision = buildCollision(scene);
  const dirs: Dir[] = ["up", "down", "left", "right"];
  const seen = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;
  const queue = [{ x: 11, y: 19 }];
  seen.add(key(11, 19));
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!;
    for (const dir of dirs) {
      const n = stepOnGrid(collision, p.x, p.y, dir, scene.heights);
      if (!n || seen.has(key(n.x, n.y))) continue;
      seen.add(key(n.x, n.y));
      queue.push(n);
    }
  }
  for (const x of [10, 11, 12]) {
    expect(stepOnGrid(collision, x, 18, "up", scene.heights), `단상 아래 (${x},18)`).toBeNull();
    expect(seen.has(key(x, 16))).toBe(false);
    expect(stepOnGrid(collision, x, 16, "down", scene.heights)).toBeNull();
  }
  const canWalk = (x: number, y: number) => ".g".includes(collision[y]?.[x] ?? "#");
  for (const [floorX, ledgeX, toward, back] of [[3, 10, "right", "left"], [19, 12, "left", "right"]] as const) {
    expect(seen.has(key(floorX, 12))).toBe(true);
    expect(rockClimbMove(map.rockClimbs, canWalk, { x: floorX, y: 12, facing: toward })).toMatchObject({ toX: ledgeX, toY: 15 });
    expect(rockClimbMove(map.rockClimbs, canWalk, { x: ledgeX, y: 15, facing: back })).toMatchObject({ toX: floorX, toY: 12 });
  }
});
