import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap, validateWorld, exitArrivals, exitCells, mapToScene, MapSyntaxError, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const real = readdirSync(mapsDir)
  .filter((f) => f.endsWith(".map"))
  .map((f) => parseMap(readFileSync(join(mapsDir, f), "utf8")));
const byId = (id: string): GridMap => real.find((m) => m.id === id)!;

/** 작은 시험 지도: 시작 (4,3). rows 로 격자를 바꾼다. */
function small(rows: string[], extra = ""): GridMap {
  return parseMap(`id: t\nname: 시험\nregion: tc\nsection: 1\nstart: 4,3\n${extra}ground:\n${rows.join("\n")}\nend\n`);
}
const EMPTY = Array.from({ length: 8 }, () => "..........");
const BIG = Array.from({ length: 12 }, () => "..............");
/** rows 의 (x,y) 칸 하나를 c 로 바꾼다. */
const withCell = (rows: string[], x: number, y: number, c: string) =>
  rows.map((r, j) => (j === y ? r.slice(0, x) + c + r.slice(x + 1) : r));
const msgs = (m: GridMap) => validateMap(m).join("\n");

describe("파서", () => {
  it("빈 지도는 통과", () => {
    expect(validateMap(small(EMPTY))).toEqual([]);
  });
  it("알 수 없는 키·형식 오류는 예외", () => {
    expect(() => parseMap("foo: 1\nground:\nend\n")).toThrow(MapSyntaxError);
    expect(() => parseMap("id: a\nstart: x\nground:\nend\n")).toThrow(MapSyntaxError);
    expect(() => parseMap("id: a\nground:\n..\n")).toThrow(MapSyntaxError); // end 없음
    expect(() => parseMap("id: a\n")).toThrow(MapSyntaxError); // ground 없음
  });
  it("ground 블록 안의 # 는 주석이 아니다", () => {
    expect(small(withCell(EMPTY, 1, 1, "#")).rows[1]![1]).toBe("#");
  });
});

describe("검증이 잡는 오류", () => {
  it("줄 길이가 다르다", () => {
    const rows = [...EMPTY];
    rows[2] = "...";
    expect(msgs(small(rows))).toContain("길이");
  });
  it("모르는 글자", () => {
    expect(msgs(small(withCell(EMPTY, 2, 2, "Z")))).toContain("범례에 없는 글자");
  });
  it("legend 로 글자를 추가하면 통과", () => {
    expect(validateMap(small(withCell(EMPTY, 2, 2, "Z"), "legend: Z = sand\n"))).toEqual([]);
  });
  it("나무는 2x2 덩어리", () => {
    expect(msgs(small(withCell(EMPTY, 2, 2, "T")))).toContain("2x2");
    let ok = EMPTY;
    for (const [x, y] of [[2, 2], [3, 2], [2, 3], [3, 3]] as const) ok = withCell(ok, x, y, "T");
    expect(validateMap(small(ok))).toEqual([]);
  });
  it("물은 직사각형 2x2 이상", () => {
    expect(msgs(small(withCell(EMPTY, 2, 2, "~")))).toContain("2x2 이상");
    let L = EMPTY;
    for (const [x, y] of [[2, 2], [3, 2], [2, 3]] as const) L = withCell(L, x, y, "~");
    expect(msgs(small(L))).toContain("직사각형");
  });
  it("표지판 글과 S 칸이 맞아야 한다", () => {
    expect(msgs(small(withCell(EMPTY, 2, 2, "S")))).toContain("sign 글이 없다");
    expect(msgs(small(EMPTY, "sign: 2,2 글\n"))).toContain("글자 S 가 없다");
    expect(validateMap(small(withCell(EMPTY, 2, 2, "S"), "sign: 2,2 글\n"))).toEqual([]);
  });
  it("건물이 지도 밖", () => {
    expect(msgs(small(EMPTY, "building: center 8,1\n"))).toContain("지도 밖");
  });
  it("건물끼리 겹침, 건물 아래가 풀이 아님", () => {
    const two = "building: center 1,1\nbuilding: center 3,3\ndoor: 2,5 -> a a\ndoor: 4,7 -> b b\n";
    expect(msgs(small(BIG, two))).toContain("겹친다");
    expect(msgs(small(withCell(BIG, 2, 2, "~"), "building: center 1,1\n"))).toContain("바닥이");
  });
  it("문 목록이 건물 문과 맞아야 한다", () => {
    expect(msgs(small(BIG, "building: center 1,1\n"))).toContain("door 줄이 없다");
    expect(msgs(small(BIG, "door: 5,5 -> a a\n"))).toContain("어떤 건물의 문 칸도 아니다");
    expect(validateMap(small(BIG, "building: center 6,1\ndoor: 7,5 -> a 센터\n"))).toEqual([]);
  });
  it("문 앞 칸이 막혀 있다", () => {
    expect(msgs(small(withCell(BIG, 2, 6, "o"), "building: center 1,1\ndoor: 2,5 -> a a\n"))).toContain("문 앞 칸");
  });
  it("출구: 가장자리 아님, 걸을 수 없음, 도착 칸 없음", () => {
    expect(msgs(small(EMPTY, "exit: 3,3-4,3 -> pending x\n"))).toContain("가장자리");
    expect(msgs(small(withCell(EMPTY, 0, 3, "o"), "exit: 0,3-0,4 -> pending x\n"))).toContain("걸을 수 없다");
    expect(msgs(small(EMPTY, "exit: 0,3-0,4 -> other x\n"))).toContain("도착 칸");
    expect(validateMap(small(EMPTY, "exit: 0,3-0,4 -> pending x\n"))).toEqual([]);
  });
  it("시작 칸에서 갈 수 없는 출구", () => {
    // 6~7열을 물 2열 폭으로 통째로 막는다(직사각형 2x8)
    const rows = EMPTY.map((r) => r.slice(0, 6) + "~~" + r.slice(8));
    expect(msgs(small(rows, "exit: 9,3-9,4 -> pending x\n"))).toContain("갈 수 없다");
  });
  it("시작 칸이 막혀 있다", () => {
    expect(msgs(small(withCell(EMPTY, 4, 3, "o")))).toContain("시작 칸");
  });
});

describe("출구 짝", () => {
  const a = parseMap(`id: a\nname: A\nregion: tc\nsection: 1\nstart: 4,3\nexit: 4,7-5,7 -> b @4,1 B\nground:\n${EMPTY.join("\n")}\nend\n`);
  const b = (exit: string, id = "b") => parseMap(`id: ${id}\nname: B\nregion: tc\nsection: 1\nstart: 4,3\n${exit}ground:\n${EMPTY.join("\n")}\nend\n`);
  it("맞으면 통과", () => {
    expect(validateWorld([a, b("exit: 4,0-5,0 -> a @4,6 A\n")])).toEqual([]);
  });
  it("돌아오는 출구가 없거나 도착 칸이 어긋남, 상대 지도 없음", () => {
    expect(validateWorld([a, b("")]).join()).toContain("돌아오는 출구가 없다");
    expect(validateWorld([a, b("exit: 6,0-7,0 -> a @6,6 A\n")]).join()).toContain("맞지 않는다");
    expect(validateWorld([a]).join()).toContain("상대 지도가 없다");
  });
  it("id 중복", () => {
    expect(validateWorld([b(""), b("")]).join()).toContain("중복");
  });
});

describe("실제 지도 3장", () => {
  it("광장·입구 풀숲·태초마을이 있다", () => {
    expect(real.map((m) => m.id).sort()).toEqual(["plaza", "tc-1", "tc-town"]);
  });
  it("각각 검증 통과", () => {
    for (const m of real) expect(validateMap(m), m.id).toEqual([]);
  });
  it("월드 전체 검증 통과(출구 짝)", () => {
    expect(validateWorld(real)).toEqual([]);
  });
  it("광장↔입구 풀숲↔태초마을이 서로 이어진다", () => {
    const to = (m: GridMap) => m.exits.filter((e) => e.target !== "pending").map((e) => e.target).sort();
    expect(to(byId("plaza"))).toEqual(["tc-1"]);
    expect(to(byId("tc-1"))).toEqual(["plaza", "tc-town"]);
    expect(to(byId("tc-town"))).toEqual(["tc-1"]);
  });
  it("광장은 출구 5개(연결 1 + 준비 중 4), 태초마을은 숲 출구가 준비 중", () => {
    const p = byId("plaza");
    expect(p.exits.length).toBe(5);
    expect(p.exits.filter((e) => e.target === "pending").length).toBe(4);
    expect(byId("tc-town").exits.some((e) => e.target === "pending")).toBe(true);
  });
  it("건물: 광장 센터·상점·동굴, 태초마을 센터·상점·체육관·집 3채", () => {
    const ids = (m: GridMap) => m.buildings.map((b) => b.id).sort();
    expect(ids(byId("plaza"))).toEqual(["caveEntrance", "center", "shop"]);
    expect(ids(byId("tc-town"))).toEqual(["center", "gym", "houseRed", "houseRed", "houseRed", "shop"]);
  });
  it("태초 ① 에는 풀숲이 있고, 풀숲을 밟지 않고 갈 수 있는 길도 있다", () => {
    const m = byId("tc-1");
    const col = buildCollision(mapToScene(m));
    expect(col.join("").includes("g")).toBe(true);
    const H = col.length;
    const W = col[0]!.length;
    const from = exitCells(m.exits.find((e) => e.target === "plaza")!)[0]!;
    const goal = exitCells(m.exits.find((e) => e.target === "tc-town")!)[0]!;
    const seen = new Set([`${from.x},${from.y}`]);
    const q = [from];
    while (q.length > 0) {
      const c = q.shift()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (x < 0 || y < 0 || x >= W || y >= H || seen.has(`${x},${y}`) || col[y]![x] !== ".") continue; // g(풀숲)는 건너뛴다
        seen.add(`${x},${y}`);
        q.push({ x, y });
      }
    }
    expect(seen.has(`${goal.x},${goal.y}`)).toBe(true);
  });
  it("도착 칸은 상대 지도의 걸을 수 있는 칸", () => {
    for (const m of real)
      for (const e of m.exits) {
        if (e.target === "pending") continue;
        const col = buildCollision(mapToScene(byId(e.target)));
        for (const c of exitArrivals(e)) expect(".g".includes(col[c.y]![c.x]!), `${m.id}->${e.target} ${c.x},${c.y}`).toBe(true);
      }
  });
});
