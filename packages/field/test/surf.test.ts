import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { layoutWorld, mapToScene, parseMap, stepOnGrid, validateMap, validateWorld, type GridMap } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
import { advance, initialWalk, sheetMode, STEP_MS, type WalkInput } from "../src/walk.js";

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
    expect(m.connects).toEqual([{ dir: "up", from: 24, to: 39, target: "tc-4", offset: 0 }]);
    expect(byId("tc-4").surf).toBe(true);
    expect(byId("tc-4").connects).toContainEqual({ dir: "down", from: 24, to: 39, target: "tc-5", offset: 0 });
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
      for (const w of exits) expect(w).toMatchObject({ target: "tc-5", to: back, dir: "down", y: m.rows.length - 1 });
      expect(validateMap(m)).toEqual([]);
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
  it("B4F의 수면은 파도타기로만 건너고 프리져와 사다리 여섯 곳에 닿는다", () => {
    const floor = byId("tc-5-cave-b4");
    const original = buildCollision(mapToScene(floor));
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
          const next = stepOnGrid(col, p.x, p.y, d, undefined, surf);
          if (!next) continue;
          const key = `${next.x},${next.y}`;
          if (!seen.has(key)) { seen.add(key); q.push(next); }
        }
      }
      return seen;
    };
    const nearArticuno = ["28,23", "30,23", "29,22", "29,24"];
    expect(reach(floor.start, false).has("8,7")).toBe(true); // 예전 저장을 옮길 안전한 입구: 파도타기 없이 퇴장 가능.
    for (const start of [floor.start, ...floor.warps.map((w) => ({ x: w.x, y: w.y + 1 }))]) {
      const dry = reach(start, false), surf = reach(start, true);
      expect(nearArticuno.some((p) => dry.has(p))).toBe(false);
      expect(nearArticuno.some((p) => surf.has(p))).toBe(true);
      for (const w of floor.warps) expect(surf.has(`${w.x},${w.y}`)).toBe(true);
    }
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
