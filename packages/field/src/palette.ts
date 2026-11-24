// 필드 지도에 쓰는 타일 팔레트(손으로 고른 데이터).
// 원본 타일 그림은 2배 크기(칸 32px)라 모든 좌표는 32px 칸 기준이다. 게임에서는 절반으로 줄여 쓴다.
// 그림 파일은 data/assets/tiles/ 아래(커밋돼 있음, 비공개 저장소 전제). 이 파일은 좌표만 담는다.

/** stair: 계단(높이 1 차이를 위아래로만 오르내린다). ledgeDown/Left/Right: 턱. 그 방향으로 들어갈 때만 한 칸 건너 뛰어내리고(도착 = 턱 칸 + 방향), 다른 방향은 막힌다. */
export type Collision = "walk" | "block" | "grass" | "water" | "ledgeDown" | "ledgeLeft" | "ledgeRight" | "stair";

/** 그림 파일 이름표 -> data/assets/tiles/ 기준 경로. */
export const SHEETS = {
  outside: "public-gen4/Gen 4 Pack/Tilesets/Custom Outside tileset.png",
  urban: "hgss/UrbanRMXP.png",
  autoTallGrass: "public-gen4/Gen 4 Pack/Autotiles/grass.png",
  autoDirtPath: "public-gen4/Gen 4 Pack/Autotiles/dirt path.png",
  autoSnowGrass: "public-gen4/Gen 4 Pack/Autotiles/snow grass.png",
  overlayFlowers: "public-gen4/Gen 4 Pack/Autotiles/Flowers1.png",
  overlayWaterShine: "public-gen4/Gen 4 Pack/Autotiles/water shine.png",
  /** HGSS 자연 타일(갈색 바위산 23~26열, 회색 28~31열, 갈색 동굴 입구 41~43열). 분홍(240,91,161)·노랑(255,245,104) 칸이 빈 칸 표시다(NATURE_KEYS). */
  nature: "hgss/NatureRMXP.png",
  /** HGSS 건물 모음(1배 크기 그림이라 칸 격자와 안 맞는다. 연구소 `lab` 은 픽셀 사각형으로 잘라 2배로 쓴다). 빈 칸 표시는 nature 와 같다. */
  buildings: "hgss/BuildingsRMXP.png",
  /** 연구소 문 그림(HGSS 태초마을 문 효과 2번, 첫 프레임만 쓴다). */
  doorPallet: "hgss/characters/Door_Pallet02.png",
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
  /** 칸 격자에 맞지 않는 원본 좌표와 원작 화면색 보정. */
  source?: Rect;
  colorShift?: [number, number, number];
  /** 바닥 위에 코드로 덧그리는 그림(render.ts 의 drawOverlay). 사다리 */
  overlay?: "ladder";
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

/** 칸 격자에 안 맞는 그림을 픽셀 사각형으로 잘라 scale 배로 키워 쓰고, 다른 그림 조각을 덧붙인다. */
export interface ComposeDef {
  /** region.sheet 에서 잘라낼 원본 사각형(px) */
  src: Rect;
  scale: number;
  /** 칸 왼쪽 위에서 그림을 옮길 양(px, 이미 키운 크기 기준) */
  dx: number;
  dy: number;
  /** 지울 원본 사각형(src 와 같은 시트 좌표 px) */
  mask?: Rect[];
  /** 합성 원본에서만 지울 색 범위. */
  transparentRange?: { min: [number, number, number]; max: [number, number, number] };
  /** 겹쳐 저장된 그림의 일부에 다른 원본 조각의 투명 모양을 적용한다. */
  alphaMask?: { sheet: SheetId; src: Rect; x: number; y: number };
  /** 덧붙일 조각: 다른 시트의 사각형(px)을 scale 배로 키워 합성 그림의 (x,y)(키운 크기 기준 px)에 얹는다 */
  overlays?: { sheet: SheetId; src: Rect; x: number; y: number }[];
}

/**
 * 여러 칸짜리 그림(나무, 건물, 동굴 입구, 작은 바위 등).
 * footprint/door는 region 왼쪽 위 칸을 (0,0)으로 한 상대 좌표.
 * footprint 밖(지붕 그림자 등)은 막히지 않고, door 칸은 들어갈 수 있는 칸이다.
 */
export interface ObjectDef {
  type: "object";
  kind: "tree" | "house" | "center" | "shop" | "gym" | "lab" | "cave" | "gate" | "prop";
  region: Region;
  /** 있으면 region 대신 이 방식으로 합성해서 그린다(footprint/door 는 합성 그림의 왼쪽 위를 (0,0)으로 한 칸 좌표). */
  compose?: ComposeDef;
  footprint: Rect;
  door?: { x: number; y: number };
  /** 통과형 건물에서 footprint 안에 뚫린 걸을 수 있는 사각형. */
  passage?: Rect;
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
  /** 격자에 맞지 않는 원본 조각(원본 16px에서 32px로 확대). */
  sourceRects?: Rect[];
}

/** 갈색 바위 바닥(바위산 위 걷는 흙바닥). 그림은 NatureRMXP 갈색 묶음 가운데 조각(ROCK.floors)이고 그리는 쪽(render.ts)이 칸마다 그린다. */
export interface RockFloorDef {
  type: "rockFloor";
  collision: Collision;
}

/** 계단 칸(그림은 render.ts 의 drawStair). 높이층 사이를 오르내린다. */
export interface StairDef {
  type: "stair";
  collision: Collision;
}

export type PaletteEntry = GroundDef | AutotileDef | DecalDef | ObjectDef | StretchDef | RockFloorDef | StairDef | LedgeDef;

const o = (col: number, row: number): { sheet: SheetId; col: number; row: number } => ({ sheet: "outside", col, row });
const reg = (col: number, row: number, cols: number, rows: number): Region => ({ sheet: "outside", col, row, cols, rows });

export const PALETTE = {
  // ---- 바닥 ----
  grass: { type: "ground", tile: o(0, 0), collision: "walk" },
  grassHgss: { type: "ground", tile: { sheet: "nature", col: 23, row: 10 }, source: { x: 752, y: 336, w: 32, h: 32 }, colorShift: [-8, -8, -16], collision: "walk" },
  grassForest: { type: "ground", tile: { sheet: "nature", col: 23, row: 10 }, source: { x: 752, y: 336, w: 32, h: 32 }, colorShift: [-72, -56, -56], collision: "walk" },
  route3Rock: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 752, y: 16, w: 32, h: 32 }, collision: "block" },
  // 동굴 시안(maps-drafts)용. 갈색 바위산 그림(NatureRMXP x736~863)을 어둡게 써서 동굴 바닥·벽으로 쓴다.
  caveFloor: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 752, y: 16, w: 32, h: 32 }, colorShift: [-64, -22, 6], collision: "walk" },
  caveFloorB: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 816, y: 16, w: 32, h: 32 }, colorShift: [-64, -22, 6], collision: "walk" },
  caveDust: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 1040, y: 16, w: 32, h: 32 }, colorShift: [-60, -40, -18], collision: "grass" },
  caveWall: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 752, y: 16, w: 32, h: 32 }, colorShift: [-128, -84, -50], collision: "block" },
  caveWallTop: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 784, y: 250, w: 32, h: 22 }, colorShift: [-110, -76, -48], collision: "block" },
  caveWallFoot: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 752, y: 284, w: 32, h: 20 }, colorShift: [-112, -80, -52], collision: "block" },
  // 쌍둥이섬(⑤) 안: HGSS 회색 바위산 그림(NatureRMXP x880~1007, 갈색보다 144px 오른쪽)을 푸른빛 도는 회색으로 어둡게 쓴다(2026-11-23).
  seaCaveFloor: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 896, y: 16, w: 32, h: 32 }, colorShift: [-58, -34, -12], collision: "walk" },
  seaCaveFloorB: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 960, y: 16, w: 32, h: 32 }, colorShift: [-58, -34, -12], collision: "walk" },
  // 쌍둥이섬 사다리(코드로 그림). 걸어 들어가면 워프가 있는 칸(Ladder) / 아직 아래층이 없어 막아 둔 칸(LadderSealed)
  seaCaveLadder: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 896, y: 16, w: 32, h: 32 }, colorShift: [-58, -34, -12], overlay: "ladder", collision: "walk" },
  seaCaveLadderSealed: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 896, y: 16, w: 32, h: 32 }, colorShift: [-58, -34, -12], overlay: "ladder", collision: "block" },
  // 쌍둥이섬 얼음 바닥(원작의 미끄러운 얼음 자리: 미끄러지는 규칙은 아직 없고 보기만 다르다)
  seaCaveIce: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 960, y: 16, w: 32, h: 32 }, colorShift: [-24, 4, 38], collision: "walk" },
  seaCaveWall: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 896, y: 16, w: 32, h: 32 }, colorShift: [-104, -78, -48], collision: "block" },
  seaCaveWallTop: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 928, y: 250, w: 32, h: 22 }, colorShift: [-84, -60, -34], collision: "block" },
  seaCaveWallFoot: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 896, y: 284, w: 32, h: 20 }, colorShift: [-86, -62, -36], collision: "block" },
  // 쌍둥이섬 안 야생 바닥(밟으면 야생 포켓몬을 만난다): 같은 회색 돌바닥을 조금 밝게
  seaCaveDust: { type: "ground", tile: { sheet: "nature", col: 23, row: 0 }, source: { x: 960, y: 16, w: 32, h: 32 }, colorShift: [-30, -12, 10], collision: "grass" },
  forestEdge: { type: "ground", tile: { sheet: "nature", col: 23, row: 10 }, source: { x: 752, y: 336, w: 32, h: 32 }, colorShift: [-72, -56, -56], collision: "block" },
  sand: { type: "ground", tile: o(1, 7), collision: "walk" },
  beachHgss: { type: "ground", tile: { sheet: "nature", col: 1, row: 8 }, source: { x: 32, y: 272, w: 32, h: 32 }, collision: "walk" },
  snow: { type: "ground", tile: o(3, 11), collision: "walk" },
  townPaving: { type: "ground", tile: o(0, 49), collision: "walk" },
  asphalt: { type: "ground", tile: { sheet: "urban", col: 7, row: 1 }, collision: "walk" },
  sea: { type: "autotile", sheet: "nature", collision: "water" },
  ocean: { type: "autotile", sheet: "nature", collision: "water" },
  bridgeBoardsH: { type: "ground", tile: o(6, 43), collision: "walk" },
  bridgeBoardsV: { type: "ground", tile: o(2, 43), collision: "walk" },

  // ---- 오토타일 ----
  dirtPath: { type: "autotile", sheet: "autoDirtPath", collision: "walk" },
  forestPath: { type: "autotile", sheet: "autoDirtPath", collision: "walk" },
  tallGrass: { type: "autotile", sheet: "autoTallGrass", collision: "grass" },
  snowTallGrass: { type: "autotile", sheet: "autoSnowGrass", collision: "grass" },

  // ---- 바닥 장식(겹쳐 그림) ----
  flowers: { type: "decal", tile: { sheet: "overlayFlowers", col: 0, row: 0 }, collision: "walk" },
  flowerWhite: { type: "decal", tile: o(0, 3), collision: "walk" },
  tuft: { type: "decal", tile: o(0, 1), collision: "walk" },
  tuftDark: { type: "decal", tile: o(0, 2), collision: "walk" },

  // HGSS 1번도로 북쪽 게이트. 가운데 한 칸은 북남 방향으로 걸어 통과한다.
  routeGate: {
    type: "object", kind: "gate",
    region: { sheet: "buildings", col: 0, row: 15, cols: 4, rows: 4 },
    compose: { src: { x: 16, y: 480, w: 104, h: 128 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 4, w: 7, h: 4 }, passage: { x: 2, y: 4, w: 2, h: 4 },
  },
  routeGateBack: {
    type: "object", kind: "gate",
    region: { sheet: "buildings", col: 0, row: 19, cols: 4, rows: 4 },
    compose: { src: { x: 16, y: 638, w: 104, h: 128 }, scale: 2, dx: 0, dy: 96 },
    footprint: { x: 0, y: 4, w: 7, h: 4 }, passage: { x: 2, y: 4, w: 2, h: 4 },
  },
  // 31번도로 서쪽 게이트(도라지시티 쪽). 같은 건물 그림이지만 가운데를 지나지 않고 아래 가운데 문으로 드나든다.
  routeGateDoor: {
    type: "object", kind: "gate",
    region: { sheet: "buildings", col: 0, row: 15, cols: 4, rows: 4 },
    compose: { src: { x: 16, y: 480, w: 104, h: 128 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 4, w: 7, h: 4 }, door: { x: 3, y: 7 },
  },
  forestSteps: {
    type: "object", kind: "prop", region: { sheet: "urban", col: 10, row: 3, cols: 4, rows: 1 },
    compose: { src: { x: 348, y: 112, w: 56, h: 16 }, scale: 1, dx: 0, dy: 0 },
    footprint: { x: 0, y: 0, w: 2, h: 1 }, collision: "walk",
  },
  // ③ 동굴을 걸어서 통과하는 출입구.
  cavePassage: {
    type: "object", kind: "gate",
    region: { sheet: "nature", col: 41, row: 4, cols: 2, rows: 2 },
    footprint: { x: 0, y: 0, w: 2, h: 2 }, passage: { x: 1, y: 0, w: 1, h: 2 },
  },
  // 바다에 솟은 HGSS 회색 바위(두 칸).
  oceanRock: {
    type: "object", kind: "prop",
    region: { sheet: "nature", col: 14, row: 14, cols: 2, rows: 2 },
    compose: { src: { x: 464, y: 464, w: 32, h: 32 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 0, w: 2, h: 2 }, collision: "block",
  },
  // 여러 칸 소품.
  // 분수: Urban 원형 테두리를 Nature 의 물 위에 합성한다.
  fountain: {
    type: "object", kind: "prop",
    region: { sheet: "nature", col: 0, row: 19, cols: 4, rows: 4 },
    compose: {
      src: { x: 16, y: 624, w: 80, h: 64 }, scale: 2, dx: 0, dy: 0,
      mask: [
        { x: 16, y: 624, w: 80, h: 16 }, { x: 16, y: 672, w: 80, h: 16 },
        { x: 16, y: 640, w: 16, h: 32 }, { x: 80, y: 640, w: 16, h: 32 },
      ],
      overlays: [{ sheet: "urban", src: { x: 16, y: 384, w: 80, h: 64 }, x: 0, y: 0 }],
    },
    footprint: { x: 0, y: 0, w: 5, h: 4 }, collision: "block",
  },
  // 바위 아래로 물이 떨어지는 소형 폭포 그림.
  waterfall: {
    type: "object", kind: "prop",
    region: { sheet: "urban", col: 18, row: 16, cols: 2, rows: 3 },
    compose: { src: { x: 592, y: 518, w: 32, h: 38 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 0, w: 2, h: 3 }, collision: "water",
  },
  woodenSteps: {
    type: "object", kind: "prop",
    region: { sheet: "urban", col: 10, row: 3, cols: 4, rows: 1 },
    compose: { src: { x: 348, y: 112, w: 56, h: 16 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 0, w: 4, h: 1 }, collision: "walk",
  },
  bench: {
    type: "object", kind: "prop",
    region: { sheet: "nature", col: 16, row: 10, cols: 4, rows: 1 },
    compose: { src: { x: 512, y: 320, w: 50, h: 20 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 0, w: 4, h: 1 }, collision: "block",
  },

  // ---- 1칸 소품 ----
  streetLamp: {
    type: "object", kind: "prop",
    region: { sheet: "urban", col: 18, row: 7, cols: 1, rows: 1 },
    compose: { src: { x: 594, y: 254, w: 14, h: 34 }, scale: 2, dx: 2, dy: -36 },
    footprint: { x: 0, y: 0, w: 1, h: 1 }, collision: "block",
  },
  sign: { type: "object", kind: "prop", region: reg(0, 4, 1, 1), footprint: { x: 0, y: 0, w: 1, h: 1 } },
  boulder: { type: "object", kind: "prop", region: reg(1, 35, 1, 1), footprint: { x: 0, y: 0, w: 1, h: 1 } },
  fenceH: { type: "object", kind: "prop", region: reg(1, 33, 1, 1), footprint: { x: 0, y: 0, w: 1, h: 1 } },
  fenceV: { type: "object", kind: "prop", region: reg(0, 32, 1, 1), footprint: { x: 0, y: 0, w: 1, h: 1 } },
  log: { type: "object", kind: "prop", region: reg(0, 5, 2, 1), footprint: { x: 0, y: 0, w: 2, h: 1 } },

  // HGSS 나무: 원작 1번도로와 같은 나뭇잎 그림. 바닥색만 투명으로 제거한다.
  treeHgss: {
    type: "object", kind: "tree",
    region: { sheet: "nature", col: 10, row: 1, cols: 3, rows: 4 },
    compose: {
      src: { x: 320, y: 32, w: 32, h: 48 }, scale: 2, dx: 32, dy: 32,
      alphaMask: { sheet: "nature", src: { x: 320, y: 0, w: 32, h: 32 }, x: 0, y: 0 },
      transparentRange: { min: [0, 176, 100], max: [180, 255, 210] },
    },
    footprint: { x: 1, y: 2, w: 2, h: 2 },
  },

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
  // HGSS 센터: 3번도로 원작에 쓰인 건물 그림.
  centerHgss: {
    type: "object", kind: "center",
    region: { sheet: "buildings", col: 0, row: 0, cols: 4, rows: 4 },
    compose: { src: { x: 16, y: 0, w: 104, h: 112 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 3, w: 6, h: 4 }, door: { x: 3, y: 6 },
  },
  // 포켓몬센터(빨간 지붕, 몬스터볼 창)
  center: {
    type: "object",
    kind: "center",
    region: reg(0, 97, 4, 7),
    footprint: { x: 0, y: 1, w: 4, h: 5 },
    door: { x: 1, y: 5 },
  },
  // 센터 통일용(③ 산기슭): center 와 같은 그림인데 지붕 맨 윗줄은 막지 않아 바위 지형 위에 놓을 수 있다(막는 칸 4x4, 문 칸 같음).
  centerDs: {
    type: "object",
    kind: "center",
    region: reg(0, 97, 4, 7),
    footprint: { x: 0, y: 2, w: 4, h: 4 },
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
  // 상점(프렌들리숍 느낌): 파란 지붕 집 그림에 지붕 가운데 몬스터볼 마크, 입구 옆 둥근 관목 화분을 얹었다. 크기·문 칸은 shop 과 같다.
  // 원본: Custom Outside tileset 건물 x0 y4928 160x224. 관목 x2 y1296 28x46 / x34 y1296 28x46, 마크 = 아이템 그림 x104 y6286 16x16.
  shopDs: {
    type: "object",
    kind: "shop",
    region: reg(0, 154, 5, 7),
    compose: {
      src: { x: 0, y: 4928, w: 160, h: 224 }, scale: 1, dx: 0, dy: 0,
      overlays: [
        { sheet: "outside", src: { x: 104, y: 6286, w: 16, h: 16 }, x: 62, y: 70 },
        { sheet: "outside", src: { x: 2, y: 1296, w: 28, h: 46 }, x: 0, y: 166 },
        { sheet: "outside", src: { x: 34, y: 1296, w: 28, h: 46 }, x: 52, y: 170 },
      ],
    },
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
  // 연구소(HGSS 태초마을 연구소): 건물 시트(1배 그림)에서 지붕·벽을 잘라 2배로 키우고, 벽 가운데 빈 곳(문 자리)에 문 그림 조각을 얹어 이어 붙인다.
  // 원본 건물 x1890~1997 y160~240(그림자 x~2005, y~252). 문 조각 = Door_Pallet02 첫 프레임 x14 y13 20x17. 가로 7칸 x 세로 5칸(문은 아래 가운데).
  lab: {
    type: "object",
    kind: "lab",
    region: { sheet: "buildings", col: 59, row: 4, cols: 4, rows: 4 },
    footprint: { x: 0, y: 0, w: 7, h: 5 },
    door: { x: 3, y: 4 },
    compose: {
      src: { x: 1890, y: 160, w: 116, h: 93 },
      scale: 2,
      dx: 5,
      dy: -2,
      mask: [{ x: 1998, y: 158, w: 6, h: 25 }], // 건물 오른쪽 옆에 떨어진 표지 기둥
      overlays: [{ sheet: "doorPallet", src: { x: 14, y: 13, w: 20, h: 17 }, x: 87, y: 128 }],
    },
  },
  // ---- 연두 도라지시티(HGSS 건물 시트 BuildingsRMXP, 1배 그림을 2배로) ----
  // 보라 지붕 집(원작 도라지시티 주민 집). 원본 x749 y707 68x80.
  houseViolet: {
    type: "object", kind: "house",
    region: { sheet: "buildings", col: 23, row: 22, cols: 5, rows: 5 },
    compose: { src: { x: 749, y: 707, w: 68, h: 80 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 2, w: 4, h: 3 }, door: { x: 1, y: 4 },
  },
  // 새싹탑. 원본 x740 y1026 106x190.
  sproutTower: {
    type: "object", kind: "house",
    region: { sheet: "buildings", col: 23, row: 32, cols: 7, rows: 12 },
    compose: { src: { x: 740, y: 1026, w: 106, h: 190 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 6, w: 7, h: 6 }, door: { x: 3, y: 11 },
  },
  // 보라 지붕 아카데미(원작 도라지시티 건물). 원본 x750 y817 114x95.
  academyViolet: {
    type: "object", kind: "house",
    region: { sheet: "buildings", col: 23, row: 25, cols: 8, rows: 6 },
    compose: { src: { x: 750, y: 817, w: 114, h: 95 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 2, w: 7, h: 4 }, door: { x: 3, y: 5 },
  },
  // 비행 체육관(HGSS 건물 시트의 FLYING 돔). 원본 x163 y954 113x98.
  gymFlying: {
    type: "object", kind: "gym",
    region: { sheet: "buildings", col: 5, row: 29, cols: 8, rows: 7 },
    compose: { src: { x: 163, y: 954, w: 113, h: 98 }, scale: 2, dx: 0, dy: 0 },
    footprint: { x: 0, y: 1, w: 7, h: 5 }, door: { x: 3, y: 5 },
  },
  caveEntrance: {
    type: "object",
    kind: "cave",
    region: reg(0, 46, 3, 3),
    footprint: { x: 0, y: 1, w: 3, h: 2 },
    door: { x: 1, y: 2 },
  },
  // 갈색 동굴 입구(HGSS NatureRMXP 41~43열 줄 4~5). 가장 높은 벽면 안에 박는다: 벽 2칸(2칸 너비)을 덮고 문은 아래 오른쪽 칸(입구 그림이 두 칸에 걸쳐 있다)
  caveBrown: {
    type: "object",
    kind: "cave",
    region: { sheet: "nature", col: 41, row: 4, cols: 2, rows: 2 },
    footprint: { x: 0, y: 0, w: 2, h: 2 },
    door: { x: 1, y: 1 },
  },

  // ---- 물: 가장자리가 있는 3x3 연못을 늘려서 쓴다 ----
  pond: { type: "stretch", region: reg(5, 189, 3, 3), collision: "water" },
  // ---- 절벽(막힘): 갈색 테두리 언덕 3x3(줄 15~17)을 늘려서 쓴다 ----
  cliff: { type: "stretch", region: reg(0, 15, 3, 3), collision: "block" },

  // ---- 갈색 바위산: 바닥과 계단(벽·테두리는 높이층에서 자동으로 그린다) ----
  rockFloor: { type: "rockFloor", collision: "walk" },
  stair: { type: "stair", collision: "stair" },

  // ---- 턱: 가로 3조각(줄 31 열 3~5), 세로 3조각(열 4 줄 20~22, 가운데는 반복) ----
  // HGSS 자연 타일의 두꺼운 갈색 경계. 물리 판정은 낮은 턱과 동일하다.
  ledgeHgssDown: { type: "ledge", dir: "down", collision: "ledgeDown", flip: false,
    tiles: [{ sheet: "nature", col: 0, row: 0 }, { sheet: "nature", col: 0, row: 0 }, { sheet: "nature", col: 0, row: 0 }],
    sourceRects: [{ x: 604, y: 58, w: 16, h: 16 }, { x: 620, y: 58, w: 16, h: 16 }, { x: 644, y: 58, w: 16, h: 16 }],
  },
  ledgeDown: { type: "ledge", dir: "down", collision: "ledgeDown", flip: false, tiles: [o(3, 31), o(4, 31), o(5, 31)] },
  ledgeLeft: { type: "ledge", dir: "left", collision: "ledgeLeft", flip: false, tiles: [o(4, 20), o(4, 21), o(4, 21), o(4, 22)] },
  ledgeRight: { type: "ledge", dir: "right", collision: "ledgeRight", flip: true, tiles: [o(4, 20), o(4, 21), o(4, 21), o(4, 22)] },
} as const satisfies Record<string, PaletteEntry>;

export type PaletteId = keyof typeof PALETTE;

/** 걸어 다닐 수 있는 바닥 장식(계단 등)인가. 캐릭터보다 먼저(아래에) 그려야 한다. 막히는 물체·건물 통로(gate)는 아니다. */
export function isFloorObject(def: Pick<ObjectDef, "kind" | "collision">): boolean {
  return def.kind !== "gate" && def.collision === "walk";
}

/** nature 시트에서 빈 칸으로 쓰는 색(분홍·노랑). 읽은 직후 투명으로 바꾼다. */
export const NATURE_KEYS: [number, number, number][] = [
  [240, 91, 161],
  [255, 245, 104],
];
export const NATURE_KEY_TOLERANCE = 40;

/**
 * 갈색 바위산 조각 좌표(nature 시트, 픽셀 x·y·너비·높이. 갈색 묶음은 x 736~863).
 * 그림 조각은 칸(32px)에 맞지 않아서 픽셀 사각형으로 적는다(만든 눈금은 scripts/ 의 도구로 확인).
 * - floors: 큰 바위 덩어리 안쪽 32x32 두 조각(x752, x816 / y16)을 좌우·상하 반전과 함께 칸 좌표 의사 난수로 섞어 깐다.
 * - rim: 같은 덩어리의 테두리 조각(16x16). 모서리 4개와 위·왼쪽·오른쪽 가장자리, 위 가장자리는 두 종류를 번갈아 쓴다.
 * - wall: 벽면 2칸(64px) = 줄무늬(strata, 22px) 두 번 + 발치(foot, 20px). 줄무늬는 x 784~847 두 칸을 번갈아 쓴다.
 *   발치는 x 736~863(128px): 왼쪽 끝 16px = footCapLeft, 오른쪽 끝 16px = footCapRight, 사이 x 752~847 은 3칸 번갈아.
 * - stair: public-gen4 Custom Outside 열 3 줄 56 의 갈색 계단 조각(ROCK.stairTile).
 */
export const ROCK = {
  floors: [
    { x: 752, y: 16, w: 32, h: 32 },
    { x: 816, y: 16, w: 32, h: 32 },
  ],
  rimTopLeft: { x: 736, y: 12, w: 16, h: 16 },
  rimTopRight: { x: 784, y: 12, w: 16, h: 16 },
  rimTop: [
    { x: 752, y: 12, w: 16, h: 16 },
    { x: 768, y: 12, w: 16, h: 16 },
  ],
  rimLeft: { x: 736, y: 28, w: 16, h: 16 },
  rimRight: { x: 784, y: 28, w: 16, h: 16 },
  strata: [
    { x: 784, y: 250, w: 32, h: 22 },
    { x: 816, y: 250, w: 32, h: 22 },
  ],
  footY: 284,
  footH: 20,
  footCapLeft: { x: 736, w: 16 },
  footCapRight: { x: 848, w: 16 },
  footInterior: [752, 784, 816],
  /** 벽면 줄무늬·발치를 흙바닥과 구분되게 어둡게(곱하는 비율) */
  wallShadeTop: 0.8,
  wallShadeFoot: 0.62,
  footShade: 0.82,
  /** 계단: public-gen4 Custom Outside 의 갈색 바위 계단 한 칸(열 3 줄 56). 흙바닥 위에 얹는다. */
  stairTile: { col: 3, row: 56 },
} as const;

/**
 * 타일셋 그림 보정(읽은 직후 적용). 원본 그대로 쓰면 연못 가장자리에 분홍·연두 점이 보인다.
 * - colorKey: 이 색에 가까운 칸은 투명으로(RMXP 투명색 #FF00FF 계열).
 * - pondRecolor: 연못 3x3(pondRegion)의 가장자리 색을 물색 계열로 바꾸거나(to) 투명으로(to: null).
 */
export const TILE_FIXES = {
  colorKey: { r: 255, g: 0, b: 255, tolerance: 40 },
  urbanKeys: NATURE_KEYS,
  urbanKeyTolerance: NATURE_KEY_TOLERANCE,
  pondRegion: { sheet: "outside", col: 5, row: 189, cols: 3, rows: 3 } as Region,
  pondRecolor: [
    { from: [132, 199, 123], to: null },
    { from: [189, 134, 132], to: [74, 124, 181] },
    { from: [165, 105, 123], to: [52, 92, 148] },
  ] as { from: [number, number, number]; to: [number, number, number] | null }[],
};
