import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap, mapToScene, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const load = (id: string): GridMap => parseMap(readFileSync(join(mapsDir, `${id}.map`), "utf8"));
const plateau = load("indigo-plateau");
const f3 = load("champion-road-3");
const col = buildCollision(mapToScene(plateau));
const walkable = (x: number, y: number) => {
  const c = col[y]?.[x];
  return !!c && c !== "#" && c !== "~";
};

describe("석영고원 바깥 (원작 HGSS 그림 지도, 챔피언로드 2단계)", () => {
  it("크기 30x24, 원작 그림 배경(격자 시작 0,1), 구간 town, 바깥(indoor 아님)", () => {
    expect([plateau.rows[0]!.length, plateau.rows.length, plateau.section, plateau.indoor]).toEqual([30, 24, "town", false]);
    expect(plateau.bg).toEqual({ file: "maps/hgss/Indigo_Plateau_HGSS.png", sx: 0, sy: 1 });
    expect(validateMap(plateau)).toEqual([]);
  });
  it("맨 위 건물 문(14,5)은 포켓몬리그 로비로 들어가고, 문 이름에 센터가 있어 전멸 복귀·공중날기 도착(문 앞)이 된다", () => {
    expect(plateau.doors.map((d) => [d.x, d.y, d.interior])).toEqual([[14, 5, "league-lobby"]]);
    expect(plateau.doors[0]!.name).toContain("센터");
    expect(walkable(14, 5)).toBe(true);
    expect(walkable(14, 6)).toBe(true); // 문 앞(공중날기 도착 칸·로비에서 나오는 칸)
  });
  it("아래 절벽 틈 세 칸은 챔피언로드 3층 출구 앞으로, 3층 출구는 이 지도 길 끝으로 왕복한다", () => {
    expect(plateau.warps.map((w) => [w.x, w.y, w.target, w.to.x, w.to.y])).toEqual([13, 14, 15].map((x) => [x, 21, "champion-road-3", 38, 7]));
    const w3 = f3.warps.find((w) => w.x === 38 && w.y === 6)!;
    expect([w3.target, w3.to.x, w3.to.y]).toEqual(["indigo-plateau", 14, 20]);
    expect(walkable(w3.to.x, w3.to.y)).toBe(true);
    expect(plateau.warps.some((w) => w.x === w3.to.x && w.y === w3.to.y)).toBe(false); // 도착 칸은 워프가 아니다(되돌아가지 않음)
    expect(plateau.start).toEqual({ x: 14, y: 20 });
  });
  it("시작 칸에서 걸어 모든 걷는 칸(건물 문 앞·길 양옆·아치 밑)에 닿는다", () => {
    const seen = new Set<string>(["14,20"]);
    const stack: [number, number][] = [[14, 20]];
    while (stack.length) {
      const [x, y] = stack.pop()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
        if (seen.has(k) || !walkable(nx, ny)) continue;
        seen.add(k);
        stack.push([nx, ny]);
      }
    }
    let n = 0;
    for (let y = 0; y < col.length; y++) for (let x = 0; x < col[0]!.length; x++) if (walkable(x, y)) { n++; expect(seen.has(`${x},${y}`), `(${x},${y})`).toBe(true); }
    expect(n).toBeGreaterThan(100);
    // 원작 그림의 가운데 길 폭: 나무 줄 사이 9~19열, 가운데 14열. 나무 줄·건물·절벽은 막혀 있다.
    for (const [x, y] of [[8, 10], [20, 10], [14, 3], [5, 12], [14, 22], [12, 21]] as const) expect(walkable(x, y), `(${x},${y})`).toBe(false);
    for (const [x, y] of [[9, 12], [19, 12], [14, 10], [14, 16]] as const) expect(walkable(x, y), `(${x},${y})`).toBe(true);
  });
});
