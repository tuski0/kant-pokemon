// 건물 실내 지도(센터·상점). 글자 한 칸 = 한 칸.
//   # 벽   . 바닥   c 카운터   m 출입 매트(밟으면 밖으로)   P 화분   M 회복 기계   s 진열대
//   B 책장   T PC 단말기   S 계단(2층, 꾸밈)   o 방석   g 유리 탁자  (B·T·S·o·g 는 그림용으로 막힌 칸)
// NPC 는 카운터 뒤에 서 있고, 마주 보고 z/Enter 로 말을 걸면 센터·상점 화면이 열린다.

//   (체육관, 글자 뜻이 다르다) W 벽  P 자갈 정원(막힘)  g 돌바닥  s 모래 길  D 계단  F 난간(막힘)
//   Q 석상(막힘, 바라보고 z/Enter 하면 짧은 안내)  m 매트

//   (도라지 도장 gymViolet) W 벽(위 유리창)  V 허공(막힘)  w 나무 길  L 관장 자리(초록 방석)  p 기둥(막힘)  m 매트
//   (알프 연구소 alphLab) T 컴퓨터 책상  K 서류함  B 책장  F 화석 진열대(2x2)  r 보라 카펫(걸음)  h 의자  o 주황 의자  P 화분  m 매트
//   (알프 퍼즐 방 alphPuzzle) S 벽 글씨 판(막힘, 안내)  A 석단(막힘)  P 퍼즐 돌판(막힘, 바라보고 A)  R 잔돌(막힘)  m 매트
//   (알프 지하 홀 alphHall) Q 석상(막힘)  p 기둥(막힘)  L 사다리(막힘, 그림)  U 사다리 아래 칸(밟으면 지하 입구 방으로 올라감)
//   (알프 지하 입구 방 alphEntrance) Q 석상(막힘)  R 잔돌(막힘)  L 사다리 윗부분(막힘, 그림)  D 사다리 구멍(밟으면 지하 홀로 내려감)  m 매트(밖으로)
//   (알프 숨은 아이템 방 alphHidden) Q 석상·구멍 테두리(막힘)  H 위 구멍(밟으면 퍼즐 방으로 돌아감)  b 몬스터볼 자리(막힘, 바라보고 A 로 줍고 나면 걸을 수 있다)  m 매트(밖으로)
export type InteriorKind = "center" | "shop" | "gym" | "gymViolet" | "alphLab" | "alphPuzzle" | "alphHall" | "alphEntrance" | "alphHidden";
/** 체육관 계열 실내(트레이너 시야 전투·관장 도전이 있는 방) */
export const isGymKind = (k: InteriorKind): boolean => k === "gym" || k === "gymViolet";
export type InteriorDir = "up" | "down" | "left" | "right";

export interface InteriorNpc {
  x: number;
  y: number;
  /** /field/npc-<sheet>.png */
  sheet: "nurse" | "clerk" | "leader" | "trainer" | "trainer2" | "guide" | "falkner" | "youngster";
  facing: InteriorDir;
  /** 말을 걸면 여는 화면. null 이면 line 대사만 보인다. */
  opens: "center" | "shop" | null;
  nameKo: string;
  /** opens 가 null 일 때의 대사 */
  line?: string;
  /** 서버 트레이너 id. 있으면 말을 걸었을 때(이기기 전) 대사 뒤에 전투가 시작된다. */
  trainerId?: string;
  /** 도전하려면 먼저 이겨야 하는 바로 앞 트레이너 id(서버 TRAINER_DEFS.requires 와 같다) */
  requires?: string;
  /** true 면 보는 방향 직선 4칸 안에 플레이어가 서면 먼저 다가와 싸움을 건다(관장은 시야 없음). */
  sight?: boolean;
  /** 이긴 뒤 말을 걸면 나오는 대사 */
  afterLine?: string;
  /** true 면 그림(sheet)을 그리지 않는다(배경 그림에 이미 그려진 사람). 말 걸기·막힘은 그대로다. */
  hidden?: boolean;
}

/** 바라보고 A 를 누르면 짧은 안내가 나오는 막힌 칸(석상). */
export interface InteriorSign {
  x: number;
  y: number;
  text: string;
  /** 있으면 안내 대신 이 화면을 연다(알프 퍼즐 돌판) */
  opens?: "alphPuzzle";
  /** true 면 알프 퍼즐 방 맨 안쪽 벽 글씨 판: 그 퍼즐을 풀었으면 숨은 방을 여는 질문이 나오고, 이미 열렸으면 숨은 방 입구다. */
  hidden?: true;
  /** 퍼즐 방마다 다른 안내(키 = 퍼즐 id). 있으면 그 퍼즐 방에서는 text 대신 쓴다. */
  byPuzzle?: Record<string, string>;
}

export interface InteriorDef {
  kind: InteriorKind;
  w: number;
  h: number;
  rows: string[];
  /** 들어왔을 때 서는 칸 */
  spawn: { x: number; y: number };
  npcs: InteriorNpc[];
  signs?: InteriorSign[];
  /** 있으면 코드로 칠하는 대신 이 그림(칸 w x h 를 덮는 잘라낸 영역, 원작 화면)을 배경으로 쓴다. src 는 앱 public 기준 경로. */
  bg?: { src: string; x: number; y: number; w: number; h: number };
  /**
   * 줍는 아이템 칸(알프 숨은 방 몬스터볼). bg 는 볼을 지운 그림이고, 아직 안 주운 칸은 src(볼이 그려진 원본)에서 sx,sy,w,h 사각형을 잘라 칸 사각형(x,y,w,h = 그림 픽셀, bg 와 같은 좌표)에 덮어 그린다.
   * 순서는 ALPH_HIDDEN[퍼즐].pickups 와 같다.
   */
  items?: { src: string; cells: { x: number; y: number; rect: { x: number; y: number; w: number; h: number } }[] };
}

export const INTERIORS: Record<InteriorKind, InteriorDef> = {
  center: {
    kind: "center",
    w: 10,
    h: 9,
    rows: [
      "##########",
      "##########",
      "#BP.MM.TP#",
      "#........#",
      "#..cccc..#",
      "#........#",
      "#S.....gg#",
      "#So....oP#",
      "####mm####",
    ],
    spawn: { x: 4, y: 7 },
    npcs: [{ x: 4, y: 3, sheet: "nurse", facing: "down", opens: "center", nameKo: "간호사" }],
  },
  shop: {
    kind: "shop",
    w: 10,
    h: 9,
    rows: [
      "##########",
      "##########",
      "#ss.ss.ss#",
      "#........#",
      "#..cccc..#",
      "#........#",
      "#ss....ss#",
      "#........#",
      "####mm####",
    ],
    spawn: { x: 4, y: 7 },
    npcs: [{ x: 5, y: 3, sheet: "clerk", facing: "down", opens: "shop", nameKo: "점원" }],
  },
  gym: {
    kind: "gym",
    w: 12,
    h: 22,
    rows: [
      "WWWWWWWWWWWW",
      "WPPPggggPPPW",
      "WPPPggggPPPW",
      "WPPFDDDDFPPW",
      "WPPPPssPPPPW",
      "WPPPPssPPPPW",
      "WPPPgssgPPPW",
      "WggggssggggW",
      "WPPPgssgPPPW",
      "WPPPPssPPPPW",
      "WPPPPssPPPPW",
      "WPPPgssgPPPW",
      "WggggssggggW",
      "WPPPgssgPPPW",
      "WPPPPssPPPPW",
      "WPPPPssPPPPW",
      "WPPPgssgPPPW",
      "WggggssggggW",
      "WPPPPssPPPPW",
      "WPPPPssPPPPW",
      "WgQggssggQgW",
      "WWWWWmmWWWWW",
    ],
    spawn: { x: 5, y: 20 },
    npcs: [
      { x: 5, y: 1, sheet: "leader", facing: "down", opens: null, nameKo: "관장 웅", line: "나는 태초 체육관 관장 웅. 단단한 바위처럼 흔들리지 않는다! 덤벼라!", trainerId: "tc-gym-leader", requires: "tc-gym-2", afterLine: "회색배지는 이미 줬다. 너라면 더 먼 길도 갈 수 있을 거다." },
      { x: 9, y: 12, sheet: "trainer", facing: "left", opens: null, nameKo: "스카우트", line: "웅 님께 가려면 나를 먼저 넘어라!", trainerId: "tc-gym-1", sight: true, afterLine: "졌다... 웅 님은 더 강하다." },
      { x: 2, y: 7, sheet: "trainer2", facing: "right", opens: null, nameKo: "등산가", line: "바위처럼 단단한 마음이 있는지 보여 줘라!", trainerId: "tc-gym-2", requires: "tc-gym-1", sight: true, afterLine: "졌다... 웅 님은 더 강하다." },
      { x: 4, y: 20, sheet: "guide", facing: "down", opens: null, nameKo: "안내원", line: "도전자인가? 이 체육관 관장 웅은 바위 타입을 쓴다. 물이나 풀 타입이 유리하다!" },
    ],
    signs: [
      { x: 2, y: 20, text: "태초 체육관 / 관장: 웅" },
      { x: 9, y: 20, text: "태초 체육관 / 관장: 웅" },
    ],
  },
  alphLab: {
    kind: "alphLab",
    w: 11,
    h: 10,
    rows: [
      "###########",
      "###########",
      "TTTT..KBBBB",
      "..o........",
      "...rhFFrrFF",
      "...rhFFrrFF",
      "...rrFFrrFF",
      "...rrrrrrrr",
      "P.........P",
      "P..mm.....P",
    ],
    spawn: { x: 3, y: 8 },
    // 원작 연구소 화면(HGSS)을 배경으로 쓴다. 연구원 셋은 그림 안에 이미 있어서 hidden 으로 말 걸기 칸만 둔다.
    bg: { src: "/interiors/alph-lab-hgss.png", x: 3, y: 1, w: 176, h: 160 },
    npcs: [
      { x: 0, y: 3, sheet: "guide", facing: "down", opens: null, hidden: true, nameKo: "수석 연구원", line: "여기는 알프 연구소다. 유적 벽의 무늬가 전부 같은 모양의 문자처럼 보여서, 그 뜻을 몇 해째 조사하고 있지." },
      { x: 7, y: 3, sheet: "nurse", facing: "down", opens: null, hidden: true, nameKo: "연구원", line: "유적 안쪽 방마다 슬라이드 퍼즐이 있어. 그걸 풀면 땅 밑에서 이상한 소리가 난다고 보고가 올라왔어." },
      { x: 8, y: 5, sheet: "clerk", facing: "left", opens: null, hidden: true, nameKo: "전시 담당", line: "이 진열대는 유적에서 나온 화석이다. 투구와 암나이트, 프테라까지 전부 아주 오래전 포켓몬의 것이지." },
    ],
  },
  // 알프의 유적 퍼즐 방(투구·프테라 공용, 원작 HGSS 퍼즐 방 화면 176x240px = 11x15칸 그대로, 2026-11-30). 퍼즐 id 는 들어온 문(`jh-3-puzzle-<id>`)이 정한다. 벽 글씨 안내는 byPuzzle 로 방마다 다르다.
  alphPuzzle: {
    kind: "alphPuzzle",
    w: 11,
    h: 15,
    rows: [
      "###########",
      "#####S#####",
      "#####S#####",
      "#.........#",
      "#..AAAAA..#",
      "#..AAAAA.R#",
      "#..AAPAAR.#",
      "#.........#",
      "#.........#",
      "#.........#",
      "#..R......#",
      "#.......R.#",
      "#.........#",
      "#####.#####",
      "#####m#####",
    ],
    spawn: { x: 5, y: 13 },
    bg: { src: "/interiors/alph-puzzle-hgss.png", x: 0, y: 0, w: 176, h: 240 },
    npcs: [],
    signs: [
      {
        x: 5, y: 2, text: "벽에 이상한 문자가 한 줄 새겨져 있다. 연구소 사람들이 말하던 그 무늬와 같은 모양이다.",
        byPuzzle: {
          hooh: "벽에 이상한 문자가 한 줄 새겨져 있다. 연구소 사람들이 말하던 그 무늬다. 읽어 보니 \"HO-OH\" 라는 뜻 같다.",
          omanyte: "벽에 이상한 문자가 한 줄 새겨져 있다. 연구소 사람들이 말하던 그 무늬다. 읽어 보니 \"WATER\" 라는 뜻 같다.",
          aerodactyl: "벽에 이상한 문자가 한 줄 새겨져 있다. 연구소 사람들이 말하던 그 무늬다. 읽어 보니 \"LIGHT\" 라는 뜻 같다." },
        hidden: true,
      },
      { x: 5, y: 6, text: "석단 앞 돌판에 그림 조각이 흩어져 있다. 맞추면 무언가 그림이 될 것 같다.", opens: "alphPuzzle" },
    ],
  },
  // 알프의 유적 지하 홀(원작 HGSS 화면 464x592px = 29x37칸 그대로, 2026-11-30). 퍼즐을 풀면 바닥이 깨져 여기로 떨어진다.
  // 석상이 늘어선 가로 복도 5단을 기둥 사이 3칸 통로가 지그재그로 잇는다. 가운데 단의 사다리(U)로 올라가면 원작처럼 지하 입구 방(alphEntrance)이 나오고, 그 방의 매트로 나가면 밖(들어온 건물 문 앞)이다.
  alphHall: {
    kind: "alphHall",
    w: 29,
    h: 37,
    rows: [
      "#############################",
      "#############################",
      "#############################",
      "#...........................#",
      "#.Q...Q...Q...Q...Q...Q...Q.#",
      "#.Q...Q...Q...Q...Q...Q...Q.#",
      "#...........................#",
      "##p...p######################",
      "##p...p######################",
      "#.p...p.....................#",
      "#...........................#",
      "#.Q...Q...Q...Q...Q...Q...Q.#",
      "#.Q...Q...Q...Q...Q...Q...Q.#",
      "#...........................#",
      "######################p...p##",
      "######################p...p##",
      "#................L....p...p.#",
      "#................L..........#",
      "#.Q..............U........Q.#",
      "#.Q.......................Q.#",
      "#...........................#",
      "##p...p######################",
      "##p...p######################",
      "#.p...p.....................#",
      "#...........................#",
      "#.Q...Q...Q...Q...Q...Q...Q.#",
      "#.Q...Q...Q...Q...Q...Q...Q.#",
      "#...........................#",
      "######################p...p##",
      "######################p...p##",
      "#.....................p...p.#",
      "#...........................#",
      "#.Q...Q...Q...Q...Q...Q...Q.#",
      "#.Q...Q...Q...Q...Q...Q...Q.#",
      "#############################",
      "#############################",
      "#############################",
    ],
    spawn: { x: 15, y: 19 },
    bg: { src: "/interiors/alph-hall-hgss.png", x: 0, y: 0, w: 464, h: 592 },
    npcs: [],
    signs: [],
  },
  // 알프의 유적 지하 입구 방(원작 HGSS 화면 208x192px = 13x12칸 그대로, 2026-12-01). 지하 홀 사다리로 올라오면 여기이고, 아래 매트로 나가면 퍼즐 방 건물 문 앞이다.
  // 잔돌 중 (9,6)은 막으면 오른쪽 석상 사이 (10,6) 칸이 갇혀서 걸을 수 있게 둔다.
  alphEntrance: {
    kind: "alphEntrance",
    w: 13,
    h: 12,
    rows: [
      "#############",
      "#############",
      "#############",
      "##QR......Q##",
      "##Q.......Q##",
      "##Q.....R.Q##",
      "##....L....##",
      "##Q...D...Q##",
      "##Q.R.....Q##",
      "#####...#####",
      "#####...#####",
      "######m######",
    ],
    spawn: { x: 6, y: 8 },
    bg: { src: "/interiors/alph-entrance-hgss.png", x: 0, y: 0, w: 208, h: 192 },
    npcs: [],
    signs: [],
  },
  // 알프의 유적 숨은 아이템 방(투구·프테라 공용, 원작 HGSS 화면 173x240px → 11x15칸, 2026-12-01). 퍼즐 방 벽이 열리면 들어온다.
  // 위 구멍(H)은 퍼즐 방으로 돌아가는 입구, 아래 매트로 나가면 들어온 퍼즐 방 건물 문 앞이다. 몬스터볼 자리 b 4곳(왼쪽 위·오른쪽 위·왼쪽 아래·오른쪽 아래)에서 아이템을 줍는다.
  alphHidden: {
    kind: "alphHidden",
    w: 11,
    h: 15,
    rows: [
      "###########",
      "###########",
      "###########",
      "#..QQHQQ..#",
      "#..Q...Q..#",
      "#.........#",
      "#.........#",
      "#..b...b..#",
      "#.........#",
      "#.........#",
      "#..b...b..#",
      "#.........#",
      "#.........#",
      "#####.#####",
      "#####m#####",
    ],
    spawn: { x: 5, y: 12 },
    bg: { src: "/interiors/alph-item-hgss.png", x: 0, y: 0, w: 176, h: 240 },
    items: {
      src: "/interiors/alph-item-balls-hgss.png",
      cells: [
        { x: 3, y: 7, rect: { x: 41, y: 107, w: 28, h: 24 } },
        { x: 7, y: 7, rect: { x: 105, y: 107, w: 28, h: 24 } },
        { x: 3, y: 10, rect: { x: 41, y: 157, w: 28, h: 24 } },
        { x: 7, y: 10, rect: { x: 105, y: 157, w: 28, h: 24 } },
      ],
    },
    npcs: [],
    signs: [],
  },
  gymViolet: {
    kind: "gymViolet",
    w: 20,
    h: 28,
    rows: [
      "WWWWWWWWWWWWWWWWWWWW",
      "WWWWWWWWWWWWWWWWWWWW",
      "WWWWWWWWWWWWWWWWWWWW",
      "WVVVVVVVVVVVVVVVVVVW",
      "WVpVVVVVVVVVVVVVVpVW",
      "WVVVVVVVVVVVVVVVVVVW",
      "WVVVVVVVLLLLVVVVVVVW",
      "WVpVVVVVLLLLVVVVVpVW",
      "WVVVVVVVLLLLVVVVVVVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WVpVVVVVVwwwwwwVVpVW",
      "WVVVVVVVVwwwwwwVVVVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WVpVVVwwwwwwVVVVVpVW",
      "WVVVVVwwwwwwVVVVVVVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WVpVVVVVVwwVVVVVVpVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WVpVVVVVVwwVVVVVVpVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WVVVVVVVVwwVVVVVVVVW",
      "WWWWWWWWWwwWWWWWWWWW",
      "WWWWWWWWWmmWWWWWWWWW"
    ],
    spawn: { x: 9, y: 25 },
    npcs: [
      { x: 9, y: 7, sheet: "falkner", facing: "down", opens: null, nameKo: "관장 팔콘", line: "나는 도라지 도장 관장 팔콘. 새 포켓몬의 우아한 비행을 보여 주마! 덤벼라!", trainerId: "jh-gym-leader", requires: "jh-gym-2", afterLine: "제퍼배지는 이미 줬다. 하늘은 아직 넓다. 더 높이 날아 봐라." },
      { x: 6, y: 16, sheet: "youngster", facing: "right", opens: null, nameKo: "새잡이 소년", line: "팔콘 님께 가려면 나부터 이겨야 한다!", trainerId: "jh-gym-1", sight: true, afterLine: "졌다... 팔콘 님은 더 높이 난다." },
      { x: 13, y: 12, sheet: "trainer", facing: "left", opens: null, nameKo: "새잡이 청년", line: "하늘을 나는 포켓몬의 속도를 따라올 수 있을까!", trainerId: "jh-gym-2", requires: "jh-gym-1", sight: true, afterLine: "졌다... 팔콘 님은 더 높이 난다." },
    ],
    signs: [],
  },
};

/** 건물 이름(지도의 door 줄)으로 들어갈 수 있는 실내를 정한다. 아직 실내가 없는 건물은 null. */
export function interiorKindOfDoor(name: string): InteriorKind | null {
  if (name.includes("알프 연구소")) return "alphLab";
  if (name.includes("알프 퍼즐 방")) return "alphPuzzle";
  if (name.includes("센터")) return "center";
  if (name.includes("상점")) return "shop";
  if (name.includes("도라지 도장")) return "gymViolet";
  if (name.includes("체육관")) return "gym";
  return null;
}

/** 밟으면 다른 곳으로 가는 칸의 글자: 매트(m, 밖으로)와, 알프 지하 홀의 사다리 아래(U)·지하 입구 방의 사다리 구멍(D)·숨은 방의 위 구멍(H). 체육관의 D 는 계단 꾸밈이라 여기 없다. */
export function interiorTriggerChars(kind: InteriorKind): string {
  return kind === "alphHall" ? "mU" : kind === "alphEntrance" ? "mD" : kind === "alphHidden" ? "mH" : "m";
}

/** 걷기 판정용 충돌 격자: 벽·카운터·화분·기계·진열대·NPC 칸은 막힘('#'), 나머지는 걸을 수 있다('.'). */
export function interiorCollision(def: InteriorDef): string[] {
  return def.rows.map((row, y) =>
    row
      .split("")
      .map((c, x) => ((def.kind === "gym" ? "gsDm" : def.kind === "gymViolet" ? "wLm" : def.kind === "alphLab" ? ".mr" : def.kind === "alphHall" ? ".mU" : def.kind === "alphEntrance" ? ".mD" : def.kind === "alphHidden" ? ".mH" : ".m").includes(c) &&!def.npcs.some((n) => n.x === x && n.y === y) ? "." : "#"))
      .join(""),
  );
}

/**
 * 상태를 반영한 충돌 격자(알프 숨은 아이템 방): 숨은 방이 열렸으면 퍼즐 방 벽 글씨 칸이 걸을 수 있고(입구), 이미 주운 몬스터볼 칸(items.cells 번호)은 걸을 수 있다.
 * 그 밖에는 interiorCollision 과 같다.
 */
export function interiorCollisionNow(def: InteriorDef, state: { wallOpen?: boolean; pickedItems?: readonly number[] }): string[] {
  const col = interiorCollision(def).map((r) => r.split(""));
  if (state.wallOpen && def.kind === "alphPuzzle") for (const s of def.signs ?? []) if (s.hidden) col[s.y]![s.x] = ".";
  for (const i of state.pickedItems ?? []) {
    const c = def.items?.cells[i];
    if (c) col[c.y]![c.x] = ".";
  }
  return col.map((r) => r.join(""));
}

/** (x, y)에서 dir 쪽 바로 앞 칸의 줍는 아이템 번호(items.cells 순서). 없으면 -1. 주운 것은 pickedItems 에 넣어 거른다. */
export function itemInFront(def: InteriorDef, x: number, y: number, dir: InteriorDir, pickedItems: readonly number[] = []): number {
  const [dx, dy] = STEP[dir];
  return def.items?.cells.findIndex((c, i) => c.x === x + dx && c.y === y + dy && !pickedItems.includes(i)) ?? -1;
}

const STEP: Record<InteriorDir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** (x, y)에서 dir 쪽을 보고 말을 걸 수 있는 NPC. 바로 앞 칸이 카운터면 그 너머 칸까지 본다. */
export function npcInFront(def: InteriorDef, x: number, y: number, dir: InteriorDir): InteriorNpc | null {
  const [dx, dy] = STEP[dir];
  const at = (tx: number, ty: number) => def.npcs.find((n) => n.x === tx && n.y === ty) ?? null;
  const first = at(x + dx, y + dy);
  if (first) return first;
  if (def.rows[y + dy]?.[x + dx] === "c") return at(x + dx * 2, y + dy * 2);
  return null;
}

/** (x, y)에서 dir 쪽 바로 앞 칸의 안내판(석상). */
export function signInFront(def: InteriorDef, x: number, y: number, dir: InteriorDir): InteriorSign | null {
  const [dx, dy] = STEP[dir];
  return def.signs?.find((s) => s.x === x + dx && s.y === y + dy) ?? null;
}

export function opposite(d: InteriorDir): InteriorDir {
  return d === "up" ? "down" : d === "down" ? "up" : d === "left" ? "right" : "left";
}
