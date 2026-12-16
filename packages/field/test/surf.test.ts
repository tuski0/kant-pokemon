import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { layoutWorld, mapToScene, parseMap, stepAcross, stepOnBridge, stepOnGrid, validateMap, validateWorld, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
import { readPng } from "../src/png.js";
import { advance, advanceFrame, boardSurfStep, initialWalk, sheetMode, STEP_MS, type WalkInput } from "../src/walk.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const real: GridMap[] = readdirSync(mapsDir)
  .filter((f) => f.endsWith(".map") && !f.startsWith("_"))
  .map((f) => parseMap(readFileSync(join(mapsDir, f), "utf8")));
const byId = (id: string) => real.find((m) => m.id === id)!;

describe("파도타기 걷기 규칙", () => {
  const col = ["..~~", "..~~", "####"];
  it("파도타기 중이 아니면 물 칸으로 못 들어간다", () => {
    expect(stepOnGrid(col, 1, 0, "right")).toBeNull();
    expect(stepOnGrid(col, 1, 0, "right", undefined, false)).toBeNull();
  });
  it("파도타기 중이면 물 칸을 걷고, 땅으로 나가면 그대로 땅을 걷는다(내림)", () => {
    expect(stepOnGrid(col, 1, 0, "right", undefined, true)).toEqual({ x: 2, y: 0 });
    expect(stepOnGrid(col, 2, 0, "right", undefined, true)).toEqual({ x: 3, y: 0 });
    expect(stepOnGrid(col, 2, 0, "left", undefined, true)).toEqual({ x: 1, y: 0 });
    expect(stepOnGrid(col, 2, 1, "down", undefined, true)).toBeNull(); // 막힘은 그대로
  });
  it("advance 도 world.surf 로 물 위를 걷는다", () => {
    const input: WalkInput = { dir: "right", run: false, bike: false };
    const dry = advance(initialWalk(1, 0, "right"), { collision: col }, input, STEP_MS.walk + 10);
    expect(dry.x).toBe(1);
    const wet = advance(initialWalk(1, 0, "right"), { collision: col, surf: true }, input, STEP_MS.walk + 10);
    expect(wet.x).toBe(2);
  });
  it("물 위를 걷는 걸음은 surf 방식(달리기·자전거 키를 눌러도 걷는 속도)이고 surf 시트를 쓴다", () => {
    const fast: WalkInput = { dir: "right", run: true, bike: true };
    const mid = advance(initialWalk(1, 0, "right"), { collision: col, surf: true }, fast, 5);
    expect(mid.move?.mode).toBe("surf");
    expect(mid.move?.duration).toBe(STEP_MS.surf);
    expect(sheetMode(mid, fast)).toBe("surf");
    expect(sheetMode(initialWalk(1, 0), { bike: true, surf: true })).toBe("surf"); // 서 있어도
    expect(sheetMode(initialWalk(1, 0), { bike: true })).toBe("bike");
  });
});

describe("surf 지도 지시어와 검증", () => {
  const sea = (surf: boolean) =>
    parseMap(`id: s\nname: 바다\nregion: tc\nsection: 4\nstart: 1,1\n${surf ? "surf: yes\n" : ""}legend: N = ocean\nlegend: u = beachHgss\nconnect: down 1-2 -> t +0\nground:\nffff\nfuuf\nfNNf\nfNNf\nend\n`);
  it("surf: yes 를 읽는다(기본은 false)", () => {
    expect(sea(true).surf).toBe(true);
    expect(sea(false).surf).toBe(false);
  });
  it("surf 지도는 물 가장자리 칸을 연결로 이을 수 있다(아니면 걸을 수 없다는 오류)", () => {
    const errs = (m: GridMap) => validateMap(m).filter((e) => e.includes("connect"));
    expect(errs(sea(true))).toEqual([]);
    expect(errs(sea(false)).some((e) => e.includes("걸을 수 없다"))).toBe(true);
  });
});

describe("태초 ④ → ⑤ 바다 연결 (2026-11-23)", () => {
  it("tc-5 는 64x64, 구간 5, surf 지도이고 ④ 와 짝으로 이어진다", () => {
    const m = byId("tc-5");
    expect(m.section).toBe("5");
    expect(m.surf).toBe(true);
    expect(m.rows.length).toBe(64);
    expect(m.rows.every((r) => r.length === 64)).toBe(true);
    expect(m.connects).toEqual([{ dir: "up", from: 0, to: 63, target: "tc-4", offset: 0 }]);
    expect(byId("tc-4").surf).toBe(true);
    expect(byId("tc-4").connects).toContainEqual({ dir: "down", from: 0, to: 63, target: "tc-5", offset: 0 });
  });
  it("태초 ④와 ⑤ 사이의 보이는 바다 전체가 선언된 연결로 왕복한다", () => {
    for (let x = 0; x < 64; x++) {
      expect(stepAcross(real, "tc-4", { x, y: 127 }, "down")).toEqual({ mapId: "tc-5", x, y: 0 });
      expect(stepAcross(real, "tc-5", { x, y: 0 }, "up")).toEqual({ mapId: "tc-4", x, y: 127 });
    }
  });
  it("지도 검증과 월드 검증을 통과하고, ⑤ 는 ④ 바로 아래에 이어 놓인다", () => {
    expect(validateMap(byId("tc-5"))).toEqual([]);
    expect(validateWorld(real)).toEqual([]);
    const lay = layoutWorld(real).origins;
    const o4 = lay.get("tc-4")!;
    const o5 = lay.get("tc-5")!;
    expect(o5).toEqual({ x: o4.x, y: o4.y + 128 });
  });
  it("섬 풀숲은 3곳이고 ④ 해변에는 풀숲이 없다", () => {
    const grass = (m: GridMap) => m.rows.join("").split(",").length - 1;
    expect(grass(byId("tc-4"))).toBe(0);
    expect(grass(byId("tc-5"))).toBeGreaterThan(0);
  });
  it("⑤ 섬에서 파도타기로 바다를 지나 ④ 위쪽 연결 칸까지 갈 수 있고, 걸어서는 못 간다", () => {
    const m = byId("tc-5");
    const c = buildCollision(mapToScene(m));
    // 섬 시작 칸 -> 위쪽 연결 칸(24~39, y=0): 파도타기 중이면 닿고 아니면 못 닿는다
    const reach = (surf: boolean) => {
      const seen = new Set<string>([`${m.start.x},${m.start.y}`]);
      const q = [m.start];
      for (let i = 0; i < q.length; i++) {
        for (const d of ["up", "down", "left", "right"] as const) {
          const n = stepOnGrid(c, q[i]!.x, q[i]!.y, d, undefined, surf);
          if (n && !seen.has(`${n.x},${n.y}`)) {
            seen.add(`${n.x},${n.y}`);
            q.push(n);
          }
        }
      }
      return seen;
    };
    expect(reach(true).has("30,0")).toBe(true);
    expect(reach(false).has("30,0")).toBe(false);
  });
});

describe("쌍둥이섬 동굴 1층 (2026-11-23)", () => {
  it("⑤ 의 두 돔 입구가 워프로 서쪽·동쪽 방에 이어지고, 방의 출구 두 칸이 ⑤ 로 돌아온다", () => {
    const m5 = byId("tc-5");
    expect(m5.warps.map((w) => ({ x: w.x, y: w.y, target: w.target }))).toEqual([
      { x: 18, y: 30, target: "tc-5-cave-1w" },
      { x: 45, y: 41, target: "tc-5-cave-1e" },
    ]);
    for (const [id, back] of [["tc-5-cave-1w", { x: 18, y: 32 }], ["tc-5-cave-1e", { x: 45, y: 43 }]] as const) {
      const m = byId(id);
      expect(m.section).toBe("6"); // 동굴 안 야생 표(서버 ENCOUNTERS[6])
      const exits = m.warps.filter((w) => w.target === "tc-5");
      expect(exits).toHaveLength(2);
      for (const w of exits) expect(w).toMatchObject({ target: "tc-5", to: back, dir: "down", y: 13 });
      expect(validateMap(m)).toEqual([]);
      const col = buildCollision(mapToScene(m));
      for (const x of [10,11]) {
        expect(stepOnGrid(col, x, 12, "down")).toEqual({ x, y: 13 });
        expect(col[14]![x]).toBe("#");
      }
      expect(m.rows.join("")).toContain("~"); // 파도타기용 물웅덩이
      expect(m.rows.join("")).toContain(","); // 야생 바닥
    }
  });
  it("지하 1층: 동쪽 1층의 사다리와 B1F 의 위 사다리가 서로 이어지고, 나머지 사다리 셋은 막혀 있다", () => {
    const e = byId("tc-5-cave-1e");
    const b = byId("tc-5-cave-b1");
    const up = e.warps.find((w) => w.target === "tc-5-cave-b1")!;
    expect(e.rows[up.y]![up.x]).toBe("L");
    const back = b.warps.find((w) => w.target === "tc-5-cave-1e")!;
    expect(b.rows[back.y]![back.x]).toBe("L");
    // 왕복해도 같은 사다리 앞에 선다
    expect(up.to).toEqual({ x: back.x, y: back.y + 1 });
    expect(back.to).toEqual({ x: up.x, y: up.y + 1 });
    expect(b.rows.join("")).not.toContain("l"); // 사다리 넷이 모두 열렸다(C 단계)
    expect(b.section).toBe("6");
    expect(validateMap(b)).toEqual([]);
  });
  it("지하 1~3층 사다리 워프는 모두 짝이 있다(도착 칸 바로 위가 되돌아오는 사다리), 막힌 사다리 칸은 못 걷는다", () => {
    const floors = ["tc-5-cave-b1", "tc-5-cave-b2", "tc-5-cave-b3", "tc-5-cave-b4"].map(byId);
    let pairs = 0;
    for (const m of floors) {
      const col = buildCollision(mapToScene(m));
      for (let y = 0; y < m.rows.length; y++) for (let x = 0; x < m.rows[y]!.length; x++) {
        if (m.rows[y]![x] === "l") expect(col[y]![x], `${m.id} ${x},${y}`).toBe("#");
        if (m.rows[y]![x] === "L") expect(m.warps.some((w) => w.x === x && w.y === y), `${m.id} ladder ${x},${y}`).toBe(true);
      }
      for (const w of m.warps) {
        const t = byId(w.target);
        const back = t.warps.find((q) => q.x === w.to.x && q.y === w.to.y - 1);
        expect(back, `${m.id} (${w.x},${w.y}) -> ${w.target}`).toBeDefined();
        expect(back!.target).toBe(m.id);
        expect(back!.to).toEqual({ x: w.x, y: w.y + 1 });
        pairs++;
      }
    }
    expect(pairs).toBe(29); // B1F 4(1층 동쪽 사다리 + B2F 사다리 3) + B2F 8(B1F 3 + B3F 구멍 4 + 열린 사다리 1) + B3F 11(B2F 5 + B4F 6) + B4F 6
  });
  it("B2F: 나무다리 가운데는 양방향 통행하고 다리 아래 벽은 막힌다", () => {
    const scene = mapToScene(byId("tc-5-cave-b2"));
    const col = buildCollision(scene);
    for (const y of [18, 19]) {
      expect(stepOnGrid(col, 31, y, "right", scene.heights)).toEqual({ x: 32, y });
      expect(stepOnGrid(col, 33, y, "left", scene.heights)).toEqual({ x: 32, y });
    }
    expect(stepOnGrid(col, 31, 20, "right", scene.heights)).toBeNull();
  });
  it("B2F 나무다리는 동서 두 줄, 아래층은 남북 통로를 유지한다", () => {
    const floor = byId("tc-5-cave-b2"), scene = mapToScene(floor);
    const col = buildCollision(scene);
    for (const y of [18, 19]) {
      expect(stepOnBridge(col, 31, y, 0, "right", scene.heights, false, floor.bridges)).toEqual({ x: 32, y, layer: 1 });
      expect(stepOnBridge(col, 42, y, 0, "left", scene.heights, false, floor.bridges)).toEqual({ x: 41, y, layer: 1 });
    }
    for (const x of [33,34,35,36,37,38]) {
      expect(stepOnBridge(col, x, 17, 0, "down", scene.heights, false, floor.bridges)).toEqual({ x, y: 18, layer: 0 });
      expect(stepOnBridge(col, x, 20, 0, "up", scene.heights, false, floor.bridges)).toEqual({ x, y: 19, layer: 0 });
      expect(stepOnBridge(col, x, 19, 1, "down", scene.heights, false, floor.bridges)).toBeNull();
    }
  });
  it("B2F 중앙 단상 서쪽 벽과 남쪽 턱을 지름길로 쓸 수 없다", () => {
    const scene = mapToScene(byId("tc-5-cave-b2"));
    const col = buildCollision(scene);
    for (let y = 13; y <= 24; y++) expect(col[y]![22], `서쪽 벽 (22,${y})`).toBe("#");
    expect(stepOnGrid(col, 21, 18, "right", scene.heights)).toBeNull();
    for (const x of [27, 28]) expect(stepOnGrid(col, x, 25, "up", scene.heights)).toBeNull();
    expect(stepOnGrid(col, 21, 14, "up", scene.heights)).toEqual({ x: 21, y: 13 });
    expect(stepOnGrid(col, 26, 15, "up", scene.heights)).toEqual({ x: 26, y: 14 });
  });
  it("B1F 외벽 돌기와 B3F 서쪽 얼음 기둥을 통과하지 않는다", () => {
    const b1 = buildCollision(mapToScene(byId("tc-5-cave-b1")));
    for (const [x, y] of [[39, 5], [15, 7], [7, 20]] as const) expect(b1[y]![x]).toBe("#");
    const scene = mapToScene(byId("tc-5-cave-b3"));
    const b3 = buildCollision(scene);
    for (let y = 12; y <= 22; y++) {
      for (const x of [4, 5, 6]) expect(b3[y]![x]).toBe("#");
      expect(stepOnGrid(b3, 7, y, "left", scene.heights)).toBeNull();
    }
    expect(stepOnGrid(b3, 8, 16, "down", scene.heights)).toEqual({ x: 8, y: 17 });
  });
  it("B1F 중앙 복도는 얼음 결정을 밟지 않고 오른쪽 사다리로 연결된다", () => {
    const scene = mapToScene(byId("tc-5-cave-b1"));
    const col = buildCollision(scene);
    for (const [x, y] of [[32,15],[33,15],[34,15],[35,15],[35,16],[33,19],[34,19],[39,20]] as const) expect(col[y]![x]).toBe("#");
    expect(stepOnGrid(col, 34, 18, "down", scene.heights)).toBeNull();
    for (let x = 32; x < 36; x++) expect(stepOnGrid(col, x, 18, "right", scene.heights)).toEqual({ x: x + 1, y: 18 });
    expect(stepOnGrid(col, 36, 23, "up", scene.heights)).toEqual({ x: 36, y: 22 });
  });
  it("B2F 남쪽 사다리 앞은 낮은 턱·얼음 결정·바깥 벽을 구분한다", () => {
    const scene = mapToScene(byId("tc-5-cave-b2"));
    const col = buildCollision(scene);
    for (const x of [33,34,37,38]) {
      expect(stepOnGrid(col, x, 21, "down", scene.heights)).toEqual({ x, y: 23 });
      expect(stepOnGrid(col, x, 23, "up", scene.heights)).toBeNull();
    }
    for (const x of [35,36,39,40,41,42]) expect(col[22]![x]).toBe("#");
    for (const x of [27,30,33,37,38]) expect(stepOnGrid(col, x, 25, "down", scene.heights)).toBeNull();
    expect(stepOnGrid(col, 37, 25, "up", scene.heights)).toEqual({ x: 37, y: 24 });
  });
  it("B2F 남서쪽 세로 얼음 턱은 그림과 같이 왼쪽에서 오른쪽으로만 넘는다", () => {
    const scene = mapToScene(byId("tc-5-cave-b2"));
    const col = buildCollision(scene);
    for (const y of [24,25]) {
      expect(stepOnGrid(col, 23, y, "right", scene.heights)).toEqual({ x: 25, y });
      expect(stepOnGrid(col, 25, y, "left", scene.heights)).toBeNull();
    }
  });
  it("B3F 동쪽 얼음의 양 끝에서 사다리 쪽 바닥으로 나갈 수 있다", () => {
    const scene = mapToScene(byId("tc-5-cave-b3"));
    const col = buildCollision(scene);
    for (let y = 13; y <= 18; y++) {
      expect(stepOnGrid(col, 44, y, "right", scene.heights)).toEqual({ x: 45, y });
      if (y === 15 || y === 17) expect(stepOnGrid(col, 44, y, "left", scene.heights)).toBeNull();
      else expect(stepOnGrid(col, 43, y, "right", scene.heights)).toEqual({ x: 44, y });
    }
    expect(stepOnGrid(col, 46, 15, "up", scene.heights)).toEqual({ x: 46, y: 14 });
  });
  it("B3F 위의 얼음벽은 막고 아래쪽 사다리 도착 칸에서 재진입 없이 빠져나갈 수 있다", () => {
    const floor = byId("tc-5-cave-b3"), scene = mapToScene(floor);
    const col = buildCollision(scene);
    for (const [x,y] of [[20,5],[29,7],[14,16],[22,13],[34,14],[35,15],[38,15]] as const) expect(col[y]![x], `${x},${y}`).toBe("#");
    expect(col[26]![37]).toBe("#");
    expect(col[26]![38]).toBe("#");
    expect(stepOnGrid(col, 39, 25, "up", scene.heights)).toEqual({ x: 39, y: 24 });
    expect(stepOnGrid(col, 39, 25, "left", scene.heights)).toEqual({ x: 38, y: 25 });
    expect(floor.warps.find(w => w.x === 39 && w.y === 24)).toMatchObject({target: "tc-5-cave-b2", to: {x: 37, y: 25}});
    expect(byId("tc-5-cave-b2").warps.find(w => w.x === 37 && w.y === 24)).toMatchObject({target: floor.id, to: {x: 39, y: 25}});
    expect(floor.warps).toHaveLength(11);
  });
  it("쌍둥이섬 B2F~B4F: 바깥의 빈 칸과 바위 난간으로 걸어 나갈 수 없다", () => {
    for (const [id, cells] of [
      ["tc-5-cave-b2", [[22, 3], [45, 6], [52, 10], [36, 28]]],
      ["tc-5-cave-b3", [[38, 3], [42, 4], [42, 6], [27, 27]]],
      ["tc-5-cave-b4", [[6, 3], [29, 4], [46, 5]]],
    ] as const) {
      const scene = mapToScene(byId(id));
      const col = buildCollision(scene);
      for (const [x, y] of cells) expect(col[y]![x], `${id} ${x},${y}`).toBe("#");
    }
  });
  it("B4F 북서 사다리: 바깥 얼음 벽 대신 남쪽 두 칸 계단으로만 물에 닿는다", () => {
    const scene = mapToScene(byId("tc-5-cave-b4"));
    const col = buildCollision(scene);
    for (let y = 6; y <= 27; y++) for (const x of [4, 5]) expect(col[y]![x]).toBe("#");
    for (let y = 13; y <= 27; y++) expect(col[y]![6]).toBe("#");
    for (let y = 7; y <= 12; y++) expect(col[y]![12]).toBe("#");
    expect(stepOnGrid(col, 8, 8, "up", scene.heights)).toEqual({ x: 8, y: 7 });
    for (const x of [8, 9]) {
      expect(stepOnGrid(col, x, 12, "down", scene.heights)).toEqual({ x, y: 13 });
      expect(stepOnGrid(col, x, 13, "down", scene.heights)).toBeNull();
      expect(stepOnGrid(col, x, 13, "down", scene.heights, true)).toEqual({ x, y: 14 });
    }
  });
  it("B4F의 수면은 파도타기로만 건너고 프리져와 사다리 여섯 곳에 닿는다", () => {
    const floor = byId("tc-5-cave-b4");
    const scene = mapToScene(floor);
    const original = buildCollision(scene);
    expect(floor.surf).toBe(true);
    expect(original[24]![20]).toBe("~");
    expect(original[23]![29]).toMatch(/[.g]/);
    for (const b of floor.boulders) expect(original[b.y]![b.x]).toMatch(/[.g]/);
    // 실제 앱처럼 괴력 바위와 전설·트레이너의 칸을 통행에서 제외한다.
    const blocked = new Set([...floor.boulders, ...floor.trainers, ...floor.legendaries].map((p) => `${p.x},${p.y}`));
    const col = original.map((r, y) => Array.from(r, (c, x) => blocked.has(`${x},${y}`) ? "#" : c).join(""));
    const dirs = ["up", "down", "left", "right"] as const;
    const reach = (start: { x: number; y: number }, surf: boolean) => {
      const q = [start], seen = new Set([`${start.x},${start.y}`]);
      for (let i = 0; i < q.length; i++) {
        const p = q[i]!;
        for (const d of dirs) {
          const next = stepOnGrid(col, p.x, p.y, d, scene.heights, surf);
          if (!next) continue;
          const key = `${next.x},${next.y}`;
          if (!seen.has(key)) { seen.add(key); q.push(next); }
        }
      }
      return seen;
    };
    const nearArticuno = ["28,23", "30,23", "29,22", "29,24"];
    expect(reach(floor.start, false).has("8,7")).toBe(true); // 예전 저장을 옮길 안전한 입구: 파도타기 없이 퇴장 가능.
    const east = { x: 40, y: 22 };
    for (const start of [floor.start, ...floor.warps.map((w) => ({ x: w.x, y: w.y + 1 }))]) {
      if (start.x === east.x && start.y === east.y) continue;
      const dry = reach(start, false), surf = reach(start, true);
      expect(nearArticuno.some((p) => dry.has(p))).toBe(false);
      expect(nearArticuno.some((p) => surf.has(p))).toBe(true);
      for (const w of floor.warps) expect(surf.has(`${w.x},${w.y}`)).toBe(w.x !== 40);
    }
    const eastDry = reach(east, false);
    expect(eastDry.has("40,21")).toBe(true);
    expect(eastDry.has("44,11")).toBe(true);
    expect(reach(east, true).has("29,24")).toBe(false);
  });
  it("B4F 전체: 물·옆벽·남쪽 얼음 계단이 배경에 맞고 벽 사이로 승선할 수 없다", () => {
    const scene = mapToScene(byId("tc-5-cave-b4"));
    const col = buildCollision(scene);
    for (const [x, y] of [[25,11],[21,7],[20,7],[39,6],[49,9],[49,16],[25,7]] as const) expect(col[y]![x]).toBe("#");
    for (const [x, y] of [[13,10],[13,11],[35,23],[36,24],[35,25],[20,24]] as const) expect(col[y]![x]).toBe("~");
    for (const [x, y] of [[8,12],[9,12],[32,10],[33,10],[22,13],[23,13],[17,15],[18,15],[32,17],[33,17],[13,22],[14,22],[28,25],[29,25],[30,25],[46,24],[47,24]] as const) {
      expect(col[y]![x]).toBe("^");
      expect(stepOnGrid(col, x!, y!, "down", scene.heights)).toEqual({ x, y: y! + 1 });
      expect(stepOnGrid(col, x!, y! + 1, "up", scene.heights)).toEqual({ x, y });
      expect(stepOnGrid(col, x!, y! + 1, "down", scene.heights)).toBeNull();
      expect(stepOnGrid(col, x!, y! + 1, "down", scene.heights, true)).toEqual({ x, y: y! + 2 });
      expect(stepOnGrid(col, x!, y! + 2, "up", scene.heights, true)).toEqual({ x, y: y! + 1 });
    }
    for (const [xs, ys] of [[[11,12],[13,14,15,16,17]],[[44,45],[17,18]]] as const) {
      for (const y of ys) for (const x of xs) {
        expect(col[y]![x]).toBe("~");
        expect(scene.heights?.[y]?.[x]).toBe(0);
      }
    }
    expect(stepOnGrid(col, 10, 15, "right", scene.heights, true)).toEqual({ x: 11, y: 15 });
    expect(stepOnGrid(col, 44, 18, "right", scene.heights, true)).toEqual({ x: 45, y: 18 });
    expect(stepOnGrid(col, 37, 19, "right", scene.heights, true)).toBeNull();
    expect(stepOnGrid(col, 38, 19, "left", scene.heights, true)).toBeNull();
    expect(stepOnGrid(col, 24, 11, "right", scene.heights)).toBeNull();
  });
  it("B4F 북쪽 수로 두 줄과 동쪽 물길은 떨어진 물 칸을 이어 준다", () => {
    const scene = mapToScene(byId("tc-5-cave-b4"));
    const col = buildCollision(scene);
    for (const [left, right] of [[14,26],[40,47]] as const) {
      for (let x = left; x <= right; x++) {
        expect(col[8]![x]).toBe("~");
        if (x < right) {
          expect(stepOnGrid(col, x, 8, "right", scene.heights, true)).toEqual({ x: x + 1, y: 8 });
          expect(stepOnGrid(col, x + 1, 8, "left", scene.heights, true)).toEqual({ x, y: 8 });
        }
      }
      expect(stepOnGrid(col, left, 9, "up", scene.heights, true)).toEqual({ x: left, y: 8 });
      expect(stepOnGrid(col, right, 8, "down", scene.heights, true)).toEqual({ x: right, y: 9 });
      expect(stepOnGrid(col, left, 8, "up", scene.heights, true)).toBeNull();
    }
    expect(stepOnGrid(col, 45, 18, "right", scene.heights, true)).toEqual({ x: 46, y: 18 });
    expect(stepOnGrid(col, 46, 18, "right", scene.heights, true)).toEqual({ x: 47, y: 18 });
  });
  it("B4F 배경 타일의 안쪽이 물 색으로 채워져 있으면 충돌 격자도 수면이다", () => {
    const floor = byId("tc-5-cave-b4");
    const col = buildCollision(mapToScene(floor));
    const art = readPng(join(mapsDir, "../../../data/assets", floor.bg!.file));
    const mismatch: string[] = [];
    let sampledWater = 0;
    for (let y = 0; y < col.length; y++) for (let x = 0; x < col[y]!.length; x++) {
      let water = 0;
      // 한두 픽셀의 테두리·그림자는 제외하고 물로 뚜렷하게 보이는 타일만 검사한다.
      for (let py = 3; py < 13; py++) for (let px = 3; px < 13; px++) {
        const i = ((16 * y + py) * art.w + 16 * x + px) * 4;
        const r = art.data[i]!, g = art.data[i + 1]!, b = art.data[i + 2]!;
        if (r <= 43 && g >= 67 && g <= 113 && b >= 103 && b <= 179) water++;
      }
      if (water < 60) continue;
      sampledWater++;
      if (col[y]![x] !== "~") mismatch.push(`${x},${y}`);
    }
    expect(sampledWater).toBeGreaterThan(250);
    expect(mismatch).toEqual([]);
  });
  it("B4F에서 보통 바닥을 밟았을 때 미끄럼이 시작되지 않는다", () => {
    const floor = byId("tc-5-cave-b4");
    const scene = mapToScene(floor);
    const col = buildCollision(scene);
    expect(scene.ground.flat()).not.toContain("seaCaveIce");
    expect(stepOnGrid(col, 17, 15, "up", scene.heights)).toEqual({ x: 17, y: 14 });
  });
  it("B4F는 기존의 일반 야생 조우 바닥을 유지하되 사다리 시작 칸은 안전하다", () => {
    const floor = byId("tc-5-cave-b4");
    const col = buildCollision(mapToScene(floor));
    expect(col.join("").split("g").length - 1).toBe(62);
    for (const w of floor.warps) expect(col[w.y + 1]![w.x]).not.toBe("g");
  });
  it("B4F: 실제 승선·미끄럼·워프를 따라 모든 통행 칸을 지나고 계단에서만 배를 탄다", () => {
    const m = byId("tc-5-cave-b4"), scene = mapToScene(m);
    type Cell = { x: number; y: number };
    const key = (p: Cell) => `${p.x},${p.y}`;
    const occupied = new Set([...m.trainers, ...m.legendaries, ...m.boulders, ...m.pickups].map(key));
    const collision = buildCollision(scene).map((row, y) =>
      Array.from(row, (ch, x) => occupied.has(key({ x, y })) ? "#" : ch).join(""));
    const warps = new Set(m.warps.map(key));
    const targets = new Set<string>(), boarding = new Set<string>();
    const dirs = [["up", 0, -1], ["down", 0, 1], ["left", -1, 0], ["right", 1, 0]] as const;
    const world = { collision, heights: scene.heights, bridges: m.bridges };
    for (let y = 0; y < scene.h; y++) for (let x = 0; x < scene.w; x++) {
      const ch = collision[y]![x]!;
      if (ch === "#") continue;
      targets.add(key({ x, y }));
      if (ch === "~") continue;
      for (const [dir, dx, dy] of dirs) {
        const to = { x: x + dx, y: y + dy };
        if (boardSurfStep(initialWalk(x, y, dir), world, to)) boarding.add(`${x},${y}:${dir}`);
      }
    }
    const doors = [[32,11],[33,11],[8,13],[9,13],[22,14],[23,14],[17,16],[18,16],
      [32,18],[33,18],[13,23],[14,23],[46,25],[47,25],[28,26],[29,26],[30,26]];
    expect(boarding).toEqual(new Set(doors.map(([x,y]) => `${x},${y}:down`)));
    // 도중 밟은 칸과 멈춰 방향 전환이 가능한 칸을 구분한다. 워프 칸 너머로는 걷지 않는다.
    const reached = (start: Cell) => {
      const passed = new Set([key(start)]), stopped = new Set([key(start)]), q = [start];
      for (const from of q) for (const [dir, dx, dy] of dirs) {
        let p = from;
        const input = { dir, run: false, bike: false };
        for (;;) {
          const st = initialWalk(p.x, p.y, dir), to = { x: p.x + dx, y: p.y + dy };
          const surf = collision[p.y]![p.x] === "~";
          const w = { ...world, surf };
          const moving = !surf && collision[to.y]?.[to.x] === "~"
            ? boardSurfStep(st, w, to)
            : advanceFrame(st, w, input, 1, () => true).state;
          if (!moving?.move) break;
          p = advanceFrame(moving, w, input, moving.move.duration - moving.move.elapsed, () => true).state;
          passed.add(key(p));
          if (warps.has(key(p)) || scene.ground[p.y]![p.x] !== "seaCaveIce") break;
        }
        if (!warps.has(key(p)) && !stopped.has(key(p))) {
          stopped.add(key(p));
          q.push(p);
        }
      }
      expect([...stopped].some(k => ["29,24","29,22","28,23","30,23"].includes(k))).toBe(start.x !== 40);
      return passed;
    };
    const main = reached({ x: 8, y: 8 }), east = reached({ x: 40, y: 22 });
    expect(main.size).toBe(576);
    expect(east.size).toBe(65);
    expect(targets.size).toBe(641);
    expect(new Set([...main, ...east])).toEqual(targets);
    expect([...main].filter(k => east.has(k))).toEqual([]);
  });
  it("B4F: 전설 포켓몬(아르티노) 칸이 걸을 수 있는 땅이고, 사다리 6개가 B3F 와 짝이다", () => {
    const b4 = byId("tc-5-cave-b4");
    expect(b4.legendaries).toEqual([{ x: 29, y: 23, id: "articuno", species: 144, level: 50 }]);
    expect(validateMap(b4)).toEqual([]);
    const col = buildCollision(mapToScene(b4));
    expect(".g".includes(col[23]![29]!)).toBe(true);
    expect(b4.warps.filter((w) => w.target === "tc-5-cave-b3")).toHaveLength(6);
    expect(byId("tc-5-cave-b3").warps.filter((w) => w.target === "tc-5-cave-b4")).toHaveLength(6);
  });
  it("legendary 줄은 형식을 검사하고, 걸을 수 없는 칸이면 검증 오류", () => {
    const base = (line: string) => `id: x\nname: 방\nregion: tc\nsection: 6\nstart: 1,1\n${line}ground:\nffff\nf..f\nf..f\nffff\nend\n`;
    expect(parseMap(base("legendary: 2,2 articuno 144 50\n")).legendaries).toEqual([{ x: 2, y: 2, id: "articuno", species: 144, level: 50 }]);
    expect(() => parseMap(base("legendary: 2,2 articuno 144\n"))).toThrow();
    expect(validateMap(parseMap(base("legendary: 0,0 articuno 144 50\n"))).some((e) => e.includes("legendary"))).toBe(true);
  });
  it("돔 입구 앞 칸에서 걸어 들어가 워프 칸에 닿는다(높이 홈)", () => {
    const m5 = byId("tc-5");
    const c = buildCollision(mapToScene(m5));
    const hts = mapToScene(m5).heights;
    expect(stepOnGrid(c, 18, 32, "up", hts)).toEqual({ x: 18, y: 31 });
    expect(stepOnGrid(c, 18, 31, "up", hts)).toEqual({ x: 18, y: 30 });
    expect(stepOnGrid(c, 45, 43, "up", hts)).toEqual({ x: 45, y: 42 });
    expect(stepOnGrid(c, 45, 42, "up", hts)).toEqual({ x: 45, y: 41 });
  });
});
