import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap, validateWorld, exitArrivals, exitCells, mapToScene, MapSyntaxError, layoutWorld, localToWorld, worldToLocal, stepAcross, stepOnGrid, connectionCells, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const real = readdirSync(mapsDir)
  .filter((f) => f.endsWith(".map") && !f.startsWith("_"))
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
/** 가장자리 규칙(연결·출구가 아닌 걸을 수 있는 가장자리)은 시험 지도에서 제외하고 검사한다. */
const validateLoose = (m: GridMap) => validateMap(m).filter((e) => !e.includes("연결·출구가 아니다"));
const worldLoose = (ms: GridMap[]) => validateWorld(ms).filter((e) => !e.includes("연결·출구가 아니다"));
const msgs = (m: GridMap) => validateLoose(m).join("\n");

describe("파서", () => {
  it("빈 지도는 통과", () => {
    expect(validateLoose(small(EMPTY))).toEqual([]);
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
    expect(validateLoose(small(withCell(EMPTY, 2, 2, "Z"), "legend: Z = sand\n"))).toEqual([]);
  });
  it("나무는 2x2 덩어리", () => {
    expect(msgs(small(withCell(EMPTY, 2, 2, "T")))).toContain("2x2");
    let ok = EMPTY;
    for (const [x, y] of [[2, 2], [3, 2], [2, 3], [3, 3]] as const) ok = withCell(ok, x, y, "T");
    expect(validateLoose(small(ok))).toEqual([]);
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
    expect(validateLoose(small(withCell(EMPTY, 2, 2, "S"), "sign: 2,2 글\n"))).toEqual([]);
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
    expect(validateLoose(small(BIG, "building: center 6,1\ndoor: 7,5 -> a 센터\n"))).toEqual([]);
  });
  it("문 앞 칸이 막혀 있다", () => {
    expect(msgs(small(withCell(BIG, 2, 6, "o"), "building: center 1,1\ndoor: 2,5 -> a a\n"))).toContain("문 앞 칸");
  });
  it("출구: 가장자리 아님, 걸을 수 없음, 도착 칸 없음", () => {
    expect(msgs(small(EMPTY, "exit: 3,3-4,3 -> pending x\n"))).toContain("가장자리");
    expect(msgs(small(withCell(EMPTY, 0, 3, "o"), "exit: 0,3-0,4 -> pending x\n"))).toContain("걸을 수 없다");
    expect(msgs(small(EMPTY, "exit: 0,3-0,4 -> other x\n"))).toContain("도착 칸");
    expect(validateLoose(small(EMPTY, "exit: 0,3-0,4 -> pending x\n"))).toEqual([]);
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
    expect(worldLoose([a, b("exit: 4,0-5,0 -> a @4,6 A\n")])).toEqual([]);
  });
  it("돌아오는 출구가 없거나 도착 칸이 어긋남, 상대 지도 없음", () => {
    expect(worldLoose([a, b("")]).join()).toContain("돌아오는 출구가 없다");
    expect(worldLoose([a, b("exit: 6,0-7,0 -> a @6,6 A\n")]).join()).toContain("맞지 않는다");
    expect(worldLoose([a]).join()).toContain("상대 지도가 없다");
  });
  it("id 중복", () => {
    expect(worldLoose([b(""), b("")]).join()).toContain("중복");
  });
});

describe("턱", () => {
  const validateMap = validateLoose;
  const ledgeRows = () => {
    let r = EMPTY;
    for (let x = 3; x <= 6; x++) r = withCell(r, x, 4, "v");
    return r;
  };
  it("가로 턱 통과, 한 칸짜리는 오류", () => {
    expect(validateMap(small(ledgeRows()))).toEqual([]);
    expect(msgs(small(withCell(EMPTY, 2, 4, "v")))).toContain("2칸 이상");
  });
  it("세로 턱은 3칸 이상", () => {
    expect(msgs(small(withCell(withCell(EMPTY, 6, 3, "<"), 6, 4, "<")))).toContain("3칸 이상");
    let r = EMPTY;
    for (let y = 2; y <= 4; y++) r = withCell(r, 6, y, "<");
    expect(validateMap(small(r))).toEqual([]);
  });
  it("원작 배경의 세로 턱은 한 칸이라도 그림에 맞춰 방향만 적용한다", () => {
    const map = small(withCell(EMPTY, 6, 4, "<"), "bg: maps/test.png 0,0\n");
    expect(validateMap(map)).toEqual([]);
    const col=buildCollision(mapToScene(map));
    expect(stepOnGrid(col, 7, 4, "left")).toEqual({ x: 5, y: 4 });
    expect(stepOnGrid(col, 5, 4, "right")).toBeNull();
  });
  it("내려설 칸이 막혀 있으면 오류", () => {
    expect(msgs(small(withCell(ledgeRows(), 4, 5, "o")))).toContain("내려설 칸");
  });
  it("stepOnGrid: 아래로만 뛰어내림, 반대·옆은 막힘", () => {
    const col = buildCollision(mapToScene(small(ledgeRows())));
    expect(stepOnGrid(col, 4, 3, "down")).toEqual({ x: 4, y: 5 });
    expect(stepOnGrid(col, 4, 5, "up")).toBeNull();
    expect(stepOnGrid(col, 2, 4, "right")).toBeNull();
    expect(stepOnGrid(col, 4, 3, "left")).toEqual({ x: 3, y: 3 });
  });
  it("BFS 는 턱을 한 방향으로만 통과", () => {
    const rows = EMPTY.map((r, j) => (j === 4 ? "vvvvvvvvvv" : r));
    // start (4,3) 는 턱 위쪽: 아래 출구(0,6)로 갈 수 있다
    expect(validateMap(small(rows, "exit: 0,6-0,7 -> pending x\n"))).toEqual([]);
    // start 가 턱 아래쪽이면 위 출구에 갈 수 없다
    const below = parseMap(`id: t\nname: t\nregion: tc\nsection: 1\nstart: 4,6\nexit: 0,1-0,2 -> pending x\nground:\n${rows.join("\n")}\nend\n`);
    expect(msgs(below)).toContain("갈 수 없다");
  });
});

describe("연결", () => {
  const mk = (id: string, conn: string, rows = EMPTY) =>
    parseMap(`id: ${id}\nname: ${id}\nregion: tc\nsection: 1\nstart: 4,3\n${conn}ground:\n${rows.join("\n")}\nend\n`);
  // 가장자리 줄을 바위로 막고 연결 범위만 연다
  const walled = (openTop: [number, number] | null, openBottom: [number, number] | null) =>
    Array.from({ length: 8 }, (_, y) =>
      [...Array(10)]
        .map((_, x) => {
          if (y === 0 && (!openTop || x < openTop[0] || x > openTop[1])) return "o";
          if (y === 7 && (!openBottom || x < openBottom[0] || x > openBottom[1])) return "o";
          if (x === 0 || x === 9) return "o";
          return ".";
        })
        .join(""),
    );
  const a = mk("a", "connect: down 3-5 -> b +1\n", walled(null, [3, 5]));
  const b = mk("b", "connect: up 4-6 -> a -1\n", walled([4, 6], null));
  it("짝이 맞으면 통과", () => {
    expect(validateWorld([a, b])).toEqual([]);
  });
  it("짝 없음·오프셋 어긋남·상대 지도 없음", () => {
    expect(validateWorld([a, mk("b", "", walled([4, 6], null))]).join()).toContain("짝");
    expect(validateWorld([a, mk("b", "connect: up 4-6 -> a +1\n", walled([4, 6], null))]).join()).toMatch(/짝|오프셋/);
    expect(validateWorld([a]).join()).toContain("상대 지도가 없다");
  });
  it("연결 칸이 막혀 있거나 가장자리에 틈이 있으면 오류", () => {
    const blocked = mk("b", "connect: up 4-6 -> a -1\n", walled([4, 5], null));
    expect(validateWorld([a, blocked]).join()).toContain("걸을 수 없다");
    const gap = mk("a", "connect: down 3-5 -> b +1\n", walled(null, [3, 6]));
    expect(validateMap(gap).join()).toContain("연결·출구가 아니다");
  });
  it("월드 배치: 오프셋만큼 어긋난 자리, 좌표 변환", () => {
    const layout = layoutWorld([a, b]);
    expect(layout.errors).toEqual([]);
    expect(layout.origins.get("a")).toEqual({ x: 0, y: 0 });
    expect(layout.origins.get("b")).toEqual({ x: -1, y: 8 });
    expect(localToWorld(layout, "b", { x: 4, y: 0 })).toEqual({ x: 3, y: 8 });
    expect(worldToLocal(layout, [a, b], { x: 3, y: 8 })).toEqual({ mapId: "b", x: 4, y: 0 });
    expect(worldToLocal(layout, [a, b], { x: 3, y: 7 })).toEqual({ mapId: "a", x: 3, y: 7 });
    expect(worldToLocal(layout, [a, b], { x: 20, y: 0 })).toBeNull();
  });
  it("stepAcross: 연결을 따라 이웃 칸, 연결 밖은 null", () => {
    expect(stepAcross([a, b], "a", { x: 3, y: 7 }, "down")).toEqual({ mapId: "b", x: 4, y: 0 });
    expect(stepAcross([a, b], "b", { x: 5, y: 0 }, "up")).toEqual({ mapId: "a", x: 4, y: 7 });
    expect(stepAcross([a, b], "a", { x: 2, y: 7 }, "down")).toBeNull();
    expect(stepAcross([a, b], "a", { x: 3, y: 3 }, "right")).toEqual({ mapId: "a", x: 4, y: 3 });
    expect(connectionCells(a.connects[0]!, 10, 8)).toEqual([{ x: 3, y: 7 }, { x: 4, y: 7 }, { x: 5, y: 7 }]);
  });
  it("배치가 겹치면 오류", () => {
    const c = mk("c", "connect: right 0-7 -> a +0\n");
    expect(layoutWorld([a, c]).errors).toEqual([]);
    // 두 지도가 같은 자리를 차지(위에 붙은 e 가 아래 c 와 겹침)
    const e = mk("e", "connect: down 0-7 -> a +0\n");
    const f = mk("f", "connect: down 0-7 -> a +0\n");
    expect(layoutWorld([a, e, f]).errors.join()).toContain("겹친다");
  });
});

describe("실제 지도 3장", () => {
  const colOf = (id: string) => buildCollision(mapToScene(byId(id)));
  it("광장·입구 풀숲·태초마을이 있다", () => {
    expect(real.map((m) => m.id).sort()).toEqual(["champion-road-1", "champion-road-2", "champion-road-3", "indigo-plateau", "jh-1", "jh-2", "jh-3", "jh-4", "jh-4-base", "jh-4-cave", "jh-4-low", "jh-4-up", "jh-5", "jh-5-cave-1f", "jh-5-cave-2f", "jh-5-cave-3f", "jh-5-cave-belt", "jh-5-cave-moltres", "jh-5-top", "jh-5-up", "jh-dark-1", "jh-dark-2", "jh-goldenrod", "jh-r28", "jh-r33", "jh-r35", "jh-town", "jh-union-1f", "jh-union-b1f", "jh-union-b1f-s", "jh-union-b2f", "jh-windpond", "jh-windpond-trail", "plaza", "tc-1", "tc-2", "tc-2-link-h", "tc-2-link-v", "tc-3", "tc-3-link", "tc-4", "tc-4-link-a", "tc-4-link-b", "tc-4-link-h", "tc-5", "tc-5-cave-1e", "tc-5-cave-1w", "tc-5-cave-b1", "tc-5-cave-b2", "tc-5-cave-b3", "tc-5-cave-b4", "tc-cave-1", "tc-town"]);
  });
  it("각각 검증 통과, 월드 전체 검증 통과", () => {
    for (const m of real) expect(validateMap(m), m.id).toEqual([]);
    expect(validateWorld(real)).toEqual([]);
  }, 30_000);
  it("광장 아래 ↔ 태초 ① 위, 태초 ① 아래 ↔ 태초마을 위가 연결로 이어진다", () => {
    const to = (m: GridMap) => m.connects.map((c) => c.target).sort();
    expect(to(byId("plaza"))).toEqual(["tc-1"]);
    expect(to(byId("tc-1"))).toEqual(["plaza", "tc-town"]);
    expect(to(byId("tc-town"))).toEqual(["tc-1", "tc-2-link-h"]);
    const layout = layoutWorld(real);
    expect(layout.errors).toEqual([]);
    expect(layout.origins.get("tc-1")).toEqual({ x: 0, y: 30 });
    expect(layout.origins.get("tc-town")).toEqual({ x: -1, y: 85 });
  });
  it("막힌 공사 중 면에는 출구도 연결도 없다(울타리+표지판)", () => {
    expect(byId("plaza").exits).toEqual([]);
    expect(byId("tc-town").exits).toEqual([]);
    expect(byId("plaza").signs.filter((s) => s.text.includes("공사 중")).length).toBe(1); // 남동 금빛시티·북동 바람못마을 개방
  });
  it("연결 면은 그대로 걸어 이어진다(경계 칸 대응)", () => {
    const down = byId("plaza").connects[0]!;
    for (let x = down.from; x <= down.to; x++) {
      const next = stepAcross(real, "plaza", { x, y: 29 }, "down")!;
      expect(next.mapId).toBe("tc-1");
      expect(".g".includes(colOf("tc-1")[next.y]![next.x]!)).toBe(true);
      expect(".g".includes(colOf("plaza")[29]![x]!)).toBe(true);
    }
  });
  it("게이트 통로로 광장과 ①을 양방향으로 걸어 오간다", () => {
    const route = byId("tc-1");
    const collision = colOf("tc-1");
    expect(route.buildings.some((b) => b.id === "routeGate")).toBe(true);
    expect(route.doors).toEqual([]);
    expect(route.exits).toEqual([]);
    // 게이트 입구는 2칸 폭(x 10, 11): 두 칸 모두 걸어 오간다
    for (const x of [10, 11]) {
      expect(stepAcross(real, "plaza", { x, y: 29 }, "down")).toEqual({ mapId: "tc-1", x, y: 0 });
      expect(stepAcross(real, "tc-1", { x, y: 0 }, "up")).toEqual({ mapId: "plaza", x, y: 29 });
      for (let y = 0; y < 8; y++) {
        expect(stepOnGrid(collision, x, y, "down")).toEqual({ x, y: y + 1 });
        expect(stepOnGrid(collision, x, y + 1, "up")).toEqual({ x, y });
      }
    }
    // 두 칸 통로 사이는 오갈 수 있고 바깥쪽은 막힌다
    expect(stepOnGrid(collision, 10, 5, "right")).toEqual({ x: 11, y: 5 });
    expect(stepOnGrid(collision, 11, 5, "left")).toEqual({ x: 10, y: 5 });
    expect(stepOnGrid(collision, 10, 5, "left")).toBeNull();
    expect(stepOnGrid(collision, 11, 5, "right")).toBeNull();
    expect(stepAcross(real, "plaza", { x: 9, y: 29 }, "down")).toBeNull();
    expect(stepAcross(real, "plaza", { x: 12, y: 29 }, "down")).toBeNull();
  });
  it("건물: 광장 센터·상점·동굴, 태초마을 집 2·연구소·센터·상점·체육관", () => {
    const ids = (m: GridMap) => m.buildings.map((b) => b.id).sort();
    expect(ids(byId("plaza"))).toEqual(["caveEntrance", "center", "plazaGoldenrodArch", "shopDs"]);
    expect(ids(byId("tc-town"))).toEqual(["center", "gym", "houseRed", "houseRed", "lab", "shopDs"]);
  });
  it("막는 경계가 다양하다: 절벽·물·바위·울타리", () => {
    const all = (id: string) => byId(id).rows.join("");
    expect(all("plaza")).toContain("C");
    expect(all("tc-1")).toContain("T");
    expect(all("plaza")).toMatch(/~/);
    expect(all("plaza")).toMatch(/o/);
    expect(all("plaza")).toMatch(/f/);
    expect(all("tc-town")).toMatch(/~/);
  });
  it("태초 ① 에 원작처럼 여러 줄의 턱과 네 곳의 계단이 있다", () => {
    const m = byId("tc-1");
    expect(m.rows).toHaveLength(55);
    expect(m.rows[0]).toHaveLength(29);
    expect(m.rows.filter((r) => /[vV]/.test(r)).length).toBeGreaterThanOrEqual(5);
    expect(m.buildings.filter((b) => b.id === "woodenSteps")).toHaveLength(4);
  });
  /** 태초 ① 에서 from 칸에서 걸어 갈 수 있는 칸(턱은 한 방향, 풀숲 통과 여부 선택) */
  function walkSet(from: { x: number; y: number }, grass: boolean): Set<string> {
    const col = colOf("tc-1");
    const seen = new Set([`${from.x},${from.y}`]);
    const q = [from];
    while (q.length > 0) {
      const c = q.shift()!;
      for (const d of ["up", "down", "left", "right"] as const) {
        const n = stepOnGrid(col, c.x, c.y, d);
        if (!n || seen.has(`${n.x},${n.y}`) || (!grass && col[n.y]![n.x] === "g")) continue;
        seen.add(`${n.x},${n.y}`);
        q.push(n);
      }
    }
    return seen;
  }
  it("태초 ① 지름길: 내려갈 땐 턱으로 건너뛰고, 올라올 땐 돌아가야 한다", () => {
    const col = colOf("tc-1");
    expect(stepOnGrid(col, 15, 17, "down")).toEqual({ x: 15, y: 19 }); // 턱 (15,18)을 건너 내려섬
    expect(stepOnGrid(col, 15, 19, "up")).toBeNull();
    expect(walkSet({ x: 11, y: 0 }, true).has("13,54")).toBe(true);
    expect(walkSet({ x: 13, y: 54 }, true).has("11,0")).toBe(true);
  });
  it("태초 ① 풀숲을 밟지 않고도 길로 끝까지 갈 수 있다", () => {
    expect(walkSet({ x: 11, y: 0 }, false).has("13,54")).toBe(true);
    expect(walkSet({ x: 13, y: 54 }, false).has("11,0")).toBe(true);
  });
  it("연결 면 어느 칸에서든 이웃 지도의 걸을 수 있는 칸으로 간다", () => {
    for (const m of real)
      for (const c of m.connects)
        for (const p of connectionCells(c, m.rows[0]!.length, m.rows.length)) {
          const n = stepAcross(real, m.id, p, c.dir)!;
          // 파도타기 바다 지도(surf: yes)는 연결 칸이 물('~')이어도 된다(파도타기 중에 건넌다).
          const ch = colOf(n.mapId)[n.y]![n.x]!;
          expect(".g".includes(ch) || (real.find((r) => r.id === n.mapId)!.surf && ch === "~"), `${m.id} ${p.x},${p.y}`).toBe(true);
        }
  });
});
