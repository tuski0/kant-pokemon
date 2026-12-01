import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mapToScene, parseMap, stepOnGrid, validateMap, type Dir } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

// 알프 프테라 퍼즐 방 입구(서쪽 연못 옆 보라 문 건물): 원작처럼 파도타기로만 들어간다(2026-12-01).
const m = parseMap(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../maps/jh-3.map"), "utf8"));
const col = buildCollision(mapToScene(m));
const DIRS: [Dir, number, number][] = [["up", 0, -1], ["down", 0, 1], ["left", -1, 0], ["right", 1, 0]];

/** (sx,sy) 에서 걸어(surf=false) 또는 파도타기로(surf=true) 갈 수 있는 칸 모음. 건물 문 칸은 걸을 수 있는 칸으로 본다. */
function reach(sx: number, sy: number, surf: boolean): Set<string> {
  const seen = new Set([`${sx},${sy}`]);
  const q: [number, number][] = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.pop()!;
    for (const [d] of DIRS) {
      const n = stepOnGrid(col, x, y, d, undefined, surf);
      if (!n || seen.has(`${n.x},${n.y}`)) continue;
      seen.add(`${n.x},${n.y}`);
      q.push([n.x, n.y]);
    }
  }
  return seen;
}

describe("연두 ③ 프테라 퍼즐 방 입구", () => {
  const door = { x: 13, y: 17 };
  it("문은 퍼즐 방 jh-3-puzzle-aerodactyl 로 이어지고 지도 검증을 통과한다", () => {
    expect(m.doors.find((d) => d.x === door.x && d.y === door.y)).toMatchObject({ interior: "jh-3-puzzle-aerodactyl", name: "알프 퍼즐 방" });
    expect(validateMap(m)).toEqual([]);
  });
  it("문 앞 땅 한 칸의 나머지 세 칸은 물이다", () => {
    expect(col[18]![13]).not.toBe("~");
    expect(col[18]![13]).not.toBe("#");
    for (const [x, y] of [[12, 18], [14, 18], [13, 19]] as const) expect(col[y]![x], `${x},${y}`).toBe("~");
  });
  it("걸어서는 문 앞에 닿을 수 없고, 파도타기로는 닿아 내려서 문으로 들어간다", () => {
    const walk = reach(m.start.x, m.start.y, false);
    expect(walk.has("13,18")).toBe(false);
    expect(walk.has("13,17")).toBe(false);
    expect(walk.has("17,12")).toBe(true); // 시작 칸 근처는 걸어서 다닌다
    const surf = reach(m.start.x, m.start.y, true);
    expect(surf.has("13,18")).toBe(true);
    expect(surf.has("13,17")).toBe(true);
    // 연못 물 (12,18) 에서 오른쪽으로 땅 (13,18) 에 내리고 위로 문
    expect(stepOnGrid(col, 12, 18, "right", undefined, true)).toEqual({ x: 13, y: 18 });
    expect(stepOnGrid(col, 13, 18, "up", undefined, false)).toEqual(door);
  });
  it("연못 물과 문 앞 물이 한 덩어리로 이어진다(파도타기로 문 앞까지 갈 수 있다)", () => {
    const water = (x: number, y: number) => col[y]?.[x] === "~";
    const seen = new Set(["10,18"]);
    const q: [number, number][] = [[10, 18]];
    while (q.length) {
      const [x, y] = q.pop()!;
      for (const [, dx, dy] of DIRS) {
        const k = `${x + dx},${y + dy}`;
        if (water(x + dx, y + dy) && !seen.has(k)) {
          seen.add(k);
          q.push([x + dx, y + dy]);
        }
      }
    }
    for (const k of ["12,18", "13,19", "14,18"]) expect(seen.has(k), k).toBe(true);
  });
  it("다른 건물 문 앞은 여전히 걸어서 닿는다", () => {
    const walk = reach(m.start.x, m.start.y, false);
    for (const d of m.doors) {
      if (d.x === door.x && d.y === door.y) continue;
      if (d.interior.startsWith("jh-3-cave") || d.interior === "jh-union-b1f") continue; // 서쪽 갈색 산 동굴 문(유니온동굴로 이어짐)은 걸어서는 안 닿을 수 있다
      if (d.interior === "jh-3-room-9") continue; // 남동쪽 건물은 바위깨기 바위로 막힌 길 안쪽이라 원래도 칸 충돌만으로는 못 닿는다(이번 변경과 무관)
      expect(walk.has(`${d.x},${d.y + 1}`), `${d.interior} 문 앞`).toBe(true);
    }
  });
});
