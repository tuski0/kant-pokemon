import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { layoutAll, mapToScene, mergeScenes, parseMap, stepOnGrid, type Dir } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
import { advance, initialWalk, type WalkInput } from "../src/walk.js";

const maps = ["jh-1", "jh-2", "jh-3", "jh-4", "jh-4-cave", "jh-4-up", "jh-4-low", "jh-4-base", "jh-dark-1", "jh-dark-2", "jh-goldenrod", "jh-r33", "jh-r35", "jh-5", "jh-5-up", "jh-r28", "jh-5-top", "jh-5-cave-1f", "jh-5-cave-2f", "jh-5-cave-3f", "jh-5-cave-belt", "jh-5-cave-moltres", "jh-town", "jh-union-1f", "jh-union-b1f", "jh-union-b1f-s", "jh-union-b2f", "jh-windpond", "jh-windpond-trail", "plaza", "tc-1", "tc-town", "tc-2-link-h", "tc-2-link-v", "tc-2", "tc-3-link", "tc-3", "tc-4-link-a", "tc-4-link-h", "tc-4-link-b", "tc-4", "tc-cave-1", "champion-road-1", "champion-road-2", "champion-road-3", "indigo-plateau"].map((id) => parseMap(readFileSync(fileURLToPath(new URL(`../maps/${id}.map`, import.meta.url)), "utf8")));
const layout = layoutAll(maps, "tc-town");
const merged = mergeScenes(maps.map((m) => ({ scene: mapToScene(m), origin: layout.origins.get(m.id)! })));
const world = { collision: buildCollision(merged.scene), heights: merged.scene.heights };
const point = (id: string, x: number, y: number) => {
  const origin = layout.origins.get(id)!;
  return { x: origin.x + x - merged.offset.x, y: origin.y + y - merged.offset.y };
};
const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;
const directions: Dir[] = ["up", "down", "left", "right"];

// 워프: 월드 좌표. 워프 칸에 도착하면 도착 칸으로 옮겨 선다.
const warpMap = new Map<string, { x: number; y: number }>(
  maps.flatMap((m) => m.warps.map((w) => [key(point(m.id, w.x, w.y)), point(w.target, w.to.x, w.to.y)] as const)),
);
type Step = Dir | { warpTo: { x: number; y: number } };

/** 걸음과 워프로 이어진 경로(BFS). 워프 칸으로 걸어 들어가면 그 도착 칸이 다음 걸음의 출발점이다. */
function findRoute(from: { x: number; y: number }, to: { x: number; y: number }): Step[] {
  const queue = [from];
  const previous = new Map<string, { from: string; step: Step } | null>([[key(from), null]]);
  for (let i = 0; i < queue.length && !previous.has(key(to)); i++) {
    const current = queue[i]!;
    for (const dir of directions) {
      let next = stepOnGrid(world.collision, current.x, current.y, dir, world.heights);
      if (!next || previous.has(key(next))) continue;
      previous.set(key(next), { from: key(current), step: dir });
      const dest = warpMap.get(key(next));
      if (dest) {
        if (previous.has(key(dest))) continue;
        previous.set(key(dest), { from: key(next), step: { warpTo: dest } });
        next = dest;
      }
      queue.push(next);
    }
  }
  const result: Step[] = [];
  let at = key(to);
  while (at !== key(from)) {
    const step = previous.get(at);
    if (!step) throw new Error(`걸을 수 있는 경로가 없다: ${key(from)} -> ${key(to)}`);
    result.push(step.step);
    at = step.from;
  }
  return result.reverse();
}


describe("광장과 태초마을의 실제 걷기 로직(동굴 워프 포함)", () => {
  for (const [fromId, from, toId, to] of [
    ["plaza", { x: 11, y: 29 }, "tc-town", { x: 14, y: 0 }],
    ["tc-town", { x: 14, y: 0 }, "plaza", { x: 11, y: 29 }],
    ["tc-town", { x: 0, y: 12 }, "tc-3", { x: 10, y: 31 }],
    ["tc-3", { x: 10, y: 31 }, "tc-town", { x: 0, y: 12 }],
    ["tc-town", { x: 0, y: 12 }, "tc-3", { x: 90, y: 6 }],
    // 동굴 입구(워프) -> 동굴 -> 출구(워프) -> ④, 그리고 반대로
    ["tc-3", { x: 90, y: 7 }, "tc-cave-1", { x: 50, y: 1 }],
    ["tc-cave-1", { x: 50, y: 1 }, "tc-3", { x: 90, y: 7 }],
    ["tc-3", { x: 90, y: 7 }, "tc-4", { x: 19, y: 4 }],
    ["tc-4", { x: 19, y: 4 }, "tc-3", { x: 90, y: 7 }],
    ["tc-3", { x: 90, y: 7 }, "tc-4", { x: 19, y: 17 }],
    ["tc-4", { x: 19, y: 17 }, "tc-3", { x: 90, y: 7 }],
    ["plaza", { x: 20, y: 21 }, "tc-4", { x: 19, y: 17 }],
    ["tc-4", { x: 19, y: 17 }, "plaza", { x: 20, y: 21 }],
    ["tc-town", { x: 0, y: 12 }, "tc-3", { x: 85, y: 11 }],
    ["tc-3", { x: 90, y: 6 }, "tc-town", { x: 0, y: 12 }],
    ...([[15,17], [13,24], [85,23]] as const).flatMap(([x, y]) => [
      ["tc-town", { x: 0, y: 12 }, "tc-3", { x, y: y - 1 }] as const,
      ["tc-town", { x: 0, y: 12 }, "tc-3", { x, y: y + 1 }] as const,
    ]),
  ] as const) {
    it(`${fromId}에서 ${toId}까지 끊김 없이 걷는다`, () => {
      const start = point(fromId, from.x, from.y);
      const end = point(toId, to.x, to.y);
      const route = findRoute(start, end);
      expect(route.length).toBeGreaterThan(20);
      let state = initialWalk(start.x, start.y);
      const released: WalkInput = { dir: null, run: false, bike: false };
      for (const dir of route) {
        if (typeof dir !== "string") {
          state = initialWalk(dir.warpTo.x, dir.warpTo.y);
          continue;
        }
        state = advance(state, world, { ...released, dir }, 120);
        state = advance(state, world, released, 1000);
      }
      expect({ x: state.x, y: state.y, move: state.move }).toEqual({ ...end, move: null });
    });
  }
});

it.each([0, 1])("바람못들길 %i번 차선은 꺾이는 나무 데크로 49걸음씩 왕복한다", (lane) => {
  const south = point("plaza", 26 + lane, 1);
  const north = point("jh-windpond", 10 + lane, 12);
  let state = initialWalk(south.x, south.y);
  const stop: WalkInput = { dir: null, run: false, bike: false };
  const from = (x: number, y: number) => point("jh-windpond-trail", x + lane, y);
  // 열매나무는 앱에서 동적으로 막으므로 그 앞 길도 두 차선 모두 열려 있어야 한다.
  const { x: berryX, y: berryY } = point("jh-windpond-trail", 19, 19);
  const enter: [Dir, number, { x: number; y: number }][] = [
    ["up", 1, from(13, 30)],
    ["up", 5 + lane, from(13, 25 - lane)],
    ["right", 4, from(17, 25 - lane)],
    ["up", 8, from(17, 17 - lane)],
    ["left", 9, from(8, 17 - lane)],
    ["up", 8, from(8, 9 - lane)],
    ["right", 5, from(13, 9 - lane)],
    ["up", 9 - lane, north],
  ];
  const leave: [Dir, number, { x: number; y: number }][] = [
    ["down", 1, from(13, 1)],
    ["down", 8 - lane, from(13, 9 - lane)],
    ["left", 5, from(8, 9 - lane)],
    ["down", 8, from(8, 17 - lane)],
    ["right", 9, from(17, 17 - lane)],
    ["down", 8, from(17, 25 - lane)],
    ["left", 4, from(13, 25 - lane)],
    ["down", 6 + lane, south],
  ];
  for (const legs of [enter, leave]) {
    expect(legs.reduce((sum, [, n]) => sum + n, 0)).toBe(49);
    for (const [dir, n, target] of legs) {
      for (let i = 0; i < n; i++) {
        const was = key(state);
        state = advance(state, world, { ...stop, dir }, 120);
        state = advance(state, world, stop, 1000);
        const dest = warpMap.get(key(state));
        if (dest) state = initialWalk(dest.x, dest.y);
        expect(key(state)).not.toBe(was);
        expect(world.collision[state.y]![state.x]).toBe(".");
        expect(key(state)).not.toBe(key({ x: berryX, y: berryY }));
      }
      expect(key(state)).toBe(key(target));
    }
  }
});

describe("32번도로 동쪽 절벽 아래의 줍기", () => {
  it("도라지시티에서 절벽을 통과하지 않고 슈퍼볼 옆까지 걸어갈 수 있다", () => {
    const route32 = maps.find((m) => m.id === "jh-2")!;
    const ball = route32.pickups.find((p) => p.id === "jh2-great-ball")!;
    const approach = point("jh-2", ball.x - 1, ball.y);
    const target = point("jh-2", ball.x, ball.y);
    expect(findRoute(point("jh-town", 45, 68), approach).length).toBeGreaterThan(30);
    expect(stepOnGrid(world.collision, approach.x, approach.y, "right", world.heights)).toEqual(target);
    const cliffEdge = point("jh-2", 31, 34);
    expect(stepOnGrid(world.collision, cliffEdge.x, cliffEdge.y, "down", world.heights)).toBeNull();
  });
});

it("은빛산 1층 작은 방은 물가 계단으로 왕복하고 위쪽 바위로 들어갈 수 없다", () => {
  const field = "jh-5-cave-1f";
  const at = (x: number, y: number) => point(field, x, y);
  const step = (x: number, y: number, dir: Dir, surf = false) => {
    const p = at(x, y);
    return stepOnGrid(world.collision, p.x, p.y, dir, world.heights, surf);
  };
  const roomDoor = point("jh-5-cave-belt", 6, 10);
  expect(warpMap.get(key(roomDoor))).toEqual(at(34, 38));
  expect(warpMap.get(key(at(34, 37)))).toEqual(point("jh-5-cave-belt", 6, 9));
  expect(step(34, 35, "down")).toBeNull();
  for (const x of [32, 33]) {
    expect(step(x, 42, "up", true)).toMatchObject(at(x, 41));
    expect(step(x, 41, "up")).toMatchObject(at(x, 40));
    expect(step(x, 40, "up")).toMatchObject(at(x, 39));
    expect(step(x, 39, "down")).toMatchObject(at(x, 40));
    expect(step(x, 40, "down")).toMatchObject(at(x, 41));
    expect(step(x, 41, "down")).toBeNull();
    expect(step(x, 41, "down", true)).toMatchObject(at(x, 42));
  }
  expect(step(34, 39, "up")).toMatchObject(at(34, 38));
  expect(step(34, 38, "up")).toMatchObject(at(34, 37));
  expect(step(34, 38, "down")).toMatchObject(at(34, 39));
  expect(step(34, 39, "left")).toMatchObject(at(33, 39));
  expect(step(31, 39, "down")).toBeNull();
  expect(step(34, 39, "down")).toBeNull();
});

it("은빛산 2층에서 그림에 있는 2칸 너비 돌계단을 양방향으로 걷는다", () => {
  for (const [x0, top, bottom] of [[7, 4, 8], [30, 9, 13], [15, 13, 17]] as const) {
    for (const x of [x0, x0 + 1]) {
      for (let y = top; y < bottom; y++) {
        const a = point("jh-5-cave-2f", x, y);
        const b = point("jh-5-cave-2f", x, y + 1);
        expect(stepOnGrid(world.collision, a.x, a.y, "down", world.heights), `(${x},${y}) 내려가기`).toMatchObject(b);
        expect(stepOnGrid(world.collision, b.x, b.y, "up", world.heights), `(${x},${y+1}) 올라가기`).toMatchObject(a);
      }
    }
    const side = point("jh-5-cave-2f", x0 - 1, top + 1);
    expect(world.collision[side.y]?.[side.x]).toBe("#");
  }
});

it("몰타르산 위층 아이템 단상은 남쪽 계단으로만 접근하고 호수 위 석순을 통과하지 않는다", () => {
  const id = "jh-4-up";
  const local = (x: number, y: number) => point(id, x, y);
  const at = (x: number, y: number, dir: Dir) => {
    const p = local(x, y);
    return stepOnGrid(world.collision, p.x, p.y, dir, world.heights);
  };
  for (let x = 39; x <= 44; x++) {
    expect(at(x, 23, "down"), `단상 북쪽 ${x}`).toBeNull();
    expect(at(x, 25, "up"), `단상 안쪽 ${x}`).toBeNull();
  }
  for (const x of [41, 42]) {
    for (let y = 29; y > 26; y--) {
      expect(at(x, y, "up")).toMatchObject(local(x, y - 1));
      expect(at(x, y - 1, "down")).toMatchObject(local(x, y));
    }
  }
  expect(at(42, 25, "right")).toMatchObject(local(43, 25));
  for (let x = 38; x <= 41; x++) {
    expect(at(x, 11, "down"), `호수 위 석순 ${x}`).toBeNull();
  }
  expect(at(42, 11, "down")).toMatchObject(local(42, 12));
  const water = local(42, 14);
  expect(stepOnGrid(world.collision, water.x, water.y, "up", world.heights, true)).toMatchObject(local(42, 13));
  expect(at(42, 13, "up")).toMatchObject(local(42, 12));
});

it("몰타르산 위층 남서쪽 좁은 물가에서만 파도타기를 타고 내릴 수 있다", () => {
  const id = "jh-4-up";
  const at = (x: number, y: number, dir: Dir, surf = false) => {
    const p = point(id, x, y);
    return stepOnGrid(world.collision, p.x, p.y, dir, world.heights, surf);
  };
  for (const x of [10, 11]) {
    expect(at(x, 32, "down")).toMatchObject(point(id, x, 33));
    expect(at(x, 33, "down")).toBeNull();
    expect(at(x, 33, "down", true)).toMatchObject(point(id, x, 34));
    expect(at(x, 34, "up", true)).toMatchObject(point(id, x, 33));
    expect(at(x, 33, "up")).toMatchObject(point(id, x, 32));
  }
  for (const x of [9, 12]) {
    expect(world.collision[point(id, x, 33).y]?.[point(id, x, 33).x]).toBe("#");
  }
});

it("유니온동굴 B1F 북서 계단은 그림 너비 두 줄로 오르고, 아래 계단의 바위는 유지한다", () => {
  const m=maps.find(m => m.id==="jh-union-b1f")!;
  const scene=mapToScene(m);
  const c=buildCollision(scene);
  for (const y of [4,5]) {
    expect(stepOnGrid(c,4,y,"left",scene.heights)).toEqual({x:3,y});
    expect(m.warps.find(w=>w.x===3&&w.y===y)?.target).toBe("jh-union-1f");
  }
  for (const y of [11,12]) expect(m.warps.find(w=>w.x===3&&w.y===y)?.target).toBe("jh-3");
  expect(m.rocks).toContainEqual({x:8,y:12});
});

it("28번도로 배경에 표시된 낮은 턱의 방향과 모서리를 보존한다", () => {
  const m=maps.find(m => m.id==="jh-r28")!;
  const rows=m.rows;
  for (const [y, from, to] of [[13,13,21],[17,5,6],[15,30,33],[15,36,39],[21,24,27],[23,4,8],[18,47,49]]) {
    expect(rows[y!]!.slice(from!,to!+1)).toBe("v".repeat(to!-from!+1));
  }
  for (const [x,y] of [[29,14],[46,17],[3,21],[3,22]]) expect(rows[y!]![x!]).toBe("<");
  expect(rows[22]![9]).toBe(">");
  for (const [x,y] of [[29,15],[46,18],[3,23],[9,23]]) expect(rows[y!]![x!]).toBe("B");
  const c=buildCollision(mapToScene(m));
  expect(c[12]![26]).toBe("#"); // 가로로 긴 높은 절벽은 지름길이 아니다.
});

it("유니온동굴 1F 동쪽 굽이의 석순은 막되 길은 꺾어서 이어진다", () => {
  const scene=mapToScene(maps.find(m=>m.id==="jh-union-1f")!);
  const c=buildCollision(scene);
  for(const [x,y] of [[27,33],[28,33],[30,28],[30,29],[30,31]] as const) expect(c[y]![x]).toBe("#");
  expect(stepOnGrid(c,27,34,"up",scene.heights)).toBeNull();
  expect(stepOnGrid(c,28,34,"right",scene.heights)).toEqual({x:29,y:34});
  for(let y=34;y>=28;y--) expect(stepOnGrid(c,29,y,"up",scene.heights)).toEqual({x:29,y:y-1});
});
