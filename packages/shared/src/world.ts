/**
 * 세계 설계도(2026-11-19 결정): 광장과 다섯 지역의 구성, 구간, 길막기, 세계 지도.
 * 지역마다 구간 구성·순서·특별 지형이 다르다(사용자 결정). 마을은 구간 1 바로 다음에 있다.
 * 포켓몬 이름·그림은 넣지 않는다. 마을은 gamedata 의 식별자(identifier)로만 가리킨다.
 * 출현 표는 아직 없다(세대·레벨 범위만).
 */

export type RegionId = "tc" | "yd" | "mr" | "dy" | "mk";
export type Terrain =
  | "grass" | "deepGrass" | "woods" | "ruinsGrass" | "sandGrass" | "snowGrass" | "deepSnowGrass"
  | "cave" | "deepCave" | "smallCave" | "volcano" | "iceCave" | "islandCave" | "electricCave"
  | "sea" | "lake" | "river" | "pond" | "bridge"
  | "fishing" | "coastFishing" | "lakeFishing" | "deepSeaFishing"
  | "waterfall" | "waterfallTop" | "waterfallBelow"
  | "sand" | "ruins" | "mountain";
export type TerrainCategory = "grass" | "cave" | "water" | "waterfall" | "other";
export type ThemeTerrain = "field" | "beach" | "snow" | "forest";
export type Blocker = "cut" | "strength" | "surf" | "waterfall";
export type SectionNo = 1 | 2 | 3 | 4 | 5;

export const TERRAIN_INFO: Record<Terrain, { label: string; category: TerrainCategory }> = {
  grass: { label: "풀숲", category: "grass" },
  deepGrass: { label: "깊은 풀숲", category: "grass" },
  woods: { label: "숲", category: "grass" },
  ruinsGrass: { label: "유적 풀숲", category: "grass" },
  sandGrass: { label: "모래 풀숲", category: "grass" },
  snowGrass: { label: "눈밭 풀숲", category: "grass" },
  deepSnowGrass: { label: "깊은 눈 풀숲", category: "grass" },
  cave: { label: "동굴", category: "cave" },
  deepCave: { label: "동굴 깊은 층", category: "cave" },
  smallCave: { label: "작은 동굴", category: "cave" },
  volcano: { label: "화산", category: "cave" },
  iceCave: { label: "얼음 동굴", category: "cave" },
  islandCave: { label: "섬 동굴", category: "cave" },
  electricCave: { label: "전기 동굴", category: "cave" },
  sea: { label: "바다", category: "water" },
  lake: { label: "호수", category: "water" },
  river: { label: "강", category: "water" },
  pond: { label: "연못", category: "water" },
  bridge: { label: "다리", category: "other" },
  fishing: { label: "낚시", category: "water" },
  coastFishing: { label: "해안 낚시", category: "water" },
  lakeFishing: { label: "호수 낚시", category: "water" },
  deepSeaFishing: { label: "깊은 바다 낚시", category: "water" },
  waterfall: { label: "폭포", category: "waterfall" },
  waterfallTop: { label: "폭포 위", category: "waterfall" },
  waterfallBelow: { label: "폭포 아래", category: "waterfall" },
  sand: { label: "모래", category: "other" },
  ruins: { label: "유적", category: "other" },
  mountain: { label: "산", category: "other" },
};
export const TERRAIN_LABEL: Record<Terrain, string> = Object.fromEntries(
  Object.entries(TERRAIN_INFO).map(([k, v]) => [k, v.label]),
) as Record<Terrain, string>;
export const THEME_LABEL: Record<ThemeTerrain, string> = { field: "들판", beach: "해변", snow: "눈밭", forest: "숲" };
/** 길막기: 비전머신 기술 이름과 필요한 뱃지 수(원작 비전머신 방식). */
export const BLOCKER_INFO: Record<Blocker, { label: string; badges: number }> = {
  cut: { label: "풀베기", badges: 1 },
  strength: { label: "괴력", badges: 2 },
  surf: { label: "파도타기", badges: 3 },
  waterfall: { label: "폭포오르기", badges: 4 },
};

export interface Facilities {
  center: boolean;
  shop: boolean;
  pc: boolean;
  gym?: boolean;
  championRoad?: boolean;
}

export interface BlockerAt {
  kind: Blocker;
  /** 어디가 막혀 있는지(한 줄) */
  at: string;
}

export interface Section {
  no: SectionNo;
  name: string;
  terrains: Terrain[];
  levelMin: number;
  levelMax: number;
  blockers: BlockerAt[];
}

export interface Region {
  id: RegionId;
  generation: number;
  /** gamedata 의 마을 식별자 */
  townIdentifier: string;
  /** 세계 지도에서 광장 중심 기준 각도(도, 0 = 오른쪽, 시계 방향) */
  angle: number;
  mood: string;
  theme: ThemeTerrain;
  /** 체육관 타입(관장 타입은 지역마다 다름) */
  gymType: string;
  facilities: Facilities;
  /** 구간 5개(광장에서 바깥 순서). 마을은 구간 1 바로 다음에 있다. */
  sections: Section[];
}

export const PLAZA = {
  name: "광장",
  mood: "다섯 지역으로 길이 뻗는 만남의 장소",
  facilities: { center: true, shop: true, pc: true, championRoad: true } satisfies Facilities,
  /** 챔피언로드 입장에 필요한 뱃지 수 */
  championRoadBadges: 5,
};

const sec = (no: SectionNo, name: string, levelMin: number, levelMax: number, terrains: Terrain[], blockers: BlockerAt[] = []): Section => ({
  no, name, terrains, levelMin, levelMax, blockers,
});

const TOWN_FACILITIES: Facilities = { center: true, shop: true, pc: true, gym: true };

/** 지도 그리기 순서. 지역마다 구간 구성·순서·특별 지형이 다르다. */
export const REGIONS: Region[] = [
  {
    id: "yd", generation: 2, townIdentifier: "new-bark-town", angle: 0, mood: "바람이 잘 통하는 탁 트인 들판", theme: "field", gymType: "비행", facilities: TOWN_FACILITIES,
    sections: [
      sec(1, "들판 풀숲", 3, 14, ["grass"]),
      sec(2, "강과 연못", 10, 22, ["river", "pond", "bridge", "fishing", "coastFishing"]),
      sec(3, "고대 유적", 18, 32, ["ruins", "ruinsGrass", "smallCave"]),
      sec(4, "폭포 계곡", 30, 48, ["waterfall", "river"], [{ kind: "cut", at: "작은 나무" }]),
      sec(5, "높은 산 정상", 50, 70, ["mountain", "deepGrass", "deepCave"], [{ kind: "strength", at: "산 동굴 깊은 층" }]),
    ],
  },
  {
    id: "mr", generation: 3, townIdentifier: "littleroot-town", angle: 72, mood: "파도 소리가 들리는 따뜻한 해변", theme: "beach", gymType: "물", facilities: TOWN_FACILITIES,
    sections: [
      sec(1, "해변 풀숲", 3, 14, ["sand", "grass"]),
      sec(2, "정글", 10, 24, ["deepGrass"]),
      sec(3, "화산 동굴", 20, 36, ["cave", "volcano"]),
      sec(4, "화산재 들판과 폭포", 32, 50, ["deepGrass", "waterfallTop"], [{ kind: "waterfall", at: "폭포 위" }]),
      sec(5, "바다 섬들", 45, 70, ["sea", "deepSeaFishing"], [{ kind: "surf", at: "바다" }]),
    ],
  },
  {
    id: "tc", generation: 1, townIdentifier: "pallet-town", angle: 144, mood: "모험이 시작되는 조용한 들판", theme: "field", gymType: "바위", facilities: TOWN_FACILITIES,
    sections: [
      sec(1, "입구 풀숲", 3, 12, ["grass"]),
      sec(2, "숲", 8, 18, ["woods", "grass"]),
      sec(3, "산 동굴", 15, 30, ["cave", "deepCave"], [{ kind: "strength", at: "깊은 층 바위" }]),
      sec(4, "해변과 폭포", 25, 45, ["sand", "waterfallBelow", "fishing", "waterfallTop"], [{ kind: "waterfall", at: "폭포 위" }]),
      sec(5, "먼 바다 섬", 45, 70, ["sea", "islandCave"], [{ kind: "surf", at: "바다" }]),
    ],
  },
  {
    id: "dy", generation: 4, townIdentifier: "twinleaf-town", angle: 216, mood: "하얀 눈이 쌓인 고요한 땅", theme: "snow", gymType: "얼음", facilities: TOWN_FACILITIES,
    sections: [
      sec(1, "호숫가 풀숲", 3, 14, ["grass", "lake", "lakeFishing"]),
      sec(2, "큰 산 동굴 입구", 12, 26, ["cave"]),
      sec(3, "눈 덮인 길", 22, 38, ["snowGrass"], [{ kind: "cut", at: "작은 나무" }]),
      sec(4, "얼음 폭포", 35, 52, ["waterfallTop", "iceCave"], [{ kind: "waterfall", at: "폭포 위" }]),
      sec(5, "설산 정상과 호수 섬", 50, 70, ["deepSnowGrass", "lake"], [{ kind: "surf", at: "호수" }]),
    ],
  },
  {
    id: "mk", generation: 5, townIdentifier: "nuvema-town", angle: 288, mood: "나무가 우거진 푸른 숲", theme: "forest", gymType: "풀", facilities: TOWN_FACILITIES,
    sections: [
      sec(1, "숲길", 3, 14, ["grass"]),
      sec(2, "큰 다리와 강", 12, 26, ["bridge", "river", "fishing"]),
      sec(3, "사막", 20, 36, ["sand", "sandGrass"]),
      sec(4, "전기 동굴", 32, 50, ["electricCave", "deepCave"], [{ kind: "strength", at: "깊은 층 바위" }]),
      sec(5, "해안 폭포와 바다", 45, 70, ["waterfallTop", "sea"], [{ kind: "waterfall", at: "폭포 위" }, { kind: "surf", at: "바다" }]),
    ],
  },
];

export function getRegion(id: RegionId): Region {
  return REGIONS.find((r) => r.id === id)!;
}
export function regionByTownIdentifier(identifier: string): Region | undefined {
  return REGIONS.find((r) => r.townIdentifier === identifier);
}
export function regionByGeneration(generation: number): Region | undefined {
  return REGIONS.find((r) => r.generation === generation);
}

/** 지역의 구간 5개(지역마다 따로 쓴 배열). */
export function sectionsOf(region: Region): Section[] {
  return region.sections;
}
export function getSection(region: Region, no: SectionNo): Section {
  return region.sections[no - 1]!;
}

// ---- 세계 지도 ----

export const MAP_W = 64;
export const MAP_H = 40;
const CX = 32;
const CY = 20;

/**
 * 칸 종류 문자.
 * ~ 바다, . 들판, q 해변, f 숲, * 눈밭, s 모래, = 길, B 다리, g 풀숲, D 깊은 풀숲, N 숲길 숲, J 정글,
 * R 유적, V 화산, A 화산재, U 사막, S 눈 풀숲, E 얼음 동굴, M 산 정상, L 호수, r 강, F 폭포, ^ 산,
 * C 동굴, Q 전기 동굴, T 마을, Y 마을 표시, P 광장 땅, K 챔피언로드, w 뱃길, i 먼 섬.
 */
export type TileChar = string;

const THEME_TILE: Record<ThemeTerrain, TileChar> = { field: ".", beach: "q", snow: "*", forest: "f" };

/** 구간 경계(광장에서의 거리). 마을은 구간 1과 2 사이. */
const SEC_START = [3.2, 8.8, 11.8, 14.6, 17.4];
const SEC_END = [7, 11.8, 14.6, 17.4, 22];
const TOWN_FROM = 7;
const TOWN_TO = 8.8;
const TOWN_ALONG = 7.9;
const ROAD_HALF = 1.05; // 길 폭 약 2칸
const BOAT_HALF = 0.75;

type Rule = "edge" | "late";
interface Paint { w: number; a: TileChar; b?: TileChar; rule?: Rule }
/** 지역마다 구간 순서대로 다른 지형 색(범례는 데스크톱 WorldMap 이 같은 문자로 그린다). */
const PAINT: Record<RegionId, [Paint, Paint, Paint, Paint, Paint]> = {
  yd: [{ w: 3.6, a: "g" }, { w: 6, a: "r", b: "q", rule: "late" }, { w: 5, a: "R", b: "g", rule: "edge" }, { w: 6, a: "^", b: "F", rule: "edge" }, { w: 99, a: "M", b: "D", rule: "edge" }],
  mr: [{ w: 3.6, a: "g", b: "s", rule: "edge" }, { w: 6, a: "J" }, { w: 6, a: "V", b: "C", rule: "late" }, { w: 6, a: "A", b: "F", rule: "edge" }, { w: 99, a: "s" }],
  tc: [{ w: 3.6, a: "g" }, { w: 5, a: "N", b: "g", rule: "edge" }, { w: 6, a: "^", b: "C", rule: "late" }, { w: 6, a: "s", b: "F", rule: "edge" }, { w: 99, a: "q" }],
  dy: [{ w: 3.6, a: "g", b: "L", rule: "edge" }, { w: 6, a: "^", b: "C", rule: "late" }, { w: 5, a: "S" }, { w: 5, a: "E", b: "F", rule: "edge" }, { w: 99, a: "S", b: "L", rule: "edge" }],
  mk: [{ w: 3.6, a: "g" }, { w: 6, a: "r" }, { w: 5, a: "U", b: "g", rule: "edge" }, { w: 4.5, a: "Q", b: "^", rule: "edge" }, { w: 99, a: "F", b: "r", rule: "edge" }],
};

export type MarkerKind = "section" | "cave" | Blocker;
export interface MapMarker {
  x: number;
  y: number;
  kind: MarkerKind;
  region: RegionId;
}

export interface WorldMap {
  width: number;
  height: number;
  /** 행마다 문자열(칸 종류). */
  rows: string[];
  /** 칸마다 가장 가까운 지역(바다 등 지역이 아닌 칸은 null), 행 우선 평면 배열. */
  regionAt: (RegionId | null)[];
  /** 칸마다 구간 번호(광장·마을·바다 등은 null). */
  sectionAt: (SectionNo | null)[];
  /** 길 칸(광장 땅·길·다리·마을·뱃길). 이 칸들이 광장에서 각 지역 끝까지 이어진다. */
  roadAt: boolean[];
  /** 구간 경계 점, 동굴 입구, 길막기 지점. */
  markers: MapMarker[];
}

function sectionByAlong(along: number): SectionNo | null {
  if (along < SEC_START[0]!) return null;
  if (along < TOWN_FROM) return 1;
  if (along < TOWN_TO) return null; // 마을
  if (along < SEC_START[2]!) return 2;
  if (along < SEC_START[3]!) return 3;
  if (along < SEC_START[4]!) return 4;
  if (along < 25) return 5;
  return null;
}

function rayCell(angleDeg: number, d: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: Math.round(CX + Math.cos(rad) * d), y: Math.round(CY + (Math.sin(rad) * d) / 1.35) };
}

/** 순수 함수: 64x40 세계 지도를 만든다(지역마다 구간 순서대로 다른 지형, 길과 표시 포함). */
export function buildWorldMap(): WorldMap {
  const W = MAP_W;
  const H = MAP_H;
  const g: string[][] = [];
  const regionAt: (RegionId | null)[] = new Array(W * H).fill(null);
  const sectionAt: (SectionNo | null)[] = new Array(W * H).fill(null);
  const roadAt: boolean[] = new Array(W * H).fill(false);
  for (let y = 0; y < H; y++) g.push(new Array<string>(W).fill("~"));
  const polar = (x: number, y: number) => {
    const dx = x - CX;
    const dy = (y - CY) * 1.35;
    const r = Math.hypot(dx, dy);
    let a = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (a < 0) a += 360;
    let best = REGIONS[0]!;
    let bd = 999;
    for (const R of REGIONS) {
      let d = Math.abs(a - R.angle);
      d = Math.min(d, 360 - d);
      if (d < bd) {
        bd = d;
        best = R;
      }
    }
    const perp = r * Math.sin((bd * Math.PI) / 180);
    const along = r * Math.cos((bd * Math.PI) / 180);
    return { r, a, reg: best, perp, along };
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = polar(x, y);
      const edge = 20.5 + 1.2 * Math.sin((p.a * Math.PI) / 30) + 0.8 * Math.cos((p.a * Math.PI) / 17);
      const i = y * W + x;
      let t = "~";
      let inRegion = false;
      if (p.r < edge) {
        t = THEME_TILE[p.reg.theme];
        inRegion = true;
        if (p.r < 3.2) {
          t = "P";
          inRegion = false;
          roadAt[i] = true;
        } else {
          const no = sectionByAlong(p.along);
          if (no) {
            const pt = PAINT[p.reg.id][no - 1]!;
            if (p.perp < pt.w) {
              const start = SEC_START[no - 1]!;
              const frac = (p.along - start) / (SEC_END[no - 1]! - start);
              const useB = pt.b && ((pt.rule === "edge" && p.perp > pt.w * 0.55) || (pt.rule === "late" && frac > 0.5));
              t = useB ? pt.b! : pt.a;
            }
          }
          // 길은 지형보다 위: 폭 약 2칸, 광장에서 마을을 지나 바다 앞까지 끊김 없이.
          if (p.perp < ROAD_HALF && p.along > 2.8) {
            roadAt[i] = true;
            if (t === "r" || t === "L") t = "B";
            else if (t !== "C" && t !== "Q") t = "=";
          }
          if (p.along > TOWN_FROM + 0.3 && p.along < TOWN_TO && p.perp < 1.9) t = "T";
        }
      } else if (p.perp < BOAT_HALF && p.along < 22.5) {
        t = "w";
        inRegion = true;
        roadAt[i] = true;
      } else if (p.along > 22 && p.along < 24.5 && p.perp < 1.8) {
        t = "i";
        inRegion = true;
      }
      g[y]![x] = t;
      if (inRegion) {
        regionAt[i] = p.reg.id;
        sectionAt[i] = t === "T" ? null : sectionByAlong(p.along);
      }
    }
  }
  const get = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? g[y]![x]! : "~");
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = g[y]![x]!;
      if ((t === "." || t === "q" || t === "f" || t === "*") && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => get(x + a!, y + b!) === "~" || get(x + a!, y + b!) === "w")) {
        g[y]![x] = "s";
      }
    }
  }
  const markers: MapMarker[] = [];
  const mark = (kind: MarkerKind, region: RegionId, angle: number, d: number) => {
    const c = rayCell(angle, d);
    markers.push({ x: c.x, y: c.y, kind, region });
  };
  for (const R of REGIONS) {
    const c = townCell(R.id);
    g[c.y]![c.x] = "Y";
    sectionAt[c.y * W + c.x] = null;
    for (const d of [TOWN_FROM, TOWN_TO, SEC_START[2]!, SEC_START[3]!, SEC_START[4]!]) mark("section", R.id, R.angle, d);
    R.sections.forEach((s, k) => {
      const start = SEC_START[k]!;
      const mid = (start + (k === 4 ? 20.5 : SEC_END[k]!)) / 2;
      if (s.terrains.some((t) => TERRAIN_INFO[t].category === "cave")) mark("cave", R.id, R.angle, start + 0.9);
      s.blockers.forEach((b, j) => mark(b.kind, R.id, R.angle, mid + (j - (s.blockers.length - 1) / 2) * 1.6));
    });
  }
  g[CY]![CX] = "K";
  g[CY]![CX - 1] = "K";
  return { width: W, height: H, rows: g.map((r) => r.join("")), regionAt, sectionAt, roadAt, markers };
}

/** 지역 마을(현재 위치 표시용) 칸 좌표. */
export function townCell(id: RegionId): { x: number; y: number } {
  return rayCell(getRegion(id).angle, TOWN_ALONG);
}
/** 광장(챔피언로드) 칸 좌표. */
export function plazaCell(): { x: number; y: number } {
  return { x: CX, y: CY };
}

/** 지도 칸이 속한 지역·구간 찾기. */
export function locateCell(map: WorldMap, x: number, y: number): { region: RegionId | null; section: SectionNo | null } {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return { region: null, section: null };
  const i = y * map.width + x;
  return { region: map.regionAt[i] ?? null, section: map.sectionAt[i] ?? null };
}

// ---- 타운맵 지역 고르기 ----

/** 타운맵에서 고르는 것: 광장 또는 다섯 지역 중 하나. */
export type Pick = "plaza" | RegionId;
export type PickKey = "up" | "down" | "left" | "right";

/** 고르기 격자 열 수(3열 x 2줄). */
export const PICK_COLS = 3;
/** 격자 순서: 광장, 그리고 1~5세대 지역. */
export const PICKS: Pick[] = ["plaza", ...[...REGIONS].sort((a, b) => a.generation - b.generation).map((r) => r.id)];

/** 방향키로 격자를 옮긴다. 가장자리에서는 멈춘다. 순수 함수. */
export function stepPick(pick: Pick, key: PickKey): Pick {
  const i = PICKS.indexOf(pick);
  const col = i % PICK_COLS;
  const row = Math.floor(i / PICK_COLS);
  const rows = Math.ceil(PICKS.length / PICK_COLS);
  let c = col;
  let r = row;
  if (key === "left") c = Math.max(0, col - 1);
  else if (key === "right") c = Math.min(PICK_COLS - 1, col + 1);
  else if (key === "up") r = Math.max(0, row - 1);
  else r = Math.min(rows - 1, row + 1);
  return PICKS[r * PICK_COLS + c] ?? pick;
}

/** 광장으로 밝게 보일 범위: 광장 땅과 그 둘레의 길 시작 부분(광장 중심에서 이 거리 안). */
const PLAZA_GLOW = 6;

/** 지도 칸이 광장 고르기에 속하는지(광장 땅·챔피언로드, 또는 중심 가까운 길). */
function inPlaza(map: WorldMap, x: number, y: number): boolean {
  const t = map.rows[y]![x]!;
  if (t === "P" || t === "K") return true;
  const c = plazaCell();
  return map.roadAt[y * map.width + x]! && Math.hypot(x - c.x, (y - c.y) * 1.35) < PLAZA_GLOW;
}

/** 지도 칸이 어느 고르기에 속하는지(바다 등은 null). 순수 함수. */
export function pickAtCell(map: WorldMap, x: number, y: number): Pick | null {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  if (inPlaza(map, x, y)) return "plaza";
  return map.regionAt[y * map.width + x] ?? null;
}

/** 그 칸을 원래 색으로 밝게 보일지. 광장을 고르면 광장 범위만, 지역을 고르면 그 지역 칸만. */
export function cellLit(map: WorldMap, pick: Pick, x: number, y: number): boolean {
  return pickAtCell(map, x, y) === pick;
}

const CIRCLED = ["①", "②", "③", "④", "⑤"];
/** 구간 순서 한 줄: "① 입구 풀숲 → 마을 → ② 숲 → ..." (마을은 구간 1 바로 다음). */
export function sectionOrderText(region: Region): string {
  const parts: string[] = [];
  region.sections.forEach((s, k) => {
    parts.push(`${CIRCLED[k]} ${s.name}`);
    if (k === 0) parts.push("마을");
  });
  return parts.join(" → ");
}

/** 길 선: 광장에서 각 지역 끝까지 이어지는 직선(칸 좌표). 지도 위에 얇게 그린다. */
export function roadLines(): { region: RegionId; from: { x: number; y: number }; to: { x: number; y: number } }[] {
  return REGIONS.map((R) => ({ region: R.id, from: plazaCell(), to: rayCell(R.angle, 21) }));
}
