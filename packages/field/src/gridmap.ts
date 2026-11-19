// 글자 격자 지도(.map) 형식: 파서, 검증, 장면 변환. 순수 함수(파일 읽기는 호출하는 쪽).
//
// ---- 형식 ----
// 줄 맨 앞이 '#'인 줄은 주석(ground 블록 안은 제외). 빈 줄은 무시. 한 줄에 하나씩:
//   id: tc-1                      지도 id (파일 이름과 맞춘다)
//   name: 태초 ① 입구 풀숲         화면에 보일 이름
//   region: tc                    world.ts 지역 id(광장은 plaza)
//   section: 1                    구간 번호(1~5), 마을은 town, 광장은 none
//   start: 10,2                   BFS 시작 칸(플레이어가 처음 서는 칸)
//   legend: x = paletteId         글자 추가·바꾸기(바닥·오토타일·장식·한 칸 소품·나무·울타리만)
//   building: center 7,5          건물 id(palette.ts)와 막히는 영역(footprint) 왼쪽 위 칸. 지붕은 그 위로 그려짐
//   door: 8,9 -> plaza-center 센터   건물 문 칸 -> 실내 지도 id, 이름(실내는 아직 없음). 건물마다 하나씩 모두 적는다
//   exit: 10,29-11,29 -> tc-1 @10,1 입구 풀숲   가장자리 칸 범위 -> 다른 지도 id, 도착 칸(범위 첫 칸 기준, 둘째 칸부터 같은 방향으로 이동)
//   exit: 0,12-0,13 -> pending 숲   아직 없는 지도(준비 중)
//   sign: 22,7 안내 글            글자 S 칸에 붙는 표지판 글(짧게)
//   ground:                       이 다음 줄부터 end 까지가 격자(한 글자 = 한 칸, 16px 원본 기준)
//   end
//
// ---- 기본 글자 ----
//   .  짧은 풀(바닥)          s  모래              #  포장(광장 돌바닥)
//   =  흙길(오토타일)         ,  풀숲(야생, 오토타일)   ~  물(직사각형 덩어리만, 2x2 이상)
//   T  나무: 반드시 2x2 덩어리 하나가 나무 한 그루(막히는 칸). 그림은 왼쪽 위로 반 칸·두 줄 튀어나옴
//   o  바위   f  울타리(이웃에 따라 가로·세로)   S  표지판   *  분홍 꽃   +  흰 꽃   '  풀 조각   "  진한 풀 조각
// 건물·출구·문은 글자가 아니라 위 목록으로 놓는다. 건물 칸의 바닥 글자는 '.' 이어야 한다.
import { PALETTE, type Collision, type ObjectDef, type PaletteId } from "./palette.js";
import { buildCollision, type Placed, type StretchPlaced, type TownScene } from "./town.js";

export interface Pt {
  x: number;
  y: number;
}
export interface BuildingDef {
  id: PaletteId;
  /** 막히는 영역(footprint) 왼쪽 위 칸 */
  x: number;
  y: number;
}
export interface DoorDef extends Pt {
  interior: string;
  name: string;
}
export interface ExitDef {
  from: Pt;
  to: Pt;
  /** 다른 지도 id 또는 "pending" */
  target: string;
  /** 도착 칸(대상 지도 안, 범위 첫 칸 기준). pending이면 없음 */
  arrival?: Pt;
  label: string;
}
export interface SignDef extends Pt {
  text: string;
}
export interface GridMap {
  id: string;
  name: string;
  region: string;
  section: string;
  start: Pt;
  legend: Record<string, string>;
  rows: string[];
  buildings: BuildingDef[];
  doors: DoorDef[];
  exits: ExitDef[];
  signs: SignDef[];
}

export const DEFAULT_LEGEND: Record<string, string> = {
  ".": "grass",
  s: "sand",
  "#": "townPaving",
  "=": "dirtPath",
  ",": "tallGrass",
  "~": "pond",
  T: "tree",
  o: "boulder",
  f: "fence",
  S: "sign",
  "*": "flowers",
  "+": "flowerWhite",
  "'": "tuft",
  '"': "tuftDark",
};

const BUILDING_KINDS = new Set(["house", "center", "shop", "gym", "cave"]);

export class MapSyntaxError extends Error {}

function pt(s: string, line: string): Pt {
  const m = /^(-?\d+),(-?\d+)$/.exec(s.trim());
  if (!m) throw new MapSyntaxError(`좌표 형식 오류 "${s}" (줄: ${line})`);
  return { x: Number(m[1]), y: Number(m[2]) };
}

export function parseMap(text: string): GridMap {
  const lines = text.replace(/\r/g, "").split("\n");
  const map: GridMap = {
    id: "",
    name: "",
    region: "",
    section: "",
    start: { x: -1, y: -1 },
    legend: {},
    rows: [],
    buildings: [],
    doors: [],
    exits: [],
    signs: [],
  };
  let i = 0;
  let sawGround = false;
  while (i < lines.length) {
    const raw = lines[i++]!;
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const m = /^([a-z]+):\s*(.*)$/.exec(line);
    if (!m) throw new MapSyntaxError(`알 수 없는 줄: ${line}`);
    const key = m[1]!;
    const val = m[2]!;
    switch (key) {
      case "id": map.id = val; break;
      case "name": map.name = val; break;
      case "region": map.region = val; break;
      case "section": map.section = val; break;
      case "start": map.start = pt(val, line); break;
      case "legend": {
        const lm = /^(\S)\s*=\s*(\S+)$/.exec(val);
        if (!lm) throw new MapSyntaxError(`legend 형식 오류: ${line}`);
        map.legend[lm[1]!] = lm[2]!;
        break;
      }
      case "building": {
        const bm = /^(\w+)\s+(-?\d+,-?\d+)$/.exec(val);
        if (!bm) throw new MapSyntaxError(`building 형식 오류: ${line}`);
        map.buildings.push({ id: bm[1] as PaletteId, ...pt(bm[2]!, line) });
        break;
      }
      case "door": {
        const dm = /^(-?\d+,-?\d+)\s*->\s*(\S+)\s*(.*)$/.exec(val);
        if (!dm) throw new MapSyntaxError(`door 형식 오류: ${line}`);
        map.doors.push({ ...pt(dm[1]!, line), interior: dm[2]!, name: dm[3]! });
        break;
      }
      case "exit": {
        const em = /^(-?\d+,-?\d+)-(-?\d+,-?\d+)\s*->\s*(\S+)\s*(?:@(-?\d+,-?\d+))?\s*(.*)$/.exec(val);
        if (!em) throw new MapSyntaxError(`exit 형식 오류: ${line}`);
        map.exits.push({
          from: pt(em[1]!, line),
          to: pt(em[2]!, line),
          target: em[3]!,
          arrival: em[4] ? pt(em[4], line) : undefined,
          label: em[5]!,
        });
        break;
      }
      case "sign": {
        const sm = /^(-?\d+,-?\d+)\s+(.+)$/.exec(val);
        if (!sm) throw new MapSyntaxError(`sign 형식 오류: ${line}`);
        map.signs.push({ ...pt(sm[1]!, line), text: sm[2]! });
        break;
      }
      case "ground": {
        sawGround = true;
        for (;;) {
          if (i >= lines.length) throw new MapSyntaxError("ground 블록에 end 가 없다");
          const g = lines[i++]!;
          if (g.trim() === "end") break;
          map.rows.push(g);
        }
        break;
      }
      default:
        throw new MapSyntaxError(`알 수 없는 키 "${key}"`);
    }
  }
  if (!sawGround) throw new MapSyntaxError("ground 블록이 없다");
  return map;
}

// ---- 장면으로 변환(오류는 모아서 돌려준다) ----

export interface Compiled {
  scene: TownScene;
  errors: string[];
}

const cellOf = (x: number, y: number) => `${x},${y}`;

export function compileMap(map: GridMap): Compiled {
  const errors: string[] = [];
  const err = (m: string) => errors.push(`[${map.id || "?"}] ${m}`);
  const H = map.rows.length;
  const W = H > 0 ? map.rows[0]!.length : 0;
  const legend: Record<string, string> = { ...DEFAULT_LEGEND, ...map.legend };

  const scene: TownScene = {
    w: W,
    h: H,
    ground: Array.from({ length: H }, () => Array<PaletteId>(W).fill("grass")),
    auto: Array.from({ length: H }, () => Array<PaletteId | null>(W).fill(null)),
    decals: [],
    stretches: [],
    objects: [],
  };

  // legend 항목 확인
  for (const [ch, id] of Object.entries(map.legend)) {
    if (id === "fence" || id === "tree") continue;
    const d = (PALETTE as Record<string, (typeof PALETTE)[PaletteId]>)[id];
    if (!d) err(`legend '${ch}' = ${id}: 팔레트에 없는 이름`);
    else if (d.type === "object" && !(d.footprint.w === 1 && d.footprint.h === 1 && d.region.cols === 1 && d.region.rows === 1))
      err(`legend '${ch}' = ${id}: 여러 칸 물체는 글자로 못 쓴다(building 으로 놓는다)`);
    else if (d.type === "stretch") err(`legend '${ch}' = ${id}: stretch 는 '~' 기본 글자만`);
  }

  for (let y = 0; y < H; y++)
    if (map.rows[y]!.length !== W) err(`줄 ${y}: 길이 ${map.rows[y]!.length} (첫 줄은 ${W})`);
  if (errors.length > 0) return { scene, errors };

  const isFence = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && legend[map.rows[y]![x]!] === "fence";
  const treeCells = new Set<string>();
  const waterCells = new Set<string>();
  const signCells = new Set<string>();
  const unknown = new Set<string>();

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const ch = map.rows[y]![x]!;
      const id = legend[ch];
      if (!id) {
        unknown.add(ch);
        continue;
      }
      if (id === "tree") {
        treeCells.add(cellOf(x, y));
        continue;
      }
      if (id === "fence") {
        const horiz = isFence(x - 1, y) || isFence(x + 1, y);
        const vert = isFence(x, y - 1) || isFence(x, y + 1);
        scene.objects.push({ id: !horiz && vert ? "fenceV" : "fenceH", x, y });
        continue;
      }
      const d = (PALETTE as Record<string, (typeof PALETTE)[PaletteId]>)[id];
      if (!d) continue; // 위에서 이미 오류
      switch (d.type) {
        case "ground": scene.ground[y]![x] = id as PaletteId; break;
        case "autotile": scene.auto[y]![x] = id as PaletteId; break;
        case "decal": scene.decals.push({ id: id as PaletteId, x, y }); break;
        case "stretch": waterCells.add(cellOf(x, y)); break;
        case "object":
          scene.objects.push({ id: id as PaletteId, x, y });
          if (id === "sign") signCells.add(cellOf(x, y));
          break;
      }
    }
  if (unknown.size > 0) err(`범례에 없는 글자: ${[...unknown].map((c) => `'${c}'`).join(" ")}`);

  // 나무: 2x2 덩어리 하나 = 한 그루(행 우선으로 왼쪽 위부터 묶는다)
  const used = new Set<string>();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = cellOf(x, y);
      if (!treeCells.has(k) || used.has(k)) continue;
      const block = [cellOf(x, y), cellOf(x + 1, y), cellOf(x, y + 1), cellOf(x + 1, y + 1)];
      if (!block.every((c) => treeCells.has(c) && !used.has(c))) {
        err(`나무 'T' 는 2x2 덩어리여야 한다 (${x},${y} 부근)`);
        continue;
      }
      for (const c of block) used.add(c);
      // 나무 그림은 막히는 영역(2x2)에서 왼쪽 1칸·위 2칸 튀어나온다.
      scene.objects.push({ id: "tree", x: x - 1, y: y - 2 });
    }

  // 물: 직사각형 덩어리(2x2 이상)만 -> stretch
  const seen = new Set<string>();
  for (const k of waterCells) {
    if (seen.has(k)) continue;
    const comp: Pt[] = [];
    const stack = [k];
    seen.add(k);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      const [cx, cy] = cur.split(",").map(Number) as [number, number];
      comp.push({ x: cx, y: cy });
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nk = cellOf(cx + dx, cy + dy);
        if (waterCells.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          stack.push(nk);
        }
      }
    }
    const x0 = Math.min(...comp.map((p) => p.x));
    const x1 = Math.max(...comp.map((p) => p.x));
    const y0 = Math.min(...comp.map((p) => p.y));
    const y1 = Math.max(...comp.map((p) => p.y));
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (w * h !== comp.length) err(`물 '~' 덩어리는 직사각형이어야 한다 (${x0},${y0} 부근)`);
    else if (w < 2 || h < 2) err(`물 '~' 덩어리는 2x2 이상이어야 한다 (${x0},${y0} 부근)`);
    else scene.stretches.push({ id: "pond", x: x0, y: y0, w, h } satisfies StretchPlaced);
  }

  // 표지판 글과 S 칸이 서로 맞는지
  const signTextCells = new Set(map.signs.map((s) => cellOf(s.x, s.y)));
  for (const c of signCells) if (!signTextCells.has(c)) err(`표지판 S (${c}) 에 sign 글이 없다`);
  for (const s of map.signs) if (!signCells.has(cellOf(s.x, s.y))) err(`sign (${s.x},${s.y}) 위치에 글자 S 가 없다`);

  // 건물
  const occupied = new Map<string, string>(); // 막히는 칸 -> 누가
  for (const b of map.buildings) {
    const d = (PALETTE as Record<string, (typeof PALETTE)[PaletteId]>)[b.id];
    if (!d || d.type !== "object" || !BUILDING_KINDS.has(d.kind)) {
      err(`building ${b.id}: 건물이 아닌 이름`);
      continue;
    }
    const def = d as ObjectDef;
    const fp = def.footprint;
    if (b.x < 0 || b.y < 0 || b.x + fp.w > W || b.y + fp.h > H) {
      err(`building ${b.id} (${b.x},${b.y}) 가 지도 밖`);
      continue;
    }
    for (let j = 0; j < fp.h; j++)
      for (let i2 = 0; i2 < fp.w; i2++) {
        const x = b.x + i2;
        const y = b.y + j;
        const ch = map.rows[y]![x]!;
        if (ch !== ".") err(`building ${b.id} (${b.x},${b.y}) 아래 칸 (${x},${y}) 의 바닥이 '${ch}' (풀 '.' 이어야 함)`);
        const k = cellOf(x, y);
        if (occupied.has(k)) err(`building ${b.id} 가 ${occupied.get(k)} 와 겹친다 (${x},${y})`);
        occupied.set(k, `${b.id}(${b.x},${b.y})`);
      }
    scene.objects.push({ id: b.id, x: b.x - fp.x, y: b.y - fp.y } satisfies Placed);
  }
  return { scene, errors };
}

/** 건물 문 칸(지도 좌표) 목록. */
export function buildingDoors(map: GridMap): (Pt & { building: PaletteId })[] {
  const out: (Pt & { building: PaletteId })[] = [];
  for (const b of map.buildings) {
    const d = (PALETTE as Record<string, unknown>)[b.id] as ObjectDef | undefined;
    if (!d || d.type !== "object" || !d.door) continue;
    out.push({ x: b.x - d.footprint.x + d.door.x, y: b.y - d.footprint.y + d.door.y, building: b.id });
  }
  return out;
}

export function mapToScene(map: GridMap): TownScene {
  const { scene, errors } = compileMap(map);
  if (errors.length > 0) throw new Error(errors.join("\n"));
  return scene;
}

// ---- 검증 ----

const EDGE_INWARD = { top: { x: 0, y: 1 }, bottom: { x: 0, y: -1 }, left: { x: 1, y: 0 }, right: { x: -1, y: 0 } } as const;

function exitEdge(e: ExitDef, W: number, H: number): keyof typeof EDGE_INWARD | null {
  if (e.from.y === e.to.y) {
    if (e.from.y === 0) return "top";
    if (e.from.y === H - 1) return "bottom";
  }
  if (e.from.x === e.to.x) {
    if (e.from.x === 0) return "left";
    if (e.from.x === W - 1) return "right";
  }
  return null;
}

/** 출구 칸 목록(from -> to 순서). */
export function exitCells(e: ExitDef): Pt[] {
  const n = Math.max(Math.abs(e.to.x - e.from.x), Math.abs(e.to.y - e.from.y)) + 1;
  const dx = Math.sign(e.to.x - e.from.x);
  const dy = Math.sign(e.to.y - e.from.y);
  return Array.from({ length: n }, (_, k) => ({ x: e.from.x + dx * k, y: e.from.y + dy * k }));
}

/** 출구를 밟았을 때 도착하는 칸들(출구 칸과 같은 순서). */
export function exitArrivals(e: ExitDef): Pt[] {
  if (!e.arrival) return [];
  const n = exitCells(e).length;
  const dx = Math.sign(e.to.x - e.from.x);
  const dy = Math.sign(e.to.y - e.from.y);
  return Array.from({ length: n }, (_, k) => ({ x: e.arrival!.x + dx * k, y: e.arrival!.y + dy * k }));
}

const WALKABLE = new Set([".", "g", "D"]);

export function validateMap(map: GridMap): string[] {
  const { scene, errors } = compileMap(map);
  const err = (m: string) => errors.push(`[${map.id || "?"}] ${m}`);
  if (!map.id) err("id 가 없다");
  if (!map.name) err("name 이 없다");
  if (!map.region) err("region 이 없다");
  if (!map.section) err("section 이 없다");
  if (map.rows.length === 0) err("ground 가 비었다");
  // 격자가 없거나 줄 길이가 다르면 격자 검사는 못 한다.
  if (map.rows.length === 0 || map.rows.some((r) => r.length !== map.rows[0]!.length)) return errors;

  const W = scene.w;
  const H = scene.h;
  const col = buildCollision(scene);
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? col[y]![x]! : "#");
  const walk = (x: number, y: number) => WALKABLE.has(at(x, y));

  // 문 목록과 건물 문 칸 대조
  const doorCells = buildingDoors(map);
  for (const dc of doorCells) {
    const entry = map.doors.find((d) => d.x === dc.x && d.y === dc.y);
    if (!entry) err(`건물 ${dc.building} 의 문 (${dc.x},${dc.y}) 에 door 줄이 없다`);
    if (!walk(dc.x, dc.y + 1)) err(`건물 ${dc.building} 문 앞 칸 (${dc.x},${dc.y + 1}) 을 걸을 수 없다 ('${at(dc.x, dc.y + 1)}')`);
  }
  for (const d of map.doors) {
    if (!doorCells.some((c) => c.x === d.x && c.y === d.y)) err(`door (${d.x},${d.y}) 는 어떤 건물의 문 칸도 아니다`);
    if (!d.interior) err(`door (${d.x},${d.y}) 에 실내 지도 id 가 없다`);
  }

  // 시작 칸
  if (!walk(map.start.x, map.start.y)) err(`시작 칸 (${map.start.x},${map.start.y}) 을 걸을 수 없다`);

  // 출구
  for (const e of map.exits) {
    const label = `exit (${e.from.x},${e.from.y})-(${e.to.x},${e.to.y})`;
    if (e.from.x !== e.to.x && e.from.y !== e.to.y) {
      err(`${label}: 가로나 세로 한 줄이어야 한다`);
      continue;
    }
    const edge = exitEdge(e, W, H);
    if (!edge) {
      err(`${label}: 지도 가장자리 줄이 아니다`);
      continue;
    }
    for (const c of exitCells(e)) if (!walk(c.x, c.y)) err(`${label}: 칸 (${c.x},${c.y}) 을 걸을 수 없다 ('${at(c.x, c.y)}')`);
    if (e.target === "pending") {
      if (e.arrival) err(`${label}: pending 출구에는 도착 칸이 없다`);
    } else if (!e.arrival) {
      err(`${label}: 도착 칸(@x,y)이 없다`);
    }
  }

  // 시작 칸에서 모든 출구·문까지 걸어서 갈 수 있는지(BFS)
  if (walk(map.start.x, map.start.y)) {
    const seen = new Set<string>([cellOf(map.start.x, map.start.y)]);
    const queue: Pt[] = [map.start];
    while (queue.length > 0) {
      const c = queue.shift()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = c.x + dx;
        const ny = c.y + dy;
        const k = cellOf(nx, ny);
        if (seen.has(k) || !walk(nx, ny)) continue;
        seen.add(k);
        queue.push({ x: nx, y: ny });
      }
    }
    for (const e of map.exits) for (const c of exitCells(e)) if (!seen.has(cellOf(c.x, c.y)) && walk(c.x, c.y)) err(`시작 칸에서 출구 칸 (${c.x},${c.y}) 에 갈 수 없다`);
    for (const dc of doorCells) if (!seen.has(cellOf(dc.x, dc.y))) err(`시작 칸에서 ${dc.building} 의 문 (${dc.x},${dc.y}) 에 갈 수 없다`);
  }
  return errors;
}

/** 지도 여러 개의 검증 + 출구 짝(도착 칸 = 상대 출구 칸의 안쪽 한 칸). */
export function validateWorld(maps: GridMap[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const m of maps) {
    if (ids.has(m.id)) errors.push(`지도 id 중복: ${m.id}`);
    ids.add(m.id);
    errors.push(...validateMap(m));
  }
  const byId = new Map(maps.map((m) => [m.id, m]));
  for (const m of maps) {
    if (m.rows.length === 0 || m.rows.some((r) => r.length !== m.rows[0]!.length)) continue;
    for (const e of m.exits) {
      if (e.target === "pending" || !e.arrival) continue;
      const label = `[${m.id}] exit (${e.from.x},${e.from.y})-(${e.to.x},${e.to.y}) -> ${e.target}`;
      const t = byId.get(e.target);
      if (!t) {
        errors.push(`${label}: 상대 지도가 없다`);
        continue;
      }
      if (t.rows.length === 0 || t.rows.some((r) => r.length !== t.rows[0]!.length)) continue;
      const tW = t.rows[0]!.length;
      const tH = t.rows.length;
      const arrivals = exitArrivals(e);
      const back = t.exits.filter((x) => x.target === m.id);
      if (back.length === 0) {
        errors.push(`${label}: 상대 지도에 ${m.id} 로 돌아오는 출구가 없다`);
        continue;
      }
      const want = new Set(arrivals.map((c) => cellOf(c.x, c.y)));
      const matched = back.some((b) => {
        const edge = exitEdge(b, tW, tH);
        if (!edge) return false;
        const inw = EDGE_INWARD[edge];
        const cells = exitCells(b).map((c) => cellOf(c.x + inw.x, c.y + inw.y));
        return cells.length === want.size && cells.every((c) => want.has(c));
      });
      for (const c of arrivals) if (c.x < 0 || c.y < 0 || c.x >= tW || c.y >= tH) errors.push(`${label}: 도착 칸 (${c.x},${c.y}) 이 상대 지도 밖`);
      if (!matched) errors.push(`${label}: 도착 칸이 상대 출구의 안쪽 칸과 맞지 않는다`);
    }
  }
  return errors;
}
