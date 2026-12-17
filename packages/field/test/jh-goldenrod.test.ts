import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { layoutAll, layoutWorld, mapToScene, parseMap, stepOnGrid, validateMap, validateWorld, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const load = (id: string): GridMap => parseMap(readFileSync(join(dir, `${id}.map`), "utf8"));
const all = readdirSync(dir).filter((f) => f.endsWith(".map") && !f.startsWith("_")).map((f) => load(f.replace(".map", "")));
const gold = load("jh-goldenrod");
const plaza = load("plaza");
const WALK = ".gD^";

/** 지도 안 칸 (x,y)에서 걸어 닿는 칸 모음(칸 글자는 충돌 격자) */
function reach(m: GridMap, from: [number, number]): Set<string> {
  const col = buildCollision(mapToScene(m));
  const trees = new Set(m.berries.map(({ x, y }) => `${x},${y}`));
  const seen = new Set<string>([from.join(",")]);
  const q = [from];
  while (q.length) {
    const [x, y] = q.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const u = x + dx;
      const v = y + dy;
      if (!trees.has(`${u},${v}`) && !seen.has(`${u},${v}`) && WALK.includes(col[v]?.[u] ?? "#")) {
        seen.add(`${u},${v}`);
        q.push([u, v]);
      }
    }
  }
  return seen;
}

describe("금빛시티 첫 구간(jh-goldenrod)", () => {
  it("원작 그림 82x54칸 바닥, 지도·월드 검증 통과", () => {
    expect(gold.rows.length).toBe(54);
    expect(gold.rows.every((r) => r.length === 82)).toBe(true);
    expect(gold.bg).toEqual({ file: "maps/hgss/Goldenrod_City_HGSS.png", sx: 7, sy: 12 });
    expect(validateMap(gold)).toEqual([]);
    expect(validateWorld(all)).toEqual([]);
  });
  it("월드에서 빈 자리(130,70)에 고정되고 기존 지도 45장의 자리·크기·월드 크기는 그대로다", () => {
    const lay = layoutAll(all, "tc-town");
    expect(lay.errors).toEqual([]);
    expect(lay.origins.get("jh-goldenrod")).toEqual({ x: 130, y: 70 });
    // 저장 좌표는 월드 칸이다: 이 표가 바뀌면 이미 저장된 위치가 어긋난다.
    // 값은 금빛시티 추가 전(git HEAD 826e00e) 지도 45장을 같은 layoutAll(maps, "tc-town") 으로 놓은 결과(x, y, 폭, 높이).
    const before: Record<string, [number, number, number, number]> = {
      "jh-1": [122, 0, 64, 30],
      "jh-2": [189, 253, 34, 125],
      "jh-3": [0, 613, 50, 52],
      "jh-4": [33, 693, 95, 24],
      "jh-4-base": [95, 905, 60, 59],
      "jh-4-cave": [199, 768, 88, 51],
      "jh-4-low": [0, 905, 75, 67],
      "jh-4-up": [196, 839, 57, 41],
      "jh-5": [182, 398, 25, 39],
      "jh-5-cave-1f": [98, 398, 64, 56],
      "jh-5-cave-2f": [206, 613, 43, 34],
      "jh-5-cave-3f": [128, 768, 51, 26],
      "jh-5-cave-belt": [0, 693, 13, 12],
      "jh-5-cave-moltres": [269, 613, 23, 22],
      "jh-5-top": [0, 839, 40, 30],
      "jh-5-up": [148, 693, 56, 55],
      "jh-dark-1": [82, 181, 68, 52],
      "jh-dark-2": [227, 398, 68, 50],
      "jh-r28": [0, 181, 62, 28],
      "jh-r33": [0, 768, 32, 28],
      "jh-town": [170, 181, 64, 72],
      "jh-union-1f": [70, 613, 34, 60],
      "jh-union-b1f": [224, 693, 36, 40],
      "jh-union-b1f-s": [280, 693, 36, 10],
      "jh-union-b2f": [60, 839, 40, 46],
      "plaza": [58, 48, 40, 30],
      "tc-1": [58, 78, 29, 55],
      "tc-2": [3, 46, 55, 72],
      "tc-2-link-h": [33, 144, 24, 4],
      "tc-2-link-v": [29, 118, 4, 31],
      "tc-3": [0, 0, 102, 32],
      "tc-3-link": [9, 32, 4, 14],
      "tc-4": [14, 401, 64, 128],
      "tc-4-link-a": [0, 398, 3, 3],
      "tc-4-link-b": [31, 398, 4, 3],
      "tc-4-link-h": [3, 398, 28, 3],
      "tc-5": [14, 529, 64, 64],
      "tc-5-cave-1e": [165, 613, 21, 16],
      "tc-5-cave-1w": [124, 613, 21, 16],
      "tc-5-cave-b1": [52, 768, 56, 30],
      "tc-5-cave-b2": [120, 839, 56, 32],
      "tc-5-cave-b3": [175, 905, 58, 32],
      "tc-5-cave-b4": [253, 905, 58, 32],
      "tc-cave-1": [206, 0, 56, 44],
      "tc-town": [57, 133, 42, 28],
    };
    expect(Object.keys(before).length).toBe(45);
    // 지도 폴더의 (밑줄로 시작하지 않는) 지도는 이 45장 + 금빛시티 + 35번도로 + 챔피언로드 1~3층 + 석영고원 + 바람못마을·들길이다. 새 지도가 생기면 이 시험이 알려 준다.
    expect(all.map((m) => m.id).sort()).toEqual([...Object.keys(before), "jh-goldenrod", "jh-r35", "champion-road-1", "champion-road-2", "champion-road-3", "indigo-plateau", "jh-windpond", "jh-windpond-trail"].sort());
    for (const [id, [x, y, w, h]] of Object.entries(before)) {
      const m = all.find((g) => g.id === id)!;
      expect(lay.origins.get(id), `${id} 자리`).toEqual({ x, y });
      expect([m.rows[0]!.length, m.rows.length], `${id} 크기`).toEqual([w, h]);
    }
    const maxX = Math.max(...all.map((m) => lay.origins.get(m.id)!.x + m.rows[0]!.length));
    const maxY = Math.max(...all.map((m) => lay.origins.get(m.id)!.y + m.rows.length));
    expect(maxX).toBe(316);
    expect(maxY).toBe(972);
    // 금빛시티를 빼고 놓아도 같은 자리다(고정 지도가 다른 덩어리를 밀지 않는다)
    const without = layoutAll(all.filter((m) => m.id !== "jh-goldenrod"), "tc-town");
    for (const id of Object.keys(before)) expect(without.origins.get(id), `${id} 금빛시티 없이`).toEqual(lay.origins.get(id));
    // 연결로만 놓았을 때(고정 없이)는 따로 덩어리다: 고정이 바꾸는 것은 금빛시티 덩어리뿐
    expect(layoutWorld(all).groups.get("jh-goldenrod")).not.toBe(layoutWorld(all).groups.get("plaza"));
  });
  it("광장 ↔ 바람못들길 ↔ 마을 양쪽 두 칸을 유지하고 두 풀숲과 열매나무·센터에 닿는다", () => {
    const trail = load("jh-windpond-trail");
    const village = load("jh-windpond");
    const origins = layoutAll(all, "tc-town").origins;
    expect(origins.get(village.id)).toEqual({ x: 64, y: 32 });
    expect(origins.get(trail.id)).toEqual({ x: 254, y: 142 });
    expect(trail.section).toBe("27");
    expect(plaza.warps.some((w) => w.target === village.id)).toBe(false);
    expect(village.warps.some((w) => w.target === plaza.id)).toBe(false);
    for (const [south, north] of [[plaza, trail], [trail, village]] as const) {
      const incoming = south.warps.filter((w) => w.target === north.id);
      expect(incoming).toHaveLength(2);
      const outside = reach(south, [south.start.x, south.start.y]);
      const inside = reach(north, [north.start.x, north.start.y]);
      for (const w of incoming) {
        expect(w.dir).toBe("up");
        expect(outside.has(`${w.x},${w.y}`)).toBe(true);
        expect(inside.has(`${w.to.x},${w.to.y}`)).toBe(true);
        const back = north.warps.find((v) => v.x === w.to.x && v.y === w.to.y + 1);
        expect(back).toMatchObject({ dir: "down", target: south.id, to: { x: w.x, y: w.y + 1 } });
      }
    }
    const grass = buildCollision(mapToScene(trail));
    const path = reach(trail, [trail.start.x, trail.start.y]);
    expect(trail.weather).toBe("fog");
    expect(trail.surf).toBe(false);
    for (const [x, y] of [[6, 15], [20, 22]] as const) {
      expect(grass[y]![x]).toBe("g");
      expect(path.has(`${x},${y}`)).toBe(true);
    }
    expect(trail.berries).toContainEqual({ x: 19, y: 19, item: "oran-berry" });
    expect(path.has("18,19")).toBe(true);
    expect(path.has("14,12")).toBe(true); // 갈대 전망대 자체는 통행 가능한 널빤지
    expect(stepOnGrid(grass, 14, 12, "right")).toBeNull(); // 전망대 끝 난간
    expect(stepOnGrid(grass, 10, 16, "up")).toBeNull(); // 물은 걸을 수 없다
    expect(stepOnGrid(grass, 10, 16, "up", undefined, true)).toBeNull(); // 파도타기 물도 아니다
    expect(grass[18]![6]).toBe("#"); // 물에 난 갈대는 뭍의 야생 풀숲과 구분
    const accessibleGround = grass.flatMap((row, y) => Array.from(row, (t, x) => ({ t, k: `${x},${y}` }))).filter(({ t, k }) => ".g".includes(t) && k !== "19,19");
    expect(accessibleGround.filter(({ k }) => !path.has(k))).toEqual([]);
    const inside = reach(village, [village.start.x, village.start.y]);
    expect(village.berries).toContainEqual({ x: 17, y: 6, item: "sitrus-berry" });
    expect(inside.has("17,7")).toBe(true);
    expect(inside.has("6,7")).toBe(true);
    expect(inside.has("17,8")).toBe(true);
    const col = buildCollision(mapToScene(village));
    expect(col[3]![16]).toBe("~");
    expect(col[4]![6]).toBe("#");
  });
  it("광장 북동 길(34~35,0)과 남문 밖 풀밭 길(57~58,53)이 워프로 왕복한다", () => {
    const toGold = plaza.warps.filter((w) => w.target === "jh-goldenrod");
    expect(toGold.map((w) => [w.x, w.y, w.to.x, w.to.y, w.dir])).toEqual([[34, 0, 57, 52, "up"], [35, 0, 58, 52, "up"]]);
    const back = gold.warps.filter((w) => w.target === "plaza");
    expect(back.map((w) => [w.x, w.y, w.target, w.to.x, w.to.y, w.dir])).toEqual([[57, 53, "plaza", 34, 1, "down"], [58, 53, "plaza", 35, 1, "down"]]);
    // 도착 칸은 서로 걸을 수 있는 칸이고 워프 칸이 아니다
    const pc = buildCollision(mapToScene(plaza));
    const gc = buildCollision(mapToScene(gold));
    for (const w of toGold) {
      expect(WALK.includes(gc[w.to.y]![w.to.x]!)).toBe(true);
      expect(gold.warps.some((b) => b.x === w.to.x && b.y === w.to.y)).toBe(false);
      expect(stepOnGrid(gc, w.to.x, w.to.y, "up")).toEqual({ x: w.to.x, y: w.to.y - 1 });
    }
    for (const w of back) {
      expect(WALK.includes(pc[w.to.y]![w.to.x]!)).toBe(true);
      expect(plaza.warps.some((b) => b.x === w.to.x && b.y === w.to.y)).toBe(false);
      expect(stepOnGrid(pc, w.to.x, w.to.y, "down")).toEqual({ x: w.to.x, y: w.to.y + 1 });
    }
  });
  it("상점 뒤편 돌골목이 서쪽과 동쪽 길을 잇고, 상점은 정문으로만 들어간다", () => {
    const scene = mapToScene(plaza);
    const col = buildCollision(scene);
    expect(plaza.buildings).toContainEqual({ id: "shopDs", x: 29, y: 4 });
    expect(plaza.doors).toContainEqual({ x: 30, y: 9, interior: "plaza-shop", name: "상점" });
    for (const y of [2, 3]) {
      for (let x = 27; x < 35; x++) {
        expect(stepOnGrid(col, x, y, "right")).toEqual({ x: x + 1, y });
        expect(stepOnGrid(col, x + 1, y, "left")).toEqual({ x, y });
      }
      for (let x = 28; x <= 33; x++) expect(scene.ground[y]![x]).toBe("plazaAlleyPaving");
    }
    for (let x = 29; x <= 33; x++) expect(stepOnGrid(col, x, 3, "down")).toBeNull();
    expect(stepOnGrid(col, 30, 10, "up")).toEqual({ x: 30, y: 9 });
    for (const y of [0, 1]) {
      for (const x of [28, 29, 30, 31, 32, 33, 36, 37]) expect(col[y]![x], `${x},${y}`).toBe("#");
      for (const x of [34, 35]) expect(scene.ground[y]![x]).toBe("goldenrodPaving");
    }
  });
  it("기존 광장 출구는 그대로다(서쪽 연두 워프 2칸, 남서 태초 ① 연결, 센터·상점·챔피언로드 문)", () => {
    expect(plaza.warps.filter((w) => w.target === "jh-1").map((w) => [w.x, w.y, w.to.x, w.to.y, w.dir])).toEqual([[0, 12, 62, 14, "left"], [0, 13, 62, 15, "left"]]);
    expect(plaza.connects).toEqual([{ dir: "down", from: 10, to: 11, target: "tc-1", offset: 0 }]);
    expect(plaza.doors.map((d) => d.interior)).toEqual(["plaza-center", "plaza-shop", "champion-road-1"]);
  });
  it("광장 시작 칸에서 북동 워프 칸까지, 도착 칸에서 백화점 문 앞·라디오타워 앞까지 걸어 닿는다", () => {
    const fromPlaza = reach(plaza, [20, 21]);
    for (const c of ["34,0", "35,0", "0,12", "0,13", "10,29", "11,29"]) expect(fromPlaza.has(c), `광장 ${c}`).toBe(true);
    const r = reach(gold, [57, 52]);
    for (const c of ["58,52", "58,44", "63,40", "64,40", "63,39", "64,39", "15,24", "15,23", "57,53", "58,53", "51,40", "47,25", "40,38", "72,35", "65,14", "58,7"]) expect(r.has(c), `금빛시티 ${c}`).toBe(true);
    // 걷는 칸은 모두 남문에서 닿는다(떠 있는 칸 없음)
    const col = buildCollision(mapToScene(gold));
    const walkable = col.flatMap((row, y) => row.split("").flatMap((ch, x) => (WALK.includes(ch) ? [`${x},${y}`] : [])));
    expect(walkable.filter((c) => !r.has(c))).toEqual([]);
  });
  it("문은 백화점·방송탑·센터·체육관·철도역·지하통로 두 입구·북문이고, 모든 문은 앞 칸에서 걸어 닿는다", () => {
    expect(gold.doors.map((d) => [d.x, d.y, d.interior])).toEqual([
      [63, 39, "goldenrod-dept-1f"], [64, 39, "goldenrod-dept-1f"], [15, 23, "goldenrod-radio-tower"], [51, 39, "goldenrod-center"],
      [65, 13, "goldenrod-gym"], [47, 24, "goldenrod-station"], [40, 37, "goldenrod-underground-w"], [72, 34, "goldenrod-underground-e"],
      [57, 6, "goldenrod-gate-north"], [58, 6, "goldenrod-gate-north"], [59, 6, "goldenrod-gate-north"],
      [75, 13, "goldenrod-devroom"],
    ]);
    expect(gold.exits).toEqual([]);
    expect(gold.connects).toEqual([]);
    const r = reach(gold, [57, 52]);
    const col = buildCollision(mapToScene(gold));
    for (const d of gold.doors) {
      // 문 칸은 걷는 칸('D')이고, 앱이 실내에서 나올 때 서는 문 앞(아래) 칸도 걷는 칸이며 도착 칸에서 닿는다
      expect(col[d.y]![d.x], `문 ${d.x},${d.y}`).toBe("D");
      expect(WALK.includes(col[d.y + 1]![d.x]!), `문 앞 ${d.x},${d.y + 1}`).toBe(true);
      expect(r.has(`${d.x},${d.y + 1}`), `문 앞 도달 ${d.x},${d.y + 1}`).toBe(true);
      expect(r.has(`${d.x},${d.y}`), `문 도달 ${d.x},${d.y}`).toBe(true);
    }
    // 센터 문 이름은 "센터"를 담아 기존 센터 실내·전멸 복귀·공중날기 도착지로 쓰인다
    expect(gold.doors.find((d) => d.interior === "goldenrod-center")!.name).toContain("센터");
  });
  it("걷는 칸은 시설 길뿐이다: 북쪽 구역은 북문 길(x≥56)과 방송탑 섬·문 칸만, 북쪽 끝 6줄·가장자리는 막혀 있다", () => {
    const col = buildCollision(mapToScene(gold));
    for (let y = 0; y < 25; y++) {
      for (let x = 0; x < 82; x++) {
        if (!WALK.includes(col[y]![x]!)) continue;
        const island = x >= 8 && x <= 22 && y >= 21;
        const northRoad = x >= 56 && x <= 68 && y >= 6;
        const devroomYard = x >= 69 && x <= 76 && y >= 14 && y <= 17; // 이스터에그 ③ 개발자 방 앞마당(체육관 앞 광장 동쪽)
        expect(island || northRoad || devroomYard || col[y]![x] === "D", `(${x},${y}) 범위 밖 걷는 칸`).toBe(true); // 문 칸(철도역 (47,24) 등)은 예외
      }
    }
    // 가장자리는 워프 칸 말고는 막혀 있다
    for (let x = 0; x < 82; x++) for (const y of [0, 53]) if (!gold.warps.some((w) => w.x === x && w.y === y)) expect(WALK.includes(col[y]![x]!)).toBe(false);
    for (let y = 0; y < 54; y++) for (const x of [0, 81]) expect(WALK.includes(col[y]![x]!), `(${x},${y})`).toBe(false);
  });
  it("철도 다리 밑(큰길 x56~60, y19~23)과 체육관 앞마당·북문 앞이 이어져 남문에서 북문 앞까지 걸어간다", () => {
    const r = reach(gold, [57, 52]);
    for (const c of ["58,23", "58,19", "58,17", "58,9", "58,7", "65,14", "61,15"]) expect(r.has(c), c).toBe(true);
  });
});
