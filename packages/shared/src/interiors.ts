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
//   (도라지 새싹탑 sprout1·2·3, 원작 HGSS 화면 22x20칸) # 막힘(기둥·난간·석상·구멍·벽)  . 바닥  U 사다리 칸(밟으면 `links` 가 가리키는 층으로)  b 줍는 아이템 자리(막힘, 바라보고 A)  m 매트(밖으로)
//   (도라지 아카데미 academy, 원작 HGSS 교실 15x10칸) # 막힘(책상·화분·TV·책장·냉장고·벽)  . 바닥  m 매트  (그림 속 선생님·학생은 hidden NPC, 칠판·TV·책장·냉장고는 signs)
//   (도라지 주민 집 violetHouse1·2, 센터와 같은 글자: B 책장  P 화분  S 계단  o 방석  g 유리 탁자  m 매트)
//   (태초마을 연구소 tcLab 14x14, 원작 HGSS 연구소 그림) # 막힘(책장·기계·침대·탁자·벽)  . 바닥  m 매트. 컴퓨터 앞 연구원 (4,3)은 도감 상담·세대 보상(action dexLab).
//   (태초마을 주민 집 tcHouse1·2 1층·tcHouse1Up·2Up 2층, 원작 HGSS 주인공 집 그림 11x9칸, 2채째는 좌우 반전) # 막힘  . 바닥  m 매트  U 위층 계단  D 아래층 계단(밟으면 links 가 가리키는 층으로)
//   (금빛 백화점 1~3층 deptStore1·2·3, 상점과 같은 글자·같은 점원 상점 화면: s 진열대  c 카운터  m 매트  U 위층 계단  D 아래층 계단(밟으면 `links` 가 가리키는 층으로))
//   (금빛 시설 실내 — 방송탑 radioTower1·2, 철도역 stationHall·stationPlatform, 북문 gateNorth, 지하통로 undergroundW·E: 센터와 같은 글자 + U·D 계단 + r 열차 차체(막힘). 점원·안내원은 대사만 하거나 상점을 연다.)
//   (금빛 체육관 gymGoldenrod) W 벽  g 바닥(걸음)  L 관장 자리(걸음)  b 큰 공 방석(막힘)  Q 석상(막힘, 안내)  m 매트
//   (포켓몬리그 연전 방 leagueWill·Koga·Bruno·Karen·Champion, 원작 HGSS 그림) # 막힘  . 바닥  U 다음 방 문(links requires = 앞 방 트레이너를 이겨야 열림)  D 앞 방·로비로 돌아가는 문. 방 주인은 npcs(트레이너 id league-*), 그림에 이미 있는 사람은 hidden.
//   (석영고원 포켓몬리그 로비 leagueLobby, 원작 HGSS 화면 그림 21x21칸) # 막힘(벽·난간·소파·기계·계단)  . 바닥  c 카운터(왼쪽 = 센터 간호사, 오른쪽 = 상점 점원)  m 매트(밖으로). 맨 위 가운데 문 (10,2) 은 사천왕 일목의 방으로 이어진다(links).
export type InteriorKind =
  | "center"
  | "shop"
  | "gym"
  | "gymViolet"
  | "alphLab"
  | "alphPuzzle"
  | "alphHall"
  | "alphEntrance"
  | "alphHidden"
  | "sprout1"
  | "sprout2"
  | "sprout3"
  | "academy"
  | "violetHouse1"
  | "violetHouse2"
  | "deptStore1"
  | "deptStore2"
  | "deptStore3"
  | "radioTower1"
  | "radioTower2"
  | "stationHall"
  | "stationPlatform"
  | "gateNorth"
  | "undergroundW"
  | "undergroundE"
  | "gymGoldenrod"
  | "devRoom"
  | "tcLab"
  | "tcHouse1"
  | "tcHouse1Up"
  | "tcHouse2"
  | "tcHouse2Up"
  | "leagueLobby"
  | "leagueWill"
  | "leagueKoga"
  | "leagueBruno"
  | "leagueKaren"
  | "leagueChampion";
/** 체육관 계열 실내(트레이너 시야 전투·관장 도전이 있는 방) */
export const isGymKind = (k: InteriorKind): boolean => k === "gym" || k === "gymViolet" || k === "gymGoldenrod";
/** 층 사이 계단(U·D)이 있어 트리거 글자가 m 말고도 있는 금빛시티 실내 */
const STAIR_KINDS: ReadonlySet<InteriorKind> = new Set<InteriorKind>(["deptStore1", "deptStore2", "deptStore3", "radioTower1", "radioTower2", "stationHall", "stationPlatform", "undergroundW", "undergroundE", "tcHouse1", "tcHouse1Up", "tcHouse2", "tcHouse2Up"]);
/** 새싹탑 층(수행자 트레이너 시야 전투·장로 대전, 층 사이 사다리) */
export const isTowerKind = (k: InteriorKind): boolean => k === "sprout1" || k === "sprout2" || k === "sprout3";
/** 트레이너 시야 전투가 있는 실내(체육관·새싹탑) */
export const hasTrainers = (k: InteriorKind): boolean => isGymKind(k) || isTowerKind(k) || isLeagueRoom(k);
/** 포켓몬리그 연전 방(사천왕 4명·챔피언, 이기면 열리는 문 U·앞 방/로비로 돌아가는 D). 이긴 방은 서버가 league_runs 로 기억한다. */
export const isLeagueRoom = (k: InteriorKind): boolean => k === "leagueWill" || k === "leagueKoga" || k === "leagueBruno" || k === "leagueKaren" || k === "leagueChampion";
export type InteriorDir = "up" | "down" | "left" | "right";

export interface InteriorNpc {
  x: number;
  y: number;
  /** /field/npc-<sheet>.png */
  sheet: "nurse" | "clerk" | "leader" | "trainer" | "trainer2" | "guide" | "falkner" | "youngster" | "sage" | "whitney" | "lass" | "beauty" | "will" | "koga" | "bruno" | "karen" | "lance";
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
  /** 말을 걸면 서버에 요청하는 동작(이스터에그 ③ 개발자 방: 도감 완성 증서 받기). opens·trainerId 와 함께 쓰지 않는다. line 은 완성 전 대사 대신 서버 응답에 따라 앱이 정한다. */
  action?: "devCertificate" | "dexLab";
  /** true 면 그림(sheet)을 그리지 않는다(배경 그림에 이미 그려진 사람). 말 걸기·막힘은 그대로다. */
  hidden?: boolean;
}

/** 바라보고 A 를 누르면 짧은 안내가 나오는 막힌 칸(석상). */
export interface InteriorSign {
  x: number;
  y: number;
  text: string;
  /** 있으면 안내 대신 이 화면을 연다(알프 퍼즐 돌판, 전당 장면, 전당 기록판). */
  opens?: "alphPuzzle" | "hallOfFame" | "hallBoard";
  /** 있으면 이 트레이너 id 를 이긴 뒤에만 opens 가 열린다(그 전엔 text 안내). 전당 문 = 챔피언 목호. */
  requires?: string;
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
  items?: { src: string; cells: { x: number; y: number; rect?: { x: number; y: number; w: number; h: number }; /** 있으면 서버 줍기 id(계정당 한 번). 이때 item·qty 도 서버 표다. */ id?: string; item?: string; qty?: number }[] };
  /**
   * 매트로 나갈 때 서는 건물 문의 실내 id(지도 door 줄). 없으면 들어온 문 앞이다.
   * 지하통로처럼 문이 둘인 곳에서 반대쪽 토막으로 걸어가 그쪽 매트로 나오면 그 토막 쪽 입구 앞에 서게 한다.
   */
  exitTo?: string;
  /** 밟으면 다른 층으로 옮기는 칸(새싹탑 사다리). arrive 는 도착 칸(밟는 칸이 아니어야 되튕기지 않는다). */
  links?: { x: number; y: number; to: InteriorKind; arrive: { x: number; y: number }; name: string; /** 있으면 이 트레이너 id 를 이긴 뒤에만 열리는 문(포켓몬리그 방 문). 이기기 전엔 막힌 칸이다. */ requires?: string }[];
}

/** 방 안에서 줍는 아이템(그림 없는 몬스터볼로 그린다). items.cells 에 id 가 있는 칸을 서버 줍기 표로 모은다. */
export function interiorPickups(): { id: string; item: string; qty: number }[] {
  return Object.values(INTERIORS).flatMap((d) => (d.items?.cells ?? []).flatMap((c) => (c.id && c.item && c.qty ? [{ id: c.id, item: c.item, qty: c.qty }] : [])));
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
      { x: 10, y: 17, sheet: "guide", facing: "left", opens: null, nameKo: "안내원", line: "도전자인가? 이 체육관 관장 웅은 바위 타입을 쓴다. 물이나 풀 타입이 유리하다!" },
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
  // ---- 이스터에그 ③ 개발자 방(2026-12-14): 금빛시티 체육관 옆 작은 집. 원작 HGSS 알프 연구소 화면(책상·컴퓨터)을 배경으로 쓰고 사람은 이름 없는 가상 인물이다. 앞 셋은 그림 안에 이미 있는 사람 자리(hidden). ----
  devRoom: {
    kind: "devRoom",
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
    bg: { src: "/interiors/alph-lab-hgss.png", x: 3, y: 1, w: 176, h: 160 },
    npcs: [
      { x: 0, y: 3, sheet: "guide", facing: "down", opens: null, action: "devCertificate", hidden: true, nameKo: "만든 사람", line: "이 게임은 키보드를 두드린 횟수로 상자를 열어요. 일하는 시간이 곧 모험이 되면 재밌겠다 싶어서 시작했죠. …도감을 전부 채우면 나한테 와 봐요." },
      { x: 7, y: 3, sheet: "nurse", facing: "down", opens: null, hidden: true, nameKo: "지도 그리는 사람", line: "금빛시티 지도는 원작 그림을 그대로 깔고, 그 위에 '걸을 수 있는 칸'만 한 칸씩 눈으로 읽어서 표시했어요. 벽에 부딪히는 칸 하나 찾느라 밤을 새운 적도 있죠." },
      { x: 8, y: 5, sheet: "clerk", facing: "left", opens: null, hidden: true, nameKo: "시험하는 사람", line: "버그를 찾는 게 내 일이에요. 어제도 포켓몬이 벽 속으로 걸어 들어갔답니다. 다행히 지금은 안 그래요. …아마도요." },
      { x: 4, y: 2, sheet: "lass", facing: "down", opens: null, nameKo: "그림 고르는 사람", line: "포켓몬 그림은 세대별로 모양을 맞추느라 한참 걸렸어요. 이로치는 3%예요. 저는 아직 한 번도 못 봤어요." },
      { x: 1, y: 8, sheet: "youngster", facing: "right", opens: null, nameKo: "고양이를 데려온 사람", line: "오늘은 집에 두고 왔지만, 회의 시간엔 우리 고양이가 제일 열심히 들어요. 가끔 키보드 위로 올라오는데, 그것도 입력 횟수로 세는지는 비밀." },
      { x: 9, y: 8, sheet: "trainer", facing: "left", opens: null, nameKo: "입력 세는 사람", line: "키는 몇 번 눌렀는지만 세요. 뭘 쳤는지는 몰라요. 약속!" },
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
      "#...R.....#", // 돌판 왼쪽 아래의 잔돌. 바로 앞 (5,7)은 조사할 수 있게 남긴다.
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
  // (9,6)의 잔돌과 그 뒤 오른쪽 석상 사이의 고립 칸 (10,6)은 막혀 있다.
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
      "##....L..R###",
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
  // ---- 도라지시티 새싹탑 1~3층(원작 HGSS 화면 22x20칸, 2026-12-07). 가운데 흔들리는 기둥은 그림이다. 기둥·난간·석상·구멍은 막힘. 왼쪽·오른쪽 가장자리는 벽 8px 이라 한 줄 막았다.
  // 1층 사다리 3곳 ↔ 2층 구멍 3곳(안쪽 사다리 ↔ 안쪽 구멍), 2층 아래 사다리 ↔ 3층 사다리. 위층으로 가는 길은 1층 안쪽 사다리 → 2층 → 아래 사다리 → 3층 장로. 바깥 구석에는 갈 수 없는 곳이 있어 원작처럼 사다리로만 닿는다.
  sprout1: {
    kind: "sprout1",
    w: 22,
    h: 20,
    rows: [
      "######################",
      "######################",
      "######################",
      "#.........##.......###",
      "#.........##.......UU#",
      "#.b.##############...#",
      "#...##############...#",
      "###.###...##.....#...#",
      "###.#UU...##.....#...#",
      "#UU.......##.........#",
      "#........####........#",
      "#####....####....#####",
      "#####....####....#####",
      "#...#............#...#",
      "#...#............#...#",
      "#...#............#...#",
      "#...#####....#####...#",
      "#...#####....#####...#",
      "#......##....##......#",
      "##########mm##########",
    ],
    spawn: { x: 10, y: 18 },
    // 원작 1층 화면(그림 속 수행자·주인공은 지우고 우리 캐릭터로 그린다)
    bg: { src: "/interiors/sprout-1f-hgss.png", x: 16, y: 16, w: 352, h: 320 },
    npcs: [
      { x: 7, y: 11, sheet: "sage", facing: "down", opens: null, nameKo: "수행자", line: "새싹탑은 흔들리는 기둥 하나로 버틴다. 네 마음이 그만큼 곧은지 내가 시험해 주마!", trainerId: "tower-1a", sight: true, afterLine: "졌다... 너의 마음은 기둥처럼 곧구나." },
      { x: 13, y: 15, sheet: "sage", facing: "left", opens: null, nameKo: "수행자", line: "탑에 오르려는 자는 먼저 나를 지나야 한다!", trainerId: "tower-1b", sight: true, afterLine: "좋다. 위층으로 올라가 보아라." },
    ],
    signs: [],
    items: { src: "", cells: [{ x: 2, y: 5, id: "sprout-1f-paralyze-heal", item: "paralyze-heal", qty: 1 }] },
    links: [
      { x: 19, y: 4, to: "sprout2", arrive: { x: 19, y: 5 }, name: "새싹탑 2층" },
      { x: 20, y: 4, to: "sprout2", arrive: { x: 20, y: 5 }, name: "새싹탑 2층" },
      { x: 1, y: 9, to: "sprout2", arrive: { x: 1, y: 10 }, name: "새싹탑 2층" },
      { x: 2, y: 9, to: "sprout2", arrive: { x: 2, y: 10 }, name: "새싹탑 2층" },
      { x: 5, y: 8, to: "sprout2", arrive: { x: 6, y: 9 }, name: "새싹탑 2층" },
      { x: 6, y: 8, to: "sprout2", arrive: { x: 7, y: 9 }, name: "새싹탑 2층" },
    ],
  },
  sprout2: {
    kind: "sprout2",
    w: 22,
    h: 20,
    rows: [
      "######################",
      "######################",
      "######################",
      "#...#.....##.....#...#",
      "#...#.....##.....#.UU#",
      "#...#.....##....##...#",
      "#...#.....##....##...#",
      "#.........##.........#",
      "#.....UU.####........#",
      "#UU.#....####....#...#",
      "#...#..########..#...#",
      "#...##.########.######",
      "#...##.########.######",
      "#...#..########..#...#", // 중앙 기둥 남쪽의 검은 격자 구멍. 사다리 앞쪽 바닥은 y=15다.
      "#...#....####....#...#",
      "#..b#............#...#",
      "#...######UU######...#",
      "#...######UU######...#",
      "#...........##.......#",
      "######################",
    ],
    spawn: { x: 6, y: 9 },
    bg: { src: "/interiors/sprout-2f-hgss.png", x: 16, y: 16, w: 352, h: 320 },
    npcs: [
      { x: 8, y: 14, sheet: "sage", facing: "down", opens: null, nameKo: "수행자", line: "이 층의 기둥은 아래층보다 크게 흔들린다. 발밑을 조심해라!", trainerId: "tower-2a", sight: true, afterLine: "졌다... 발밑도 마음도 단단하구나." },
      { x: 7, y: 5, sheet: "sage", facing: "down", opens: null, nameKo: "수행자", line: "꼭대기의 장로님은 만만치 않다. 그 전에 나부터 이겨 봐라!", trainerId: "tower-2b", sight: true, afterLine: "장로님께 가려면 아래 사다리로 올라가라." },
    ],
    signs: [],
    items: { src: "", cells: [{ x: 3, y: 15, id: "sprout-2f-potion", item: "potion", qty: 1 }] },
    links: [
      { x: 19, y: 4, to: "sprout1", arrive: { x: 19, y: 5 }, name: "새싹탑 1층" },
      { x: 20, y: 4, to: "sprout1", arrive: { x: 20, y: 5 }, name: "새싹탑 1층" },
      { x: 1, y: 9, to: "sprout1", arrive: { x: 1, y: 10 }, name: "새싹탑 1층" },
      { x: 2, y: 9, to: "sprout1", arrive: { x: 2, y: 10 }, name: "새싹탑 1층" },
      { x: 6, y: 8, to: "sprout1", arrive: { x: 5, y: 9 }, name: "새싹탑 1층" },
      { x: 7, y: 8, to: "sprout1", arrive: { x: 6, y: 9 }, name: "새싹탑 1층" },
      { x: 10, y: 16, to: "sprout3", arrive: { x: 10, y: 16 }, name: "새싹탑 3층" },
      { x: 11, y: 16, to: "sprout3", arrive: { x: 11, y: 16 }, name: "새싹탑 3층" },
      { x: 10, y: 17, to: "sprout3", arrive: { x: 10, y: 16 }, name: "새싹탑 3층" },
      { x: 11, y: 17, to: "sprout3", arrive: { x: 11, y: 16 }, name: "새싹탑 3층" },
    ],
  },
  // 3층은 그림 속 수행자 셋과 장로를 지우지 않고 그대로 쓴다(hidden 말 걸기·시야 칸). 트레이너는 걸어오지 않고 그 자리에서 말을 건다.
  sprout3: {
    kind: "sprout3",
    w: 22,
    h: 20,
    rows: [
      "######################",
      "######################",
      "######################",
      "#######.######.#######",
      "#######.######.#######",
      "#####b....##.....#####",
      "#######...##...#######",
      "#######...##...#######",
      "#######...##...#######",
      "#######...##...#######",
      "########.####.########",
      "########.####.########",
      "########.####.########",
      "#######........#######",
      "########......########",
      "########......########",
      "#######........#######",
      "#######...UU...#######",
      "#######...##...#######",
      "######################",
    ],
    spawn: { x: 10, y: 16 },
    bg: { src: "/interiors/sprout-3f-hgss.png", x: 16, y: 16, w: 352, h: 320 },
    npcs: [
      { x: 9, y: 14, sheet: "sage", facing: "down", opens: null, hidden: true, nameKo: "수행자", line: "여기까지 올라오다니! 장로님 앞에서 부끄럽지 않게 싸우겠다!", trainerId: "tower-3a", sight: true, afterLine: "졌다... 다음 수행자도 만만치 않다." },
      { x: 13, y: 12, sheet: "sage", facing: "down", opens: null, hidden: true, nameKo: "수행자", line: "흔들림 없는 마음을 보여 주마!", trainerId: "tower-3b", requires: "tower-3a", sight: true, afterLine: "졌다... 마지막 수행자가 기다린다." },
      { x: 14, y: 16, sheet: "sage", facing: "left", opens: null, hidden: true, nameKo: "수행자", line: "장로님께 가려면 나를 쓰러뜨려야 한다!", trainerId: "tower-3c", requires: "tower-3b", sight: true, afterLine: "장로님께 가 보아라." },
      { x: 7, y: 4, sheet: "sage", facing: "down", opens: null, hidden: true, nameKo: "장로 리", line: "허허, 여기까지 올라온 젊은이로군. 마음이 곧으면 기둥이 흔들려도 쓰러지지 않는 법이지. 어디, 겨루어 보세!", trainerId: "tower-elder", requires: "tower-3c", afterLine: "좋은 승부였네. 그 곧은 마음을 잃지 말게나." },
    ],
    signs: [],
    items: { src: "", cells: [{ x: 5, y: 5, id: "sprout-3f-escape-rope", item: "escape-rope", qty: 1 }] },
    links: [
      { x: 10, y: 17, to: "sprout2", arrive: { x: 10, y: 15 }, name: "새싹탑 2층" },
      { x: 11, y: 17, to: "sprout2", arrive: { x: 11, y: 15 }, name: "새싹탑 2층" },
    ],
  },
  // 도라지 아카데미(원작 HGSS 교실 화면 256x160px, 가로 9px 안쪽부터 15칸 x 10칸). 선생님·학생은 그림 안에 있어 hidden 말 걸기 칸만 둔다. 칠판 앞에서 위를 보고 A 로 읽는다.
  academy: {
    kind: "academy",
    w: 15,
    h: 10,
    rows: [
      "###############",
      "###############",
      "###..........##",
      "#...###........",
      "..###.###....##",
      "..###.###....##",
      "..###.###......",
      "..###.###......",
      "#.............#",
      "#...mmm.......#",
    ],
    spawn: { x: 5, y: 8 },
    bg: { src: "/interiors/academy-hgss.png", x: 9, y: 0, w: 240, h: 160 },
    npcs: [
      { x: 3, y: 3, sheet: "nurse", facing: "right", opens: null, hidden: true, nameKo: "선생님", line: "여기는 도라지 아카데미란다. 포켓몬 트레이너로 나서기 전에 기본기부터 배우는 곳이지. 칠판의 내용도 읽어 보렴." },
      { x: 2, y: 7, sheet: "trainer", facing: "down", opens: null, hidden: true, nameKo: "여학생", line: "독 상태는 걸음을 옮길 때마다 체력이 깎인다고 하니, 해독제를 꼭 챙겨 다녀야 해." },
      { x: 6, y: 7, sheet: "trainer", facing: "up", opens: null, hidden: true, nameKo: "남학생", line: "마비 상태면 포켓몬이 못 움직일 때가 있어서 위험해. 시험에도 나온다고!" },
      { x: 7, y: 7, sheet: "trainer", facing: "up", opens: null, hidden: true, nameKo: "남학생", line: "나는 화상 치료제가 어떤 건지 겨우 외웠어. 상처약이랑 헷갈리지 마!" },
      { x: 12, y: 6, sheet: "trainer", facing: "right", opens: null, hidden: true, nameKo: "남학생", line: "쉬는 시간이라 음료수를 마시러 왔어. 냉장고에는 시원한 음료수가 가득하지만, 학교 거라서 마음대로 가져갈 수는 없어." },
    ],
    signs: [
      { x: 4, y: 1, text: "칠판: 【상태이상】 독·마비·화상은 약이나 센터에서 고친다. 잠듦과 얼음은 시간이 지나거나 맞으면 풀릴 수 있다." },
      { x: 5, y: 1, text: "칠판: 【도구】 상처약은 체력을, 상태 회복약은 상태이상을 고친다. 전투 중에도 가방에서 쓸 수 있으니 미리 챙겨 두자." },
      { x: 6, y: 1, text: "칠판: 【상성】 물은 불에 강하고, 불은 풀에 강하고, 풀은 물에 강하다. 이 세 가지를 먼저 외우자." },
      { x: 1, y: 2, text: "TV 에서 포켓몬 상성 퀴즈 방송이 나오고 있다. 정답은 \"풀은 불에 약하다\"였다." },
      { x: 2, y: 2, text: "TV 에서 포켓몬 상성 퀴즈 방송이 나오고 있다. 정답은 \"풀은 불에 약하다\"였다." },
      { x: 13, y: 2, text: "책장에는 포켓몬 도감과 교과서가 빼곡하다. 가볍게 훑어봐도 공부가 될 것 같다." },
      { x: 14, y: 2, text: "책장에는 포켓몬 도감과 교과서가 빼곡하다. 가볍게 훑어봐도 공부가 될 것 같다." },
      { x: 13, y: 4, text: "냉장고다. 시원한 음료수가 가득 들어 있다." },
      { x: 13, y: 5, text: "냉장고다. 시원한 음료수가 가득 들어 있다." },
    ],
  },
  // ---- 태초마을 실내 3곳(2026-12-18): 원작 HGSS 그림 배경. 연구소는 도감 상담, 주민 집은 1층 + 계단 2층(2채째는 좌우 반전). ----
  tcLab: {
    kind: "tcLab",
    w: 14,
    h: 14,
    rows: [
      "##############",
      "##############",
      "#########.####",
      "..............",
      "###.......###.",
      "###.......###.",
      "###.......###.",
      "..............",
      "####......####",
      "####......####",
      "####......####",
      "..............",
      "......mm......",
      "##############",
    ],
    spawn: { x: 6, y: 11 },
    bg: { src: "/interiors/tc-lab-hgss.png", x: 16, y: 16, w: 224, h: 224 },
    npcs: [
      { x: 4, y: 3, sheet: "guide", facing: "down", opens: null, action: "dexLab", nameKo: "도감 연구원", line: "어서 와. 여기는 포켓몬을 기록하는 연구소야. 네가 잡은 포켓몬의 기록을 한번 살펴볼까?" },
      { x: 10, y: 7, sheet: "lass", facing: "left", opens: null, nameKo: "연구소 조수", line: "연구원 선배는 컴퓨터 앞에서 도감 정리를 하고 있어. 말을 걸면 어디까지 채웠는지 알려 줄 거야." },
    ],
    signs: [],
  },
  tcHouse1: {
    kind: "tcHouse1",
    w: 11,
    h: 9,
    rows: [
      "###########",
      "###########",
      "######...U#",
      "...........",
      "..####.....",
      "..####.....",
      "...........",
      "...........",
      "....m......",
    ],
    spawn: { x: 4, y: 7 },
    bg: { src: "/interiors/tc-house-1f-hgss.png", x: 8, y: 0, w: 176, h: 144 },
    npcs: [{ x: 6, y: 4, sheet: "lass", facing: "down", opens: null, nameKo: "이웃 아주머니", line: "어서 와요. 모험 준비는 잘 했어요? 위층 침실도 구경하고 가요. 길을 나서기 전에 쉬어 가는 것도 좋아요." }],
    signs: [],
    links: [{ x: 9, y: 2, to: "tcHouse1Up", arrive: { x: 8, y: 2 }, name: "주민 집 2층" }],
  },
  tcHouse1Up: {
    kind: "tcHouse1Up",
    w: 11,
    h: 9,
    rows: [
      "###########",
      "###########",
      "#######..D#",
      ".....#.....",
      "...........",
      "...........",
      ".##........",
      ".##........",
      "###########",
    ],
    spawn: { x: 8, y: 3 },
    bg: { src: "/interiors/tc-house-2f-hgss.png", x: 8, y: 8, w: 176, h: 144 },
    npcs: [],
    signs: [],
    links: [{ x: 9, y: 2, to: "tcHouse1", arrive: { x: 8, y: 2 }, name: "주민 집 1층" }],
  },
  tcHouse2: {
    kind: "tcHouse2",
    w: 11,
    h: 9,
    rows: [
      "###########",
      "###########",
      "#U...######",
      "...........",
      ".....####..",
      ".....####..",
      "...........",
      "...........",
      "......m....",
    ],
    spawn: { x: 6, y: 7 },
    bg: { src: "/interiors/tc-house-1f-flip-hgss.png", x: 8, y: 0, w: 176, h: 144 },
    npcs: [{ x: 4, y: 4, sheet: "guide", facing: "down", opens: null, nameKo: "이웃 할아버지", line: "허허, 손님이 왔구먼. 이 마을은 조용해서 좋지. 하지만 마을 밖 풀숲에는 야생 포켓몬이 우글거리니 조심하게." }],
    signs: [],
    links: [{ x: 1, y: 2, to: "tcHouse2Up", arrive: { x: 2, y: 2 }, name: "두 번째 주민 집 2층" }],
  },
  tcHouse2Up: {
    kind: "tcHouse2Up",
    w: 11,
    h: 9,
    rows: [
      "###########",
      "###########",
      "#D..#######",
      ".....#.....",
      "...........",
      "...........",
      "........##.",
      "........##.",
      "###########",
    ],
    spawn: { x: 2, y: 3 },
    bg: { src: "/interiors/tc-house-2f-flip-hgss.png", x: 8, y: 8, w: 176, h: 144 },
    npcs: [],
    signs: [],
    links: [{ x: 1, y: 2, to: "tcHouse2", arrive: { x: 2, y: 2 }, name: "두 번째 주민 집 1층" }],
  },
  // 도라지 주민 집 둘(원작 그림이 없어 센터와 같은 방식으로 코드로 그린다)
  violetHouse1: {
    kind: "violetHouse1",
    w: 10,
    h: 8,
    rows: [
      "##########",
      "##########",
      "#BB.....P#",
      "#........#",
      "#..gg....#",
      "#..oo.o..#",
      "#P......P#",
      "####mm####",
    ],
    spawn: { x: 4, y: 6 },
    npcs: [
      { x: 6, y: 3, sheet: "youngster", facing: "down", opens: null, nameKo: "포켓몬 교환 소년", line: "나는 친구들과 포켓몬을 맞바꾸는 걸 좋아해. 너도 친구가 생기면 교환해 봐. 바꿔 온 포켓몬은 처음엔 말을 잘 안 들을 수도 있지만 곧 친해질 거야." },
    ],
    signs: [],
  },
  violetHouse2: {
    kind: "violetHouse2",
    w: 10,
    h: 8,
    rows: [
      "##########",
      "##########",
      "#PB....BP#",
      "#........#",
      "#.gg..S..#",
      "#.oo..S..#", // 장식 계단은 그림에서도 위아래 두 칸이다.
      "#........#",
      "####mm####",
    ],
    spawn: { x: 4, y: 6 },
    npcs: [
      { x: 3, y: 3, sheet: "guide", facing: "down", opens: null, nameKo: "할아버지", line: "새싹탑은 아주 오래전부터 있던 탑이란다. 가운데 기둥이 흔들리는 건 바람을 견디라고 일부러 그렇게 지은 거라지." },
      { x: 7, y: 5, sheet: "nurse", facing: "down", opens: null, nameKo: "할머니", line: "손주가 포켓몬 아카데미에 다니는데, 공부 얘기만 나오면 포켓몬 이야기를 한참 늘어놓는단다." },
    ],
    signs: [],
  },
  // 금빛 백화점 1층: 첫 구간에서는 1층 상점만 연다(원작 위층·옥상·자판기는 후속). 점원에게 말을 걸면 기존 상점 화면이 열린다.
  deptStore1: {
    kind: "deptStore1",
    w: 12,
    h: 9,
    rows: [
      "############",
      "############",
      "#sss....sss#",
      "#.........U#",
      "#..cccccc..#",
      "#..........#",
      "#sss....sss#",
      "#..........#",
      "#####mm#####",
    ],
    spawn: { x: 5, y: 7 },
    npcs: [{ x: 5, y: 3, sheet: "clerk", facing: "down", opens: "shop", nameKo: "점원" }],
    signs: [{ x: 1, y: 2, text: "금빛 백화점 안내 / 1층 안내와 상점 / 2층 트레이너 마켓 / 3층 진화·특별 코너 (계단은 오른쪽 벽)" }],
    links: [{ x: 10, y: 3, to: "deptStore2", arrive: { x: 9, y: 5 }, name: "금빛 백화점 2층" }],
  },
  deptStore2: {
    kind: "deptStore2",
    w: 12,
    h: 9,
    rows: [
      "############",
      "############",
      "#sss....sss#",
      "#.........U#",
      "#..cccccc..#",
      "#.........D#",
      "#sss....sss#",
      "#..........#",
      "############",
    ],
    spawn: { x: 9, y: 5 },
    npcs: [
      { x: 5, y: 3, sheet: "clerk", facing: "down", opens: "shop", nameKo: "점원" },
      { x: 2, y: 5, sheet: "youngster", facing: "right", opens: null, nameKo: "손님", line: "트레이너 마켓은 볼이랑 약이 한자리에 모여 있어서 좋아. 포켓몬 여행엔 이만한 곳이 없지." },
    ],
    signs: [{ x: 1, y: 2, text: "2층 트레이너 마켓 / 볼과 회복약이 한자리에" }],
    links: [
      { x: 10, y: 3, to: "deptStore3", arrive: { x: 9, y: 5 }, name: "금빛 백화점 3층" },
      { x: 10, y: 5, to: "deptStore1", arrive: { x: 9, y: 3 }, name: "금빛 백화점 1층" },
    ],
  },
  deptStore3: {
    kind: "deptStore3",
    w: 12,
    h: 9,
    rows: [
      "############",
      "############",
      "#sss....sss#",
      "#..........#",
      "#..cccccc..#",
      "#.........D#",
      "#sss....sss#",
      "#..........#",
      "############",
    ],
    spawn: { x: 9, y: 5 },
    npcs: [
      { x: 5, y: 3, sheet: "clerk", facing: "down", opens: "shop", nameKo: "점원" },
      { x: 6, y: 7, sheet: "guide", facing: "up", opens: null, nameKo: "단골 할아버지", line: "3층에는 진화에 쓰는 돌이 들어온다네. 오래 키운 녀석에게 선물하기 좋지." },
    ],
    signs: [{ x: 1, y: 2, text: "3층 진화·특별 코너 / 진화의 돌과 귀한 물건 / 위층은 아직 공사 중" }],
    links: [{ x: 10, y: 5, to: "deptStore2", arrive: { x: 9, y: 3 }, name: "금빛 백화점 2층" }],
  },
  // ---- 금빛 라디오타워 1~2층(2026-12-12, 자체 설계): 1층 안내 데스크, 2층 방송 스튜디오(대사 상호작용) ----
  radioTower1: {
    kind: "radioTower1",
    w: 12,
    h: 9,
    rows: [
      "############",
      "############",
      "#BB..TT..BB#",
      "#..........#",
      "#..cccccc..#",
      "#..........#",
      "#P........U#",
      "#..........#",
      "#####mm#####",
    ],
    spawn: { x: 5, y: 7 },
    npcs: [
      { x: 5, y: 3, sheet: "clerk", facing: "down", opens: null, nameKo: "안내 데스크 직원", line: "금빛 라디오타워에 어서 오세요. 방송 스튜디오는 2층입니다. 계단은 오른쪽 벽에 있어요." },
      { x: 3, y: 7, sheet: "youngster", facing: "right", opens: null, nameKo: "견학 온 아이", line: "여기서 말하면 목소리가 온 세상에 퍼진대! 나도 언젠가 방송에 나가 볼 거야." },
    ],
    signs: [
      { x: 1, y: 2, text: "라디오타워 층 안내 / 1층 안내 데스크 / 2층 방송 스튜디오" },
      { x: 5, y: 2, text: "수신 장치다. 화면에 주파수 숫자가 천천히 흘러간다." },
    ],
    links: [{ x: 10, y: 6, to: "radioTower2", arrive: { x: 9, y: 6 }, name: "금빛 라디오타워 2층" }],
  },
  radioTower2: {
    kind: "radioTower2",
    w: 12,
    h: 9,
    rows: [
      "############",
      "############",
      "#TT.o..o.TT#",
      "#..........#",
      "#.gg.gg.gg.#",
      "#..........#",
      "#P........D#",
      "#..........#",
      "############",
    ],
    spawn: { x: 9, y: 6 },
    npcs: [
      { x: 5, y: 3, sheet: "youngster", facing: "down", opens: null, nameKo: "DJ 마루", line: "지금은 ON AIR! 오늘의 한마디는 '걸음마다 새 길이 열린다'. 트레이너 여러분, 오늘도 안전하게 걸으세요!" },
      { x: 9, y: 5, sheet: "sage", facing: "left", opens: null, nameKo: "방송 작가", line: "방송 대본을 쓰다 보면 하루가 훌쩍 가지. 청취자 사연이 제일 큰 힘이야." },
    ],
    signs: [
      { x: 1, y: 2, text: "믹싱 콘솔이다. 'ON AIR' 램프가 붉게 켜져 있다." },
      { x: 10, y: 2, text: "송출 장치다. 이 방의 목소리가 안테나를 타고 멀리 퍼진다." },
    ],
    links: [{ x: 10, y: 6, to: "radioTower1", arrive: { x: 9, y: 6 }, name: "금빛 라디오타워 1층" }],
  },
  // ---- 금빛 자기부상열차 역(2026-12-12, 자체 설계): 역 홀(매표 창구) → 승강장(열차 차체). 이어진 노선(목적지)이 아직 없어 열차는 운행하지 않는다. ----
  stationHall: {
    kind: "stationHall",
    w: 12,
    h: 9,
    rows: [
      "############",
      "############",
      "#P........P#",
      "#..........#",
      "#..cccccc..#",
      "#..........#",
      "#o........U#",
      "#..........#",
      "#####mm#####",
    ],
    spawn: { x: 5, y: 7 },
    npcs: [
      { x: 5, y: 3, sheet: "clerk", facing: "down", opens: null, nameKo: "매표 직원", line: "자기부상열차 역입니다. 이어질 노선이 아직 정해지지 않아 승차권은 발매하지 않아요. 승강장은 구경하셔도 됩니다." },
      { x: 3, y: 5, sheet: "guide", facing: "down", opens: null, nameKo: "역 이용객", line: "열차가 다니는 날을 기다리고 있지. 오래 걸려도 괜찮아, 기다리는 것도 여행이니까." },
    ],
    signs: [{ x: 1, y: 6, text: "대합실 의자다. 잠시 앉아 쉬어 가는 사람이 많다." }],
    links: [{ x: 10, y: 6, to: "stationPlatform", arrive: { x: 9, y: 6 }, name: "금빛 역 승강장" }],
  },
  stationPlatform: {
    kind: "stationPlatform",
    w: 12,
    h: 9,
    rows: [
      "############",
      "############",
      "#rrrrrrrrrr#",
      "#rrrrrrrrrr#",
      "#..........#",
      "#..........#",
      "#o........D#",
      "#..........#",
      "############",
    ],
    spawn: { x: 9, y: 6 },
    npcs: [{ x: 5, y: 5, sheet: "guide", facing: "up", opens: null, nameKo: "승강장 안내원", line: "이 열차는 노선이 이어지면 운행을 시작합니다. 지금은 점검 대기 중이라 문이 열리지 않아요." }],
    signs: [
      { x: 4, y: 3, text: "자기부상열차 차량이다. 문은 닫혀 있고 운행 표시등은 꺼져 있다." },
      { x: 8, y: 3, text: "행선지 표시판: 노선 미정" },
      { x: 1, y: 6, text: "승강장 의자다." },
    ],
    links: [{ x: 10, y: 6, to: "stationHall", arrive: { x: 9, y: 6 }, name: "금빛 자기부상열차 역" }],
  },
  // 북쪽 매트는 35번도로, 남쪽 매트는 금빛시티. 중앙 세 열을 비워 양방향으로 통과한다.
  gateNorth: {
    kind: "gateNorth",
    w: 10,
    h: 8,
    rows: [
      "##########",
      "####mmm###",
      "#P......P#",
      "#........#",
      "#ccc....B#",
      "#........#",
      "#P......P#",
      "####mmm###",
    ],
    spawn: { x: 5, y: 6 },
    npcs: [{ x: 2, y: 3, sheet: "guide", facing: "down", opens: null, nameKo: "문지기", line: "북쪽이 35번도로야. 서쪽 연못을 끼고 걸으면 풀숲에 들어가지 않아도 한 바퀴 돌 수 있지." }],
    signs: [{ x: 8, y: 4, text: "금빛 북문 안내  ↑ 35번도로  ↓ 금빛시티" }],
  },
  // ---- 금빛 지하통로(2026-12-12, 자체 설계): 서쪽·동쪽 입구가 각자 한 토막을 가진다. 가운데 계단(U)으로 반대 토막으로 걸어갈 수 있고, 매트로 나가면 그 토막 쪽 입구 앞에 선다(exitTo). ----
  undergroundW: {
    kind: "undergroundW",
    w: 16,
    h: 7,
    rows: [
      "################",
      "################",
      "#ss..........ss#",
      "#..............#",
      "#..cccc.......U#",
      "#..............#",
      "###mm###########",
    ],
    spawn: { x: 3, y: 5 },
    exitTo: "goldenrod-underground-w",
    npcs: [{ x: 4, y: 3, sheet: "clerk", facing: "down", opens: "shop", nameKo: "지하 상점 점원" }],
    signs: [{ x: 1, y: 2, text: "금빛 지하통로 / 서쪽 입구 ↔ 동쪽 입구. 지하 상점가가 이어진다." }],
    links: [{ x: 14, y: 4, to: "undergroundE", arrive: { x: 2, y: 4 }, name: "금빛 지하통로 동쪽" }],
  },
  undergroundE: {
    kind: "undergroundE",
    w: 16,
    h: 7,
    rows: [
      "################",
      "################",
      "#ss..........ss#",
      "#..............#",
      "#U.......cccc..#",
      "#..............#",
      "###########mm###",
    ],
    spawn: { x: 11, y: 5 },
    exitTo: "goldenrod-underground-e",
    npcs: [{ x: 10, y: 3, sheet: "clerk", facing: "down", opens: "shop", nameKo: "지하 상점 점원" }],
    signs: [{ x: 14, y: 2, text: "금빛 지하통로 / 동쪽 입구 ↔ 서쪽 입구. 지상으로 나가려면 아래 매트로." }],
    links: [{ x: 1, y: 4, to: "undergroundW", arrive: { x: 13, y: 4 }, name: "금빛 지하통로 서쪽" }],
  },
  // ---- 금빛 체육관(2026-12-12, 자체 설계, 관장 휘트니·노말 타입): 15칸 높이 홀. 큰 공 방석 벽이 번갈아 터진 길(왼쪽→오른쪽→왼쪽)을 지그재그로 올라간다. ----
  // 도전 순서: 입구 쪽 소녀(왼쪽 터진 길목) → 가운데 미녀(오른쪽 터진 길목) → 맨 위 관장.
  gymGoldenrod: {
    kind: "gymGoldenrod",
    w: 12,
    h: 15,
    rows: [
      "WWWWWWWWWWWW",
      "WggggLLggggW",
      "WggggLLggggW",
      "WggbbbbbbbbW",
      "WggggggggggW",
      "WggggggggggW",
      "WggggggggggW",
      "WbbbbbbbbggW",
      "WggggggggggW",
      "WggggggggggW",
      "WggggggggggW",
      "WggbbbbbbbbW",
      "WggggggggggW",
      "WQggggggggQW",
      "WWWWWmmWWWWW",
    ],
    spawn: { x: 5, y: 13 },
    npcs: [
      { x: 5, y: 1, sheet: "whitney", facing: "down", opens: null, nameKo: "관장 휘트니", line: "나는 금빛 체육관 관장 휘트니! 귀엽다고 얕보면 큰코다쳐. 우리 애들, 진짜 세다니까!", trainerId: "gold-gym-leader", requires: "gold-gym-2", afterLine: "플레인배지는 이미 줬잖아. 다음에 만날 땐 더 세져서 와!" },
      { x: 4, y: 12, sheet: "lass", facing: "left", opens: null, nameKo: "소녀 유나", line: "휘트니 님한테 가려면 나부터 이겨야 해!", trainerId: "gold-gym-1", sight: true, afterLine: "아앙, 졌다... 휘트니 님은 나보다 훨씬 세." },
      { x: 7, y: 8, sheet: "beauty", facing: "right", opens: null, nameKo: "미녀 세라", line: "귀여움은 강함이야. 그걸 보여 줄게!", trainerId: "gold-gym-2", requires: "gold-gym-1", sight: true, afterLine: "졌네... 휘트니 님은 더 강하니까 조심해." },
      { x: 8, y: 12, sheet: "guide", facing: "down", opens: null, nameKo: "안내원", line: "도전자인가? 이 체육관 관장 휘트니는 노말 타입을 쓴다. 격투 타입 기술이 잘 먹힌다!" },
    ],
    signs: [
      { x: 1, y: 13, text: "금빛 체육관 / 관장: 휘트니" },
      { x: 10, y: 13, text: "금빛 체육관 / 관장: 휘트니" },
    ],
  },
  // 석영고원 포켓몬리그 로비(원작 HGSS 화면 336x346px 중 위 6px 를 뺀 336x336 = 21x21칸). 왼쪽 카운터 = 센터(간호사), 오른쪽 = 상점(점원), 아래 매트 = 바깥(석영고원). 맨 위 가운데 문 (10,2) 은 사천왕 일목의 방으로 이어진다.
  leagueLobby: {
    kind: "leagueLobby",
    w: 21,
    h: 21,
    rows: [
      "#####################",
      "#####################",
      "##########.##########",
      ".#..#..#.....#..#..#.",
      ".....................",
      "#########...#########",
      "#########...#########",
      "#########...#########",
      "######.#.....########",
      "######.........######",
      "######.........######",
      ".....................", // 소파 아래 통로. 난간 바로 뒤로 서쪽 계단과 중앙 계단을 잇는다.
      "..#######...#########",
      "..#######...#########",
      "..#######...######...",
      "..#######...######...",
      "..#ccccc.....##cc#...", // 왼쪽 두 줄은 내부 계단, 오른쪽 세 줄은 점포 옆의 바닥.
      "..#..................",
      "..#..................",
      "..................###", // 미연결 에스컬레이터(우하단)와 계단 옆 난간은 통과하지 않는다.
      "#.........m.......###",
    ],
    spawn: { x: 10, y: 19 },
    bg: { src: "/interiors/league-lobby-hgss.png", x: 0, y: 6, w: 336, h: 336 },
    npcs: [
      { x: 5, y: 15, sheet: "nurse", facing: "down", opens: "center", nameKo: "간호사" },
      { x: 15, y: 15, sheet: "clerk", facing: "down", opens: "shop", nameKo: "점원" },
    ],
    // 문 양옆 (9,2)·(11,2) 벽의 기록판 = 명예의 전당 목록(최근 우승자·파티, 누구나 본다)
    signs: [9, 11].map((x) => ({ x, y: 2, text: "명예의 전당 기록판이다.", opens: "hallBoard" as const })),
    // 맨 위 가운데 문 (10,2) = 사천왕 일목의 방(도전 시작, 서버가 연전을 기록한다)
    links: [{ x: 10, y: 2, to: "leagueWill", arrive: { x: 7, y: 19 }, name: "사천왕 일목의 방" }],
  },
  // 포켓몬리그 첫째 방: 사천왕 일목(에스퍼). 원작 HGSS 그림(251x371) 중 (2,6)부터 240x336 = 15x21칸. 아래 D = 로비로, 위 U = 이기면 열리는 독수의 방 문.
  leagueWill: {
    kind: "leagueWill",
    w: 15,
    h: 21,
    rows: [
      "###############",
      "###############",
      "###############",
      "######UUU######",
      "######...######",
      "###.........###",
      "###.........###",
      "######...######",
      "######...######",
      "###.........###",
      "###.........###",
      "###.........###",
      "###.........###",
      "###.........###",
      "######...######",
      "######...######",
      "######...######",
      "#######.#######",
      "#######.#######",
      "######...######",
      "####DDDDDDDD###",
    ],
    spawn: { x: 7, y: 19 },
    bg: { src: "/interiors/Will_Room_HGSS.png", x: 2, y: 6, w: 240, h: 336 },
    npcs: [
      { x: 7, y: 11, sheet: "will", facing: "down", opens: null, nameKo: "사천왕 일목", line: "나는 포켓몬리그 사천왕 일목. 에스퍼의 힘으로 너의 앞날을 읽었다. 여기서 쓰러질 운명이야!", trainerId: "league-will", afterLine: "…내 예지가 틀렸군. 다음 방으로 가라, 독수가 기다린다." },
    ],
    links: [
      { x: 4, y: 20, to: "leagueLobby", arrive: { x: 10, y: 3 }, name: "포켓몬리그 로비" },
      { x: 5, y: 20, to: "leagueLobby", arrive: { x: 10, y: 3 }, name: "포켓몬리그 로비" },
      { x: 6, y: 20, to: "leagueLobby", arrive: { x: 10, y: 3 }, name: "포켓몬리그 로비" },
      { x: 7, y: 20, to: "leagueLobby", arrive: { x: 10, y: 3 }, name: "포켓몬리그 로비" },
      { x: 8, y: 20, to: "leagueLobby", arrive: { x: 10, y: 3 }, name: "포켓몬리그 로비" },
      { x: 9, y: 20, to: "leagueLobby", arrive: { x: 10, y: 3 }, name: "포켓몬리그 로비" },
      { x: 10, y: 20, to: "leagueLobby", arrive: { x: 10, y: 3 }, name: "포켓몬리그 로비" },
      { x: 11, y: 20, to: "leagueLobby", arrive: { x: 10, y: 3 }, name: "포켓몬리그 로비" },
      { x: 6, y: 3, to: "leagueKoga", arrive: { x: 10, y: 22 }, name: "사천왕 독수의 방", requires: "league-will" },
      { x: 7, y: 3, to: "leagueKoga", arrive: { x: 10, y: 22 }, name: "사천왕 독수의 방", requires: "league-will" },
      { x: 8, y: 3, to: "leagueKoga", arrive: { x: 10, y: 22 }, name: "사천왕 독수의 방", requires: "league-will" },
    ],
  },
  // 포켓몬리그 둘째 방: 사천왕 독수(독). 원작 HGSS 그림(321x410) 중 (1,5)부터 304x384 = 19x24칸(독수는 그림 속에 있다).
  leagueKoga: {
    kind: "leagueKoga",
    w: 19,
    h: 24,
    rows: [
      "###################",
      "###################",
      "###################",
      "###################",
      "###################",
      "###################",
      "#########UUU#######",
      "#########...#######",
      "#########...#######",
      "#########...#######",
      "#########...#######",
      "#########...#######",
      "#####..........####",
      "#####..........####",
      "#####..........####",
      "#####..........####",
      "#####..........####",
      "#####..........####",
      "#########..########", // 돌바닥 아래는 허공이다. 문 사이 두 칸만 연결한다.
      "#########..########",
      "#########..########",
      "#########..########",
      "########.....######",
      "########DDDDD######",
    ],
    spawn: { x: 10, y: 22 },
    bg: { src: "/interiors/Koga_Room_HGSS.png", x: 1, y: 5, w: 304, h: 384 },
    npcs: [
      { x: 10, y: 14, sheet: "koga", facing: "down", opens: null, nameKo: "사천왕 독수", line: "닌자의 독은 소리 없이 퍼진다. 쉬엄쉬엄 걸어온 것을 후회하게 해 주지!", trainerId: "league-koga", requires: "league-will", afterLine: "허허, 졌구나… 다음 방의 시바는 몸으로 부딪치는 사내다.", hidden: true },
    ],
    links: [
      { x: 8, y: 23, to: "leagueWill", arrive: { x: 7, y: 4 }, name: "사천왕 일목의 방" },
      { x: 9, y: 23, to: "leagueWill", arrive: { x: 7, y: 4 }, name: "사천왕 일목의 방" },
      { x: 10, y: 23, to: "leagueWill", arrive: { x: 7, y: 4 }, name: "사천왕 일목의 방" },
      { x: 11, y: 23, to: "leagueWill", arrive: { x: 7, y: 4 }, name: "사천왕 일목의 방" },
      { x: 12, y: 23, to: "leagueWill", arrive: { x: 7, y: 4 }, name: "사천왕 일목의 방" },
      { x: 9, y: 6, to: "leagueBruno", arrive: { x: 10, y: 20 }, name: "사천왕 시바의 방", requires: "league-koga" },
      { x: 10, y: 6, to: "leagueBruno", arrive: { x: 10, y: 20 }, name: "사천왕 시바의 방", requires: "league-koga" },
      { x: 11, y: 6, to: "leagueBruno", arrive: { x: 10, y: 20 }, name: "사천왕 시바의 방", requires: "league-koga" },
    ],
  },
  // 포켓몬리그 셋째 방: 사천왕 시바(격투). 원작 HGSS 그림(367x358) 중 (3,5)부터 352x352 = 22x22칸(시바는 그림 속에 있다).
  leagueBruno: {
    kind: "leagueBruno",
    w: 22,
    h: 22,
    rows: [
      "######################",
      "######################",
      "######################",
      "######################",
      "######################",
      "##########UU##########",
      "######..........######",
      "##########..##########", // 금색 난간과 용암 절벽 사이로 중앙 다리만 이어진다.
      "##########..##########",
      "##########..##########",
      "######..........######",
      "######..........######",
      "#######....#...#######",
      "#######........#######",
      "##########..##########",
      "##########..##########",
      "##########..##########",
      "##########..##########",
      "##########..##########",
      "##########..##########",
      "##########..##########",
      "######DDDDDDDDDD######",
    ],
    spawn: { x: 10, y: 20 },
    bg: { src: "/interiors/Bruno_Room_HGSS.png", x: 3, y: 5, w: 352, h: 352 },
    npcs: [
      { x: 10, y: 12, sheet: "bruno", facing: "down", opens: null, nameKo: "사천왕 시바", line: "나와 내 포켓몬은 단련으로 여기까지 왔다. 너의 의지, 주먹으로 확인해 보겠다!", trainerId: "league-bruno", requires: "league-koga", afterLine: "훌륭한 투지다. 다음은 카렌, 마음을 꿰뚫어 보는 상대다.", hidden: true },
    ],
    links: [
      { x: 6, y: 21, to: "leagueKoga", arrive: { x: 10, y: 7 }, name: "사천왕 독수의 방" },
      { x: 7, y: 21, to: "leagueKoga", arrive: { x: 10, y: 7 }, name: "사천왕 독수의 방" },
      { x: 8, y: 21, to: "leagueKoga", arrive: { x: 10, y: 7 }, name: "사천왕 독수의 방" },
      { x: 9, y: 21, to: "leagueKoga", arrive: { x: 10, y: 7 }, name: "사천왕 독수의 방" },
      { x: 10, y: 21, to: "leagueKoga", arrive: { x: 10, y: 7 }, name: "사천왕 독수의 방" },
      { x: 11, y: 21, to: "leagueKoga", arrive: { x: 10, y: 7 }, name: "사천왕 독수의 방" },
      { x: 12, y: 21, to: "leagueKoga", arrive: { x: 10, y: 7 }, name: "사천왕 독수의 방" },
      { x: 13, y: 21, to: "leagueKoga", arrive: { x: 10, y: 7 }, name: "사천왕 독수의 방" },
      { x: 14, y: 21, to: "leagueKoga", arrive: { x: 10, y: 7 }, name: "사천왕 독수의 방" },
      { x: 15, y: 21, to: "leagueKoga", arrive: { x: 10, y: 7 }, name: "사천왕 독수의 방" },
      { x: 10, y: 5, to: "leagueKaren", arrive: { x: 8, y: 19 }, name: "사천왕 카렌의 방", requires: "league-bruno" },
      { x: 11, y: 5, to: "leagueKaren", arrive: { x: 8, y: 19 }, name: "사천왕 카렌의 방", requires: "league-bruno" },
    ],
  },
  // 포켓몬리그 넷째 방: 사천왕 카렌(악). 원작 HGSS 그림(298x354) 중 (1,5)부터 288x336 = 18x21칸(카렌은 그림 속에 있다).
  leagueKaren: {
    kind: "leagueKaren",
    w: 18,
    h: 21,
    rows: [
      "##################",
      "##################",
      "##################",
      "##################",
      "########UU########",
      "####..........####",
      "####..........####",
      "########..########",
      "########..########",
      "#####........#####", // 오른쪽 장막과 허공을 제외한 중앙 단상.
      "#####........#####",
      "#####....#...#####",
      "#####........#####",
      "#####........#####",
      "########..########",
      "########..########",
      "########..########",
      "########..########",
      "########..########",
      "########..########",
      "#####DDDDDDDDD####",
    ],
    spawn: { x: 8, y: 19 },
    bg: { src: "/interiors/Karen_Room_HGSS.png", x: 1, y: 5, w: 288, h: 336 },
    npcs: [
      { x: 8, y: 11, sheet: "karen", facing: "down", opens: null, nameKo: "사천왕 카렌", line: "강한 포켓몬, 약한 포켓몬… 그런 건 사람이 멋대로 정한 것. 진짜 강한 트레이너는 좋아하는 포켓몬으로 이기는 법이지.", trainerId: "league-karen", requires: "league-bruno", afterLine: "후후, 마음에 드는 싸움이었어. 이제 챔피언만 남았다.", hidden: true },
    ],
    links: [
      { x: 5, y: 20, to: "leagueBruno", arrive: { x: 10, y: 6 }, name: "사천왕 시바의 방" },
      { x: 6, y: 20, to: "leagueBruno", arrive: { x: 10, y: 6 }, name: "사천왕 시바의 방" },
      { x: 7, y: 20, to: "leagueBruno", arrive: { x: 10, y: 6 }, name: "사천왕 시바의 방" },
      { x: 8, y: 20, to: "leagueBruno", arrive: { x: 10, y: 6 }, name: "사천왕 시바의 방" },
      { x: 9, y: 20, to: "leagueBruno", arrive: { x: 10, y: 6 }, name: "사천왕 시바의 방" },
      { x: 10, y: 20, to: "leagueBruno", arrive: { x: 10, y: 6 }, name: "사천왕 시바의 방" },
      { x: 11, y: 20, to: "leagueBruno", arrive: { x: 10, y: 6 }, name: "사천왕 시바의 방" },
      { x: 12, y: 20, to: "leagueBruno", arrive: { x: 10, y: 6 }, name: "사천왕 시바의 방" },
      { x: 13, y: 20, to: "leagueBruno", arrive: { x: 10, y: 6 }, name: "사천왕 시바의 방" },
      { x: 8, y: 4, to: "leagueChampion", arrive: { x: 11, y: 26 }, name: "챔피언 목호의 방", requires: "league-karen" },
      { x: 9, y: 4, to: "leagueChampion", arrive: { x: 11, y: 26 }, name: "챔피언 목호의 방", requires: "league-karen" },
    ],
  },
  // 포켓몬리그 챔피언의 방: 챔피언 목호(드래곤). 원작 HGSS 그림(385x462) 중 (9,5)부터 368x448 = 23x28칸(목호는 그림 속에 있다). 맨 위 문은 전당 자리라 막고 안내만 한다(4단계에서 연다).
  leagueChampion: {
    kind: "leagueChampion",
    w: 23,
    h: 28,
    rows: [
      "#######################",
      "#######################",
      "#######################",
      "#######################",
      "#######################",
      "#######################",
      "#######################",
      "########.......########",
      "######.#.......#.######",
      "######.#.......#.######",
      "######.#.......#.######",
      "######.#.......#.######",
      "######.###...###.######",
      "######.###...###.######",
      "######.###...###.######",
      "######...........######",
      "######...........######",
      "######..#.....#..######",
      "######..#.....#..######",
      "######...........######",
      "######...........######",
      "######..#.....#..######",
      "######..#.....#..######",
      "######...........######",
      "######....#.#....######",
      "###########.###########",
      "######...........######",
      "######DDDDDDDDDDDD#####",
    ],
    spawn: { x: 11, y: 26 },
    bg: { src: "/interiors/Champion_Room_HGSS.png", x: 9, y: 5, w: 368, h: 448 },
    npcs: [
      { x: 11, y: 9, sheet: "lance", facing: "down", opens: null, nameKo: "챔피언 목호", line: "여기까지 올라온 트레이너는 오랜만이군. 나는 드래곤 포켓몬을 이끄는 챔피언 목호! 전력으로 상대하겠다!", trainerId: "league-lance", requires: "league-karen", afterLine: "훌륭하다. 너야말로 새로운 챔피언의 자격이 있다. 저 문 너머가 전당이다.", hidden: true },
    ],
    // 전당 문: 챔피언 목호를 이기면 열려 전당 장면(파티 기록)이 된다. 장면이 끝나면 로비 문 앞으로 돌아간다.
    signs: [10, 11, 12].map((x) => ({ x, y: 6, text: "전당으로 이어지는 문이다. 챔피언을 이겨야 열린다.", opens: "hallOfFame" as const, requires: "league-lance" })),
    links: [
      { x: 6, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 7, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 8, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 9, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 10, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 11, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 12, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 13, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 14, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 15, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 16, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
      { x: 17, y: 27, to: "leagueKaren", arrive: { x: 8, y: 5 }, name: "사천왕 카렌의 방" },
    ],
  },
};

/** 건물 이름(지도의 door 줄)으로 들어갈 수 있는 실내를 정한다. 아직 실내가 없는 건물은 null. */
export function interiorKindOfDoor(name: string, interior?: string): InteriorKind | null {
  // 도라지시티 건물은 문의 실내 id 로 먼저 가른다(주민 집 둘은 이름이 같다).
  if (interior === "jh-town-tower") return "sprout1";
  if (interior === "jh-town-academy") return "academy";
  if (interior === "jh-town-house-1") return "violetHouse1";
  if (interior === "jh-town-house-2") return "violetHouse2";
  if (interior === "goldenrod-dept-1f") return "deptStore1";
  if (interior === "goldenrod-radio-tower") return "radioTower1";
  if (interior === "goldenrod-station") return "stationHall";
  if (interior === "goldenrod-gate-north") return "gateNorth";
  if (interior === "goldenrod-underground-w") return "undergroundW";
  if (interior === "goldenrod-underground-e") return "undergroundE";
  if (interior === "league-lobby") return "leagueLobby"; // 이름에 "센터"가 있어도 일반 센터(center)가 아니다
  if (interior === "goldenrod-devroom") return "devRoom";
  if (interior === "tc-town-house-1") return "tcHouse1";
  if (interior === "tc-town-house-2") return "tcHouse2";
  if (interior === "tc-town-lab") return "tcLab";
  if (interior === "goldenrod-gym") return "gymGoldenrod"; // 이름에 "체육관"이 있어도 태초 체육관(gym)이 아니다
  if (name.includes("새싹탑")) return "sprout1";
  if (name.includes("아카데미")) return "academy";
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
  if (isLeagueRoom(kind)) return "D"; // 돌아가는 문(걸어 닿아야 한다). 앞으로 가는 문 U 는 이기기 전엔 막혀 있다.
  if (STAIR_KINDS.has(kind)) return "mUD";
  return kind === "alphHall" ? "mU" : kind === "alphEntrance" ? "mD" : kind === "alphHidden" ? "mH" : isTowerKind(kind) ? "mU" : "m";
}

/** 종류마다 걸을 수 있는 칸 글자(나머지는 막힘). */
function walkChars(kind: InteriorKind): string {
  if (isLeagueRoom(kind)) return ".UD";
  if (kind === "gym") return "gsDm";
  if (kind === "gymViolet") return "wLm";
  if (kind === "gymGoldenrod") return "gLm";
  if (kind === "alphLab" || kind === "devRoom") return ".mr";
  if (kind === "alphHall") return ".mU";
  if (kind === "alphEntrance") return ".mD";
  if (kind === "alphHidden") return ".mH";
  if (isTowerKind(kind)) return ".mU";
  if (STAIR_KINDS.has(kind)) return ".mUD";
  return ".m";
}

/** 걷기 판정용 충돌 격자: 벽·카운터·화분·기계·진열대·NPC 칸은 막힘('#'), 나머지는 걸을 수 있다('.'). */
export function interiorCollision(def: InteriorDef): string[] {
  return def.rows.map((row, y) =>
    row
      .split("")
      .map((c, x) => (walkChars(def.kind).includes(c) && !def.npcs.some((n) => n.x === x && n.y === y) && !def.links?.some((l) => l.requires && l.x === x && l.y === y) ? "." : "#"))
      .join(""),
  );
}

/**
 * 상태를 반영한 충돌 격자(알프 숨은 아이템 방): 숨은 방이 열렸으면 퍼즐 방 벽 글씨 칸이 걸을 수 있고(입구), 이미 주운 몬스터볼 칸(items.cells 번호)은 걸을 수 있다.
 * 그 밖에는 interiorCollision 과 같다.
 */
export function interiorCollisionNow(def: InteriorDef, state: { wallOpen?: boolean; pickedItems?: readonly number[]; defeated?: readonly string[] }): string[] {
  const col = interiorCollision(def).map((r) => r.split(""));
  // 포켓몬리그 방 문: 앞 방 트레이너를 이겼으면 문 칸이 열린다(서버가 연전 진행을 기억하고 GET /trainers 가 defeated 로 알려 준다)
  for (const l of def.links ?? []) if (l.requires && state.defeated?.includes(l.requires)) col[l.y]![l.x] = ".";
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
