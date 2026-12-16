import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { renderTown } from "../scripts/render.js";
import { mapToScene, parseMap, type Dir } from "../src/gridmap.js";
import { readPng, type Img } from "../src/png.js";
import { buildCollision } from "../src/town.js";
import { advanceFrame, boardSurfStep, initialWalk } from "../src/walk.js";

const root = dirname(fileURLToPath(import.meta.url));
const directions: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

function field(id: string, keepRocks = false) {
  const m = parseMap(readFileSync(join(root, "../maps", "jh-" + id + ".map"), "utf8"));
  const scene = mapToScene(m);
  const collision = buildCollision(scene);
  if (keepRocks) {
    for (const { x, y } of m.rocks) {
      const row = collision[y]!;
      collision[y] = row.slice(0, x) + "#" + row.slice(x + 1);
    }
  }

  // 실제 걷기 시작과 도착 프레임을 모두 실행한다. 물에 들어갈 때만 승선을 요청한다.
  const step = (x: number, y: number, dir: Dir): [number, number] | null => {
    const world = { collision, heights: scene.heights, surf: collision[y]?.[x] === "~" };
    const input = { dir, run: false, bike: false };
    const from = initialWalk(x, y, dir);
    const [dx, dy] = directions[dir];
    const start = !world.surf && collision[y + dy]?.[x + dx] === "~"
      ? boardSurfStep(from, world, { x: x + dx, y: y + dy })
      : advanceFrame(from, world, input, 1, () => true).state;
    if (!start?.move) return null;
    const end = advanceFrame(start, world, input, start.move.duration - start.move.elapsed, () => true).state;
    return [end.x, end.y];
  };
  return { m, scene, collision, step };
}

describe("성도 지형: 계단과 절벽", () => {
  for (const [id, stairs, cliffs] of [
    ["4-up", [[23, 10, 13], [42, 9, 11], [27, 23, 26], [20, 31, 34], [41, 26, 29]],
      [[24, 5, 6], [43, 6, 7], [31, 20, 21], [18, 28, 29], [42, 23, 25]]],
    ["5-cave-2f", [[7, 4, 8], [30, 9, 13], [15, 13, 17], [22, 18, 21]],
      [[12, 28, 29], [12, 30, 31]]],
  ] as const) {
    it(id + ": 계단 두 열은 각각 양방향, 수직 벽은 양쪽에서 차단", () => {
      const { step } = field(id);
      for (const [left, top, bottom] of stairs) {
        for (const x of [left, left + 1]) for (let y: number = top; y < bottom; y++) {
          expect(step(x, y, "down"), x + "," + y).toEqual([x, y + 1]);
          expect(step(x, y + 1, "up"), x + "," + (y + 1)).toEqual([x, y]);
        }
      }
      for (const [x, y, below] of cliffs) {
        expect(step(x, y, "down")).toBeNull();
        expect(step(x, below, "up")).toBeNull();
      }
    });
  }

  it("28·33번도로와 몰타르산 턱은 지정 방향으로만 넘는다", () => {
    const east = field("r28").step;
    expect(east(8, 21, "right")).toEqual([10, 21]);
    expect(east(10, 21, "left")).toBeNull();
    const west = field("r33").step;
    for (const y of [12, 13, 14]) {
      expect(west(14, y, "left")).toEqual([12, y]);
      expect(west(12, y, "right")).toBeNull();
    }
    const south = field("4-up").step;
    for (const x of [46, 47]) {
      expect(south(x, 27, "down")).toEqual([x, 29]);
      expect(south(x, 29, "up")).toBeNull();
    }
  });

  it("못가의 석순에는 하선 불가, 낮은 물가와 지하 서쪽 물가는 왕복 가능", () => {
    const up = field("4-up").step;
    for (const x of [38, 39, 40, 41]) expect(up(x, 14, "up")).toBeNull();
    expect(up(42, 14, "up")).toEqual([42, 13]);
    expect(up(42, 13, "down")).toEqual([42, 14]);
    const base = field("4-base");
    expect(base.collision[49]!.slice(27, 36)).toBe("#########");
    expect(base.step(26, 47, "right")).toEqual([27, 47]);
    expect(base.step(27, 47, "left")).toEqual([26, 47]);
  });
});

describe("성도 지형: 석순·바위와 인접 통로", () => {
  it("고정 장애물과 아이템은 겹치지 않는다", () => {
    for (const [id, rocks] of [
      ["4-up", [[26, 5]]], ["4-low", [[13, 34], [14, 37], [22, 40], [27, 42], [57, 35], [66, 57], [66, 58]]],
      ["5", [[17, 1]]], ["5-up", [[12, 33], [13, 34]]], ["5-cave-2f", [[18, 31]]], ["dark-1", [[43, 14], [53, 15]]],
      ["dark-2", [[15, 11], [19, 13]]], ["union-1f", [[4, 43], [28, 50], [30, 53], [19, 56], [30, 56]]],
      ["union-b1f", [[24, 22]]], ["union-b1f-s", [[4, 3]]], ["union-b2f", [[11, 4], [31, 24]]],
    ] as const) {
      const { m, collision } = field(id);
      for (const [x, y] of rocks) expect(collision[y]![x], id + ": " + x + "," + y).toBe("#");
      for (const { x, y } of m.pickups) expect(collision[y]![x], id + ": " + x + "," + y).not.toBe("#");
    }
  });

  it("석순 아래 길과 어둠의동굴 비탈은 끊기지 않는다", () => {
    for (const [id, x1, x2, y] of [
      ["union-1f", 21, 24, 26], ["union-1f", 19, 21, 57], ["5-cave-1f", 28, 30, 22],
      ["4-low", 20, 22, 34], ["dark-2", 13, 15, 15], ["dark-2", 13, 15, 16],
    ] as const) {
      const { step } = field(id);
      for (let x: number = x1; x < x2; x++) {
        expect(step(x, y, "right")).toEqual([x + 1, y]);
        expect(step(x + 1, y, "left")).toEqual([x, y]);
      }
    }
    const { step } = field("4-low");
    expect(step(27, 39, "down")).toEqual([27, 40]);
    expect(step(27, 40, "right")).toEqual([28, 40]);
    for (let y = 40; y < 44; y++) expect(step(28, y, "down")).toEqual([28, y + 1]);
    expect(step(45, 46, "up")).toEqual([45, 45]);
    expect(step(45, 45, "right")).toEqual([46, 45]);
  });

  it("은빛산 2층: 바위가 모두 있어도 1층에서 전 출구에 도달하고 3층에서 돌아온다", () => {
    const { m, step } = field("5-cave-2f", true);
    const cleared = field("5-cave-2f").step;
    for (const [x, y] of [[39, 5], [39, 6], [3, 18]] as const) {
      const dir = x === 39 ? "right" : "left";
      const from = x === 39 ? 38 : 4;
      expect(step(from, y, dir)).toBeNull();
      expect(cleared(from, y, dir)).toEqual([x, y]);
    }
    const exits = m.warps.map(p => p.x + "," + p.y);
    for (const start of ["21,4", "21,31"]) {
      const reached = new Set([start]);
      for (const key of reached) {
        if (exits.includes(key)) continue;
        const [x, y] = key.split(",").map(Number);
        for (const dir of Object.keys(directions) as Dir[]) {
          const next = step(x!, y!, dir);
          if (next) reached.add(next.join(","));
        }
      }
      for (const exit of exits) expect(reached.has(exit), start + " → " + exit).toBe(true);
    }
  });

  it("은빛산 아래 산허리: 바위깨기 전후 통로와 바위 아래 잔상", () => {
    const intact = field("5", true);
    const clear = field("5");
    expect(intact.step(5, 24, "up")).toBeNull();
    expect(clear.step(5, 24, "up")).toEqual([5, 23]);
    const img = renderTown(clear.scene);
    const at = (y: number) => {
      const i = ((y * 32 + 16) * img.w + 5 * 32 + 16) * 4;
      return Array.from(img.data.subarray(i, i + 4));
    };
    expect(at(24)).toEqual(at(22));
    expect(at(24)[3]).toEqual(255);
  });

  it("최종 렌더: 고정 바위·절벽은 불투명하게 남고 통로와 깨진 자리는 바닥으로 보인다", () => {
    const { m, scene } = field("5-cave-2f");
    const bg = m.bg!;
    const raw = readPng(join(root, "../../../data/assets", bg.file));
    const rendered = renderTown(scene);
    const pixel = (img: Img, x: number, y: number) => {
      const i = (y * img.w + x) * 4;
      return Array.from(img.data.subarray(i, i + 4));
    };
    const before = (x: number, y: number, dy = 8) => pixel(raw, bg.sx + x * 16 + 8, bg.sy + y * 16 + dy);
    const after = (x: number, y: number, dy = 8) => pixel(rendered, x * 32 + 16, y * 32 + dy * 2);
    const ground = before(4, 22);
    expect(ground[3]).toBe(255);
    for (const [x, y, dy] of [[3, 16, 8], [39, 16, 8], [12, 31, 1], [6, 6, 8]] as const) {
      expect(after(x, y, dy)).toEqual(before(x, y, dy));
      expect(after(x, y, dy)).not.toEqual(ground);
      expect(after(x, y, dy)[3]).toBe(255);
    }
    for (const [x, y] of [[4, 16], [3, 18], [38, 4], [38, 30]] as const) {
      expect(before(x, y)).not.toEqual(ground);
      expect(after(x, y)).toEqual(ground);
    }
    expect(after(23, 4)).toEqual(before(25, 4));
    expect(after(23, 4)).not.toEqual(before(23, 4));
    // 워프 불빛 바로 앞도 청색 석순 대신 인접 층 출구와 같은 빛으로 이어진다.
    expect(after(38, 17)).toEqual(before(38, 8));
    expect(after(38, 17)).not.toEqual(before(38, 17));
  });
});
