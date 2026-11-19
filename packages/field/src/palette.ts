// 필드 지도에 쓰는 타일 팔레트(손으로 고른 데이터).
// 원본 타일 그림은 2배 크기(칸 32px)라 모든 좌표는 32px 칸 기준이다. 게임에서는 절반으로 줄여 쓴다.
// 그림 파일은 data/assets/tiles/ 아래(커밋돼 있음, 비공개 저장소 전제). 이 파일은 좌표만 담는다.

/** ledgeDown/Left/Right: 턱. 그 방향으로 들어갈 때만 한 칸 건너 뛰어내리고(도착 = 턱 칸 + 방향), 다른 방향은 막힌다. */
export type Collision = "walk" | "block" | "grass" | "water" | "ledgeDown" | "ledgeLeft" | "ledgeRight";

/** 그림 파일 이름표 -> data/assets/tiles/ 기준 경로. */
export const SHEETS = {
  outside: "public-gen4/Gen 4 Pack/Tilesets/Custom Outside tileset.png",
  autoTallGrass: "public-gen4/Gen 4 Pack/Autotiles/grass.png",
  autoDirtPath: "public-gen4/Gen 4 Pack/Autotiles/dirt path.png",
  autoSnowGrass: "public-gen4/Gen 4 Pack/Autotiles/snow grass.png",
  overlayFlowers: "public-gen4/Gen 4 Pack/Autotiles/Flowers1.png",
  overlayWaterShine: "public-gen4/Gen 4 Pack/Autotiles/water shine.png",
} as const;
export type SheetId = keyof typeof SHEETS;

/** 타일셋의 칸 범위. col/row는 칸 번호(번호 = row*8 + col). */
export interface Region {
  sheet: SheetId;
  col: number;
  row: number;
  cols: number;
  rows: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 바닥 칸 하나(그리면 그 칸을 통째로 덮는다). */
export interface GroundDef {
  type: "ground";
  tile: { sheet: SheetId; col: number; row: number };
  collision: Collision;
}

/** RMXP 오토타일(96x128). 이웃 칸에 따라 모서리를 합성한다. */
export interface AutotileDef {
  type: "autotile";
  sheet: SheetId;
  collision: Collision;
}

/** 바닥 위에 얹는 투명 장식 한 칸(꽃, 풀 조각 등). 겹쳐 그린다. */
export interface DecalDef {
  type: "decal";
  tile: { sheet: SheetId; col: number; row: number };
  /** 가로로 이어진 프레임 중 첫 프레임만 쓰는 이미지의 프레임 너비(px). 없으면 칸 크기. */
  collision: Collision;
}

/**
 * 여러 칸짜리 그림(나무, 건물, 동굴 입구, 작은 바위 등).
 * footprint/door는 region 왼쪽 위 칸을 (0,0)으로 한 상대 좌표.
 * footprint 밖(지붕 그림자 등)은 막히지 않고, door 칸은 들어갈 수 있는 칸이다.
 */
export interface ObjectDef {
  type: "object";
  kind: "tree" | "house" | "center" | "shop" | "gym" | "cave" | "prop";
  region: Region;
  footprint: Rect;
  door?: { x: number; y: number };
  /** 그릴 때 건너뛸 원본 사각형(px, 타일셋 기준). 이웃 그림이 region에 걸칠 때 쓴다. */
  skip?: Rect[];
  /** 막히는 칸(footprint)이 풀숲·물이면 지정. 기본 block. */
  collision?: Collision;
}

/** 3x3 덩어리를 가로·세로로 늘려 쓰는 모양(연못 등). 가운데 줄·열을 반복한다. */
export interface StretchDef {
  type: "stretch";
  region: Region; // 3x3
  collision: Collision;
}

/**
 * 턱(한쪽으로만 뛰어내리는 낮은 절벽). 같은 글자가 이어진 줄(가로 또는 세로)로 그린다.
 * 가로 턱(dir down): 줄 왼쪽 끝·가운데·오른쪽 끝 조각. 세로 턱(left/right): 위 끝·가운데·아래 끝 조각(right 는 좌우 반전).
 */
export interface LedgeDef {
  type: "ledge";
  dir: "down" | "left" | "right";
  collision: Collision;
  /** down: [시작, 가운데, 끝] 칸 / left·right: [위, 가운데, 가운데(번갈아 쓰는 같은 조각), 아래] 칸 */
  tiles: { sheet: SheetId; col: number; row: number }[];
  flip: boolean;
}

export type PaletteEntry = GroundDef | AutotileDef | DecalDef | ObjectDef | StretchDef | LedgeDef;

const o = (col: number, row: number): { sheet: SheetId; col: number; row: number } => ({ sheet: "outside", col, row });
const reg = (col: number, row: number, cols: number, rows: number): Region => ({ sheet: "outside", col, row, cols, rows });

export const PALETTE = {
  // ---- 바닥 ----
  grass: { type: "ground", tile: o(0, 0), collision: "walk" },
  sand: { type: "ground", tile: o(1, 7), collision: "walk" },
  snow: { type: "ground", tile: o(3, 11), collision: "walk" },
  townPaving: { type: "ground", tile: o(0, 49), collision: "walk" },
  bridgeBoardsH: { type: "ground", tile: o(6, 43), collision: "walk" },
  bridgeBoardsV: { type: "ground", tile: o(2, 43), collision: "walk" },

  // ---- 오토타일 ----
  dirtPath: { type: "autotile", sheet: "autoDirtPath", collision: "walk" },
  tallGrass: { type: "autotile", sheet: "autoTallGrass", collision: "grass" },
  snowTallGrass: { type: "autotile", sheet: "autoSnowGrass", collision: "grass" },

  // ---- 바닥 장식(겹쳐 그림) ----
  flowers: { type: "decal", tile: { sheet: "overlayFlowers", col: 0, row: 0 }, collision: "walk" },
  flowerWhite: { type: "decal", tile: o(0, 3), collision: "walk" },
  tuft: { type: "decal", tile: o(0, 1), collision: "walk" },
  tuftDark: { type: "decal", tile: o(0, 2), collision: "walk" },

  // ---- 1칸 소품 ----
  sign: { type: "object", kind: "prop", region: reg(0, 4, 1, 1), footprint: { x: 0, y: 0, w: 1, h: 1 } },
  boulder: { type: "object", kind: "prop", region: reg(1, 35, 1, 1), footprint: { x: 0, y: 0, w: 1, h: 1 } },
  fenceH: { type: "object", kind: "prop", region: reg(1, 33, 1, 1), footprint: { x: 0, y: 0, w: 1, h: 1 } },
  fenceV: { type: "object", kind: "prop", region: reg(0, 32, 1, 1), footprint: { x: 0, y: 0, w: 1, h: 1 } },
  log: { type: "object", kind: "prop", region: reg(0, 5, 2, 1), footprint: { x: 0, y: 0, w: 2, h: 1 } },

  // ---- 나무: 3x4 칸(그림은 왼쪽으로 반 칸 튀어나옴), 막히는 곳은 아래 2줄·가운데 2칸 ----
  tree: {
    type: "object",
    kind: "tree",
    region: reg(4, 13, 3, 4),
    footprint: { x: 1, y: 2, w: 2, h: 2 },
    skip: [
      { x: 128, y: 416, w: 32, h: 32 }, // 옆 눈 바닥 칸
      { x: 128, y: 512, w: 32, h: 32 }, // 옆 구덩이 칸
    ],
  },

  // ---- 건물 ----
  houseRed: {
    type: "object",
    kind: "house",
    region: reg(0, 133, 5, 7),
    footprint: { x: 0, y: 1, w: 5, h: 5 },
    door: { x: 1, y: 5 },
  },
  houseRedWide: {
    type: "object",
    kind: "house",
    region: reg(0, 140, 7, 7),
    footprint: { x: 0, y: 0, w: 7, h: 5 },
    door: { x: 1, y: 4 },
  },
  houseBig: {
    type: "object",
    kind: "house",
    region: reg(0, 58, 7, 8),
    footprint: { x: 0, y: 1, w: 7, h: 6 },
    door: { x: 2, y: 6 },
  },
  // 포켓몬센터(빨간 지붕, 몬스터볼 창)
  center: {
    type: "object",
    kind: "center",
    region: reg(0, 97, 4, 7),
    footprint: { x: 0, y: 1, w: 4, h: 5 },
    door: { x: 1, y: 5 },
  },
  // 상점(파란 지붕 집)
  shop: {
    type: "object",
    kind: "shop",
    region: reg(0, 154, 5, 7),
    footprint: { x: 0, y: 0, w: 5, h: 6 },
    door: { x: 1, y: 5 },
  },
  // 체육관(큰 몬스터볼 돔 건물)
  gym: {
    type: "object",
    kind: "gym",
    region: reg(0, 207, 8, 9),
    footprint: { x: 0, y: 1, w: 8, h: 6 },
    door: { x: 4, y: 6 },
  },
  caveEntrance: {
    type: "object",
    kind: "cave",
    region: reg(0, 46, 3, 3),
    footprint: { x: 0, y: 1, w: 3, h: 2 },
    door: { x: 1, y: 2 },
  },

  // ---- 물: 가장자리가 있는 3x3 연못을 늘려서 쓴다 ----
  pond: { type: "stretch", region: reg(5, 189, 3, 3), collision: "water" },
  // ---- 절벽(막힘): 갈색 테두리 언덕 3x3(줄 15~17)을 늘려서 쓴다 ----
  cliff: { type: "stretch", region: reg(0, 15, 3, 3), collision: "block" },

  // ---- 턱: 가로 3조각(줄 31 열 3~5), 세로 3조각(열 4 줄 20~22, 가운데는 반복) ----
  ledgeDown: { type: "ledge", dir: "down", collision: "ledgeDown", flip: false, tiles: [o(3, 31), o(4, 31), o(5, 31)] },
  ledgeLeft: { type: "ledge", dir: "left", collision: "ledgeLeft", flip: false, tiles: [o(4, 20), o(4, 21), o(4, 21), o(4, 22)] },
  ledgeRight: { type: "ledge", dir: "right", collision: "ledgeRight", flip: true, tiles: [o(4, 20), o(4, 21), o(4, 21), o(4, 22)] },
} as const satisfies Record<string, PaletteEntry>;

export type PaletteId = keyof typeof PALETTE;

/**
 * 타일셋 그림 보정(읽은 직후 적용). 원본 그대로 쓰면 연못 가장자리에 분홍·연두 점이 보인다.
 * - colorKey: 이 색에 가까운 칸은 투명으로(RMXP 투명색 #FF00FF 계열).
 * - pondRecolor: 연못 3x3(pondRegion)의 가장자리 색을 물색 계열로 바꾸거나(to) 투명으로(to: null).
 */
export const TILE_FIXES = {
  colorKey: { r: 255, g: 0, b: 255, tolerance: 40 },
  pondRegion: { sheet: "outside", col: 5, row: 189, cols: 3, rows: 3 } as Region,
  pondRecolor: [
    { from: [132, 199, 123], to: null },
    { from: [189, 134, 132], to: [74, 124, 181] },
    { from: [165, 105, 123], to: [52, 92, 148] },
  ] as { from: [number, number, number]; to: [number, number, number] | null }[],
};
