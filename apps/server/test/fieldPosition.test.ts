import { describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { advance, initialWalk, JUMP_MS, STEP_MS, type Dir, type Layer } from "@kant/field";
import type { PresencePos } from "@kant/shared";
import { arrivalLayer, resumeSeafoamShore, type PresenceWorld } from "../src/fieldPosition.js";
import { Presence } from "../src/presence.js";
import type { WsRegistry } from "../src/ws-registry.js";

const pos = (x: number, y: number, dir: Dir, ms = 0): PresencePos => ({ x, y, dir, ms, mode: "walk" });
const at = (x: number, y: number, dir: Dir, layer: Layer = 0) => ({ ...pos(x, y, dir), layer });

describe("필드 위치 보고와 앱 걷기", () => {
  it.each([
    ["down", [".", "v", "."], 0, 0, 0, 2],
    ["left", [".<."], 2, 0, 0, 0],
    ["right", [".>."], 0, 0, 2, 0],
  ] as const)("%s 턱은 같은 방향의 두 칸 착지만 인정한다", (dir, rows, x, y, tx, ty) => {
    const world = { collision: [...rows] };
    const start = at(x, y, dir);
    const move = advance(initialWalk(x, y, dir), world, { dir, run: false, bike: false }, 1).move!;
    expect(move).toMatchObject({ toX: tx, toY: ty, dir, duration: JUMP_MS, jump: true });
    expect(arrivalLayer(world, start, pos(move.toX, move.toY, dir, move.duration), false)).toBe(0);
    expect(arrivalLayer(world, start, pos((x + tx) / 2, (y + ty) / 2, dir, STEP_MS.walk), false)).toBeNull();
    expect(arrivalLayer(world, start, pos(tx, ty, "up", JUMP_MS), false)).toBeNull();
    const back = dir === "down" ? "up" : dir === "left" ? "right" : "left";
    expect(arrivalLayer(world, at(tx, ty, back), pos(x, y, back, JUMP_MS), false)).toBeNull();
    expect(arrivalLayer(world, at(tx, ty, back), pos(x, y, back), false)).toBeNull();
  });
  it("일반 벽·막힌 착지·층 차이·옆 진입과 지도 바깥을 막는다", () => {
    for (const collision of [[".#."], [".>#"], [".v."], [".>"], [".>."]]) {
      const heights = collision[0] === ".>." ? [[0, 0, 1]] : undefined;
      const world = { collision, heights };
      expect(arrivalLayer(world, at(0, 0, "right"), pos(2, 0, "right", JUMP_MS), false)).toBeNull();
      expect(advance(initialWalk(0, 0, "right"), world, { dir: "right", run: false, bike: false }, 1).move).toBeNull();
    }
    expect(arrivalLayer({ collision: [".#"] }, undefined, pos(1, 0, "down"), false)).toBeNull();
  });
  it("다리 위에서 옆을 바라봐도 위층을 유지하고 밑으로 내려오지 않는다", () => {
    const world: PresenceWorld = { collision: ["...", ".~.", "..."], bridges: [{ x1: 0, y1: 1, x2: 2, y2: 1, axis: "h" }] };
    expect(arrivalLayer(world, at(0, 1, "right"), pos(1, 1, "right", STEP_MS.walk), false)).toBe(1);
    expect(arrivalLayer(world, at(1, 1, "right", 1), pos(1, 1, "down"), false)).toBe(1);
    expect(arrivalLayer(world, at(1, 1, "down", 1), pos(1, 2, "down", STEP_MS.walk), false)).toBeNull();
    expect(arrivalLayer(world, at(1, 1, "down"), pos(1, 2, "down", STEP_MS.walk), true)).toBe(0);
    expect(arrivalLayer(world, undefined, pos(1, 1, "down"), false)).toBe(1);
    expect(arrivalLayer(world, undefined, { ...pos(1, 1, "right"), mode: "surf" }, false)).toBe(0);
  });
  it("파도타기·폭포오르기·암벽오르기 허용 여부와 방향을 지킨다", () => {
    const waterfall = { collision: [".", "~", "#", "~"], waterfalls: [{ x0: 0, x1: 0, y0: 2, y1: 2 }] };
    const water = { ...pos(0, 1, "down", STEP_MS.surf), mode: "surf" as const };
    expect(arrivalLayer(waterfall, at(0, 0, "down"), water, false)).toBeNull();
    expect(arrivalLayer(waterfall, at(0, 0, "down"), water, true)).toBe(0);
    expect(arrivalLayer(waterfall, at(0, 1, "down"), pos(0, 3, "down"), true)).toBe(0);
    expect(arrivalLayer(waterfall, at(0, 3, "up"), pos(0, 1, "up"), true)).toBeNull();
    expect(arrivalLayer(waterfall, { ...at(0, 3, "up"), traversal: "waterfall" }, pos(0, 1, "up"), true)).toBe(0);
    const rock = { collision: [".", "#", "."], rockClimbs: [{ x0: 0, x1: 0, y0: 1, y1: 1 }] };
    expect(arrivalLayer(rock, at(0, 0, "down"), pos(0, 2, "down"), false)).toBeNull();
    expect(arrivalLayer(rock, { ...at(0, 0, "down"), traversal: "rockclimb" }, pos(0, 2, "down"), false)).toBe(0);
  });
  it("몰려 온 턱·워프 보고를 순서대로 검증하고 막힌 칸을 방문·저장하지 않는다", () => {
    const world: PresenceWorld = {
      collision: [".>.##^.", "#######", "#######"],
      warps: [{ x: 2, y: 0, toX: 5, toY: 0, dir: "up" }, { x: 6, y: 0, toX: 0, toY: 0, dir: "left" }],
    };
    const visits: number[] = [];
    let saved: unknown[] = [];
    const db = { prepare: () => ({ get: () => undefined, run: (...args: unknown[]) => { saved = args; } }) } as unknown as Database.Database;
    const registry = { sendToAccount: () => {} } as unknown as WsRegistry;
    const p = new Presence(db, registry, () => 1000, (_, x) => visits.push(x), world);
    p.update("id", pos(0, 0, "right"));
    p.update("id", pos(2, 0, "right", JUMP_MS));
    expect(p.update("id", pos(0, 0, "left", JUMP_MS))).toBeUndefined();
    expect(p.update("id", pos(5, 0, "down"))).toBeUndefined();
    expect(p.positionOf("id")).toEqual({ x: 2, y: 0 });
    expect(p.update("id", pos(5, 0, "up"))).toMatchObject({ x: 5, y: 0, layer: 0 });
    p.update("id", pos(4, 0, "left", STEP_MS.walk));
    p.leave("id");
    expect(visits).toEqual([0, 2, 5]);
    expect(saved).toEqual([5, 0, "id"]);
    p.update("id", pos(5, 0, "down"));
    p.update("id", pos(6, 0, "right", STEP_MS.walk));
    p.update("id", pos(0, 0, "left"));
    expect(p.positionOf("id")).toEqual({ x: 0, y: 0 });
  });
});

it("쌍둥이섬 B4F의 기존 수면 저장만 파도타기 불가 시 안전한 바닥으로 보낸다", () => {
  const map = { id: "tc-5-cave-b4", x: 20, y: 30, w: 24, h: 15 };
  const collision = Array.from({ length: 50 }, () => ".".repeat(45));
  collision[40] = ".".repeat(31) + "~" + ".".repeat(13);
  collision[45] = ".".repeat(31) + "~" + ".".repeat(13);
  const saved = { x: 31, y: 40 };
  expect(resumeSeafoamShore(saved, [map], collision, () => false)).toEqual({ x: 30, y: 39 });
  expect(resumeSeafoamShore(saved, [map], collision, () => true)).toEqual(saved);
  expect(resumeSeafoamShore({ x: 31, y: 45 }, [map], collision, () => false)).toEqual({ x: 31, y: 45 });
  expect(resumeSeafoamShore({ x: 32, y: 40 }, [map], collision, () => false)).toEqual({ x: 32, y: 40 });
  expect(resumeSeafoamShore(null, [map], collision, () => false)).toBeNull();
});
