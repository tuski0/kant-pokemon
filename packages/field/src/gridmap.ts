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
//   building: routeGate 8,4        통과형 게이트: 가운데 통로는 걸을 수 있고 door 줄 없이 connect 로 연결한다.
//   door: 8,9 -> plaza-center 센터   건물 문 칸 -> 실내 지도 id, 이름(실내는 아직 없음). 건물마다 하나씩 모두 적는다
//   connect: down 11-11 -> tc-1 +0   끊김 없는 연결: 이 지도의 한 면(up/down/left/right)의 칸 범위(위·아래 면은 x, 왼쪽·오른쪽 면은 y)가
//                                  다른 지도의 맞은편 면에 그대로 이어 붙는다. 마지막 수는 오프셋: 상대 지도의 같은 축 좌표 = 내 좌표 + 오프셋.
//                                  양쪽 지도에 서로 짝(반대 방향, 오프셋 부호 반대, 같은 칸 범위)을 적는다. 연결 범위의 가장자리 칸은 걸을 수 있어야 하고
//                                  양쪽이 이어 걸을 수 있어야 한다. 연결 밖 가장자리 칸은 막혀 있어야 한다(나무·절벽·물·울타리·바위 등).
//   exit: 10,29-11,29 -> tc-1 @10,1 입구 풀숲   (순간 이동) 가장자리 칸 범위 -> 다른 지도 id, 도착 칸. 건물 문·동굴처럼 이동이 필요한 곳에만 쓴다
//   exit: 0,12-0,13 -> pending 숲   아직 없는 지도(준비 중). 연결 대신 울타리+표지판으로 막는 것을 권장
//   warp: 57,6 -> jh-r35 16,28 up via gateNorth   북문 실내를 걸어서 건넌 뒤 도착한다.
//   warp: 90,5 -> tc-cave-1 7,42 up   (순간 이동) 이 지도의 칸(x,y)에 걸어 들어가 도착하면 다른 지도 id 의 칸으로 옮겨 선다(화면은 잠깐 어두워졌다 밝아짐).
//                                  마지막 낱말은 도착 뒤 바라보는 방향(선택, 기본 up). 워프 칸은 걸을 수 있는 칸이어야 하고(가장자리여도 된다),
//                                  도착 칸은 대상 지도 안의 걸을 수 있는 칸이며 워프 칸이 아니어야 한다.
//                                  워프로만 이어진 지도 덩어리는 월드에서 본 월드 오른쪽에 따로 놓인다(layoutAll).
//   hole: 20,9 -> champion-road-2 23,4   구멍(챔피언로드 3F 등): warp 와 같은 규칙(도착 칸 위 방향 down 고정)이지만 밟으면 떨어지는 연출(느린 페이드)로 아래층 칸에 내려선다. 한 방향이라 되돌아오는 워프는 필요 없다.
//   sign: 22,7 안내 글            글자 S 칸에 붙는 표지판 글(짧게)
//   surf: yes                     (선택) 파도타기로 건너는 바다 지도. 이 지도의 검증(도달 가능성·연결 칸)은 물 칸('~')도 걸을 수 있는 칸으로 본다.
//                                  물 가장자리 칸을 connect 로 잇는 것도 이 지시어가 있을 때만 허용된다(가장자리의 물은 연결이 아니어도 된다 - 앱이 막는다).
//   weather: snow|rain-cycle|fog (선택) 지역 고정 날씨(보기만, 전투·출현에는 영향 없음). snow=눈, rain-cycle=실제 20분 중 6분 비(서버 시각 기준, 모두 같게), fog=옅은 안개. 동굴·안쪽 지도(indoor)에는 안 그린다.
//   world: 140,60                (선택) 월드 배치(layoutAll)에서 이 지도가 든 덩어리의 왼쪽 위를 월드 (140,60) 칸에 고정한다. 나머지 덩어리의 자리는 그대로다(기존 좌표 보존용).
//                                  다른 지도와 겹치면 layoutAll 이 오류로 알린다. 덩어리(연결로 이어진 지도들) 안의 한 지도에만 적는다.
//   orderlink: jh-5-up          (선택, 여러 줄 가능) 월드 배치(layoutAll)가 덩어리를 발견하는 순서에서만 이 지도가 그 지도와 이웃인 것처럼 본다(실제 연결 아님).
//                                  워프를 바꿔도 이미 저장된 월드 좌표(다른 지도 자리)가 밀리지 않게 예전 발견 순서를 지킬 때만 쓴다.
//   indoor: yes                  (선택) 동굴·지하층 같은 안쪽 지도. 타운맵은 이 지도에 있을 때 입구가 있는 바깥 지도를 보여 준다(maplinks.ts).
//   trainer: 12,34 down jh-r32-1 youngster 낚시꾼 | 대사 | 이긴 뒤 대사   필드 트레이너(x,y, 보는 방향, 서버 트레이너 id, /field/npc-<시트>.png, 이름 | 싸우기 전 대사 | 이긴 뒤 대사). 걸을 수 있는 땅 칸이어야 하고
//                                   시트 이름 뒤에 talk-only 를 적으면 말을 걸 때만 싸운다(기본은 보는 방향 4칸 내 자동 도전). 팀은 서버 trainers.ts 가 정한다.
//   legendary: 29,22 articuno 144 50   전설 포켓몬이 선 칸(x,y), 식별자, 종 번호, 레벨. 걸을 수 있는 땅 칸이어야 한다. 앱이 그 칸에 그림을 그리고 막으며 바라보고 A 로 전투를 건다(서버가 확인). 여러 줄 가능.
//   tree: 90,7                    풀베기 나무(작은 나무)가 서는 칸. 걸을 수 있는 땅 글자여야 한다. 충돌 격자는 바꾸지 않고(앱이 동적으로 막고 베면 사라진다),
//                                  연결·출입구 도달 검사는 이 칸을 지나갈 수 있는 칸으로 본다. 여러 줄 가능.
//   rock: 31,24                   바위깨기로 부수는 작은 바위가 서는 칸. 걸을 수 있는 땅 글자여야 한다. tree 와 같게 충돌 격자는 바꾸지 않고(앱이 동적으로 막고
//                                  부수면 사라진다) 연결·출입구 도달 검사는 이 칸을 지나갈 수 있는 칸으로 본다. 여러 줄 가능.
//   boulder: 31,24                괴력으로 밀어 길을 여는 큰 바위가 서는 칸(지도 좌표). 걸을 수 있는 땅 칸이어야 한다. rock 처럼 충돌 격자에는 반영하지 않는다(앱이 동적으로 막고
//                                  뱃지 1개+파티의 괴력으로 바라보고 A 를 누르면 한 칸 민다. 앱을 다시 켜면 제자리). 연결·출입구 도달 검사는 이 칸을 지나갈 수 있는 칸으로 본다. 여러 줄 가능.
//   waterfall: 33,21-47,26        폭포 칸 직사각형(x0,y0-x1,y1). 칸 글자는 막힌 칸(fallBody·fallFoam)이어야 하고 위·아래 줄은 모두 물이어야 한다.
//                                  파도타기 중 아래 물에서 위를 보고 A → 폭포오르기(뱃지+기술)로 위 물 칸으로 오르고, 위에서 아래를 보고 A 로 내려간다. 도달 검사는 폭포를 건너지 않는다.
//   rockclimb: 10,5-12,8          암벽오르기로만 오르는 암벽 직사각형(x0,y0-x1,y1, 지도 좌표). 칸 글자는 막힌 칸이어야 한다. 기술 암벽오르기(뱃지 1개 + 파티에 그 기술)로 줄을 따라 위·아래 끝으로 오르내린다(대각선은 닿는 직사각형 여럿으로 적는다). 줄마다 위·아래 끝 바로 밖 칸이 걸을 수 있어야 한다.
//                                  연결·출입구 도달 검사만 이 벽 둘레의 걸을 수 있는 칸끼리 이어진 것으로 본다(런타임 암벽오르기가 만들어질 때까지 표시용). 여러 줄 가능.
//   berry: 41,18 oran-berry  열매나무(칸 x,y, 열매 id). 바라보고 A 로 나무마다 계정당 한국 시간 하루에 한 번 열매 1~3개(서버 기록). 열매 id 는 shared BERRY_IDS.
//   pickup: 4,10 alph-potion potion 1  고정 위치 줍기 아이템(칸 x,y, 식별자, 가방 아이템 id, 개수). 바라보고 A 로 줍고 계정당 한 번만(서버 기록). 식별자는 모든 지도에서 유일해야 한다.
//                                  걸을 수 있는 땅 글자여야 하고 막는 칸으로 취급한다(줍기 전 앱이 그 칸을 막는다). 여러 줄 가능.
//   bg: maps/hgss/X.png 5,8       (선택) 원작 지도 그림을 바닥 그림으로 그대로 쓴다. 경로는 data/assets/ 기준 PNG, 5,8 은 그 그림에서 이 지도 (0,0) 칸의 왼쪽 위 픽셀(16px 칸).
//                                  그림은 칸마다 정수 2배로 그려 타일 그림 위를 덮는다(그 아래 글자 격자는 충돌·높이만 정하고 보이지 않는다). 그림 안에 칸 수만큼 들어 있어야 한다(테스트가 확인).
//                                  이 지도에는 표지판 S 와 sign 줄을 쓰지 않는다(그림에 원작 표지판이 이미 있다).
//   bridge: h 3,5-9,5             다리(위·아래 두 층). h = 가로(왼쪽->오른쪽 한 줄), v = 세로. 양 끝 칸은 땅에 닿는 널빤지 칸(바닥이 자동으로 널빤지가 된다),
//                                  끝 칸 사이(가운데 칸, 1칸 이상)가 다리 위층이다. 가운데 칸 바닥 글자는 그 밑 땅(길·풀·물 '~')이다.
//                                  - 다리 방향으로 끝 칸에서 들어서면 위층: 다리 방향으로만 걷고(옆은 난간으로 막힘) 플레이어보다 다리가 위에 그려진다.
//                                  - 옆(다리와 직각)에서 가운데 칸으로 들어서면 아래층: 다리 밑을 지나 반대쪽으로만 나간다(걸을 수 없는 칸이면 못 지난다). 다리가 플레이어를 가린다.
//                                  끝 칸 바깥 칸은 걸을 수 있어야 하고, 가운데 칸 밑은 막힌 칸('#')이면 안 된다. 높이층을 쓰면 다리 칸은 모두 같은 높이여야 한다. 여러 줄 가능.
//   ground:                       이 다음 줄부터 end 까지가 격자(한 글자 = 한 칸, 16px 원본 기준)
//   end
//   height:                       (선택) 높이층 격자. ground 와 같은 크기의 숫자 0~9. 없으면 모두 0. 끝은 end.
//   end
//
// ---- 높이층(갈색 바위산 같은 계단식 단) ----
//   - 높이가 다른 이웃 칸(상하좌우) 사이는 걸어서 못 지나간다. 예외 셋: 계단 '^', 턱(v < >), 건물 문 칸.
//   - 벽면: 높은 단의 남쪽 가장자리. 아래 칸이 더 낮은 칸이 발치(foot), 그 위 같은 높이 칸이 윗줄(top)이라 벽면은 2칸 높이이고 막힌다.
//     그 줄무늬 바위 벽은 자동으로 그려진다(벽 글자를 따로 쓰지 않는다). 위·왼쪽·오른쪽 가장자리는 테두리 조각만 그리고 걸을 수 있는 칸 그대로다.
//   - 계단 '^': 위아래 방향으로만 높이 1 차이를 오르내린다. 칸 높이는 위쪽 단 높이로 적는다(계단 두 줄이면 둘 다 위쪽 높이).
//     계단 칸으로(에서) 가는 가로 이동은 높이가 같아야 하고, 세로 이동은 높이 차가 1 이하면 된다. 계단 칸에는 벽면이 생기지 않는다.
//   - 턱: 같은 높이에서 들어가 같거나 낮은 칸으로만 내려선다(높은 칸으로는 못 올라간다).
//   - 건물 문 칸(D): 높이와 상관없이 들어가고 나온다(동굴 문 앞이 한 단 아래여도 된다).
//   - 높이가 1 이상인 칸 위의 물체·나무·장식 글자는 바닥이 흙바닥(rockFloor)으로 깔린다.
//
// ---- 기본 글자 ----
//   .  짧은 풀(바닥)          s  모래              #  포장(광장 돌바닥)
//   :  갈색 바위 바닥(바위산 위 흙바닥)       ^  계단(높이층 사이, 위아래로만 오르내림)
//   =  흙길(오토타일)         ,  풀숲(야생, 오토타일)   ~  물(직사각형 덩어리만, 2x2 이상)
//   T  나무: 반드시 2x2 덩어리 하나가 나무 한 그루(막히는 칸). 그림은 왼쪽 위로 반 칸·두 줄 튀어나옴
//   C  절벽(막힘): 직사각형 덩어리(2x2 이상, 서로 붙지 않게). 갈색 테두리 언덕
//   v  턱(아래로만): 가로 줄(2칸 이상). 위 칸에서 아래로 들어가면 턱 칸을 건너 아래 칸에 내려선다. 반대·옆에서는 막힘
//   <  턱(왼쪽으로만) / >  턱(오른쪽으로만): 세로 줄(3칸 이상). 그 방향으로 들어가면 한 칸 건너 내려선다
//   o  바위   f  울타리(이웃에 따라 가로·세로)   S  표지판   *  분홍 꽃   +  흰 꽃   '  풀 조각   "  진한 풀 조각
// 건물·출구·문은 글자가 아니라 위 목록으로 놓는다. 건물 칸의 바닥 글자는 '.' 이어야 한다.
import { BERRY_COLORS } from "./berry-colors.js";
import { rockClimbEnds, rockClimbLines, rockClimbRing } from "./rockclimb.js";
import { PALETTE, type LedgeDef, type ObjectDef, type PaletteId } from "./palette.js";
import { buildCollision, heightAt, type Placed, type StretchPlaced, type TownScene } from "./town.js";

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
export type Dir = "up" | "down" | "left" | "right";
export interface ConnectDef {
  dir: Dir;
  /** 이 지도의 면을 따라 칸 범위(위·아래 면은 x, 왼쪽·오른쪽 면은 y) */
  from: number;
  to: number;
  target: string;
  /** 상대 지도의 같은 축 좌표 = 내 좌표 + offset */
  offset: number;
}
export interface WarpDef extends Pt {
  /** 도착할 지도 id */
  target: string;
  /** 대상 지도 안 도착 칸 */
  to: Pt;
  /** 도착 뒤 바라보는 방향 */
  dir: Dir;
  /** `hole:` 로 만든 구멍이면 true — 밟으면 떨어진다(느린 페이드). 한 방향이며 도착 칸에서 되돌아오는 워프가 없어도 된다 */
  fall?: boolean;
  /** 도착하기 전에 거치는 실내 게이트. */
  via?: "gateNorth";
}
export interface SignDef extends Pt {
  text: string;
}
/** 필드 트레이너(지도 `trainer:` 줄). 서버 TRAINER_DEFS 에 같은 id 가 있어야 한다. */
export interface FieldTrainerDef extends Pt {
  id: string;
  dir: Dir;
  sheet: string;
  /** 먼저 말을 걸었을 때만 대전한다. */
  talkOnly?: true;
  nameKo: string;
  line: string;
  afterLine: string;
}
export interface LegendaryDef extends Pt {
  id: string;
  species: number;
  level: number;
}
/** 풀베기로 베어 내는 작은 나무가 서는 칸(지도 좌표). 충돌 격자에는 영향이 없다(앱이 동적으로 막는다). */
export type CutTreeDef = Pt;
/** 바위깨기로 부수는 작은 바위가 서는 칸(지도 좌표). 충돌 격자에는 영향이 없다(앱이 동적으로 막는다). */
export type RockDef = Pt;
/** 괴력으로 미는 큰 바위가 서는 칸(지도 좌표). 충돌 격자에는 영향이 없다(앱이 동적으로 막는다). */
export type BoulderDef = Pt;
/** 암벽오르기 암벽 직사각형(지도 좌표, 양 끝 칸 포함). 모양은 폭포와 같다. */
export type RockClimbDef = WaterfallDef;

/**
 * 암벽오르기 암벽 직사각형들을 서로 닿는(변·모서리) 것끼리 한 암벽으로 묶고, 암벽마다 둘레(암벽 칸과 위·아래·옆으로 닿는) 걸을 수 있는 칸 묶음을 돌려준다.
 * 대각선 암벽은 작은 직사각형 여럿으로 적으면 한 암벽이 된다. 기술(암벽오르기)이 생기기 전에는 도달 검사에서만 이 묶음을 한 덩어리로 본다.
 */
export function rockClimbRings(rects: RockClimbDef[], walkable: (x: number, y: number) => boolean): Set<string>[] {
  const parent = rects.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i]!;
      const b = rects[j]!;
      if (a.x0 <= b.x1 + 1 && b.x0 <= a.x1 + 1 && a.y0 <= b.y1 + 1 && b.y0 <= a.y1 + 1) parent[find(i)] = find(j);
    }
  const rings = new Map<number, Set<string>>();
  rects.forEach((f, i) => {
    const ring = rings.get(find(i)) ?? new Set<string>();
    rings.set(find(i), ring);
    for (let y = f.y0 - 1; y <= f.y1 + 1; y++)
      for (let x = f.x0 - 1; x <= f.x1 + 1; x++) {
        const inside = x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1;
        const side = (x >= f.x0 && x <= f.x1) || (y >= f.y0 && y <= f.y1);
        if (!inside && side && walkable(x, y)) ring.add(`${x},${y}`);
      }
  });
  return [...rings.values()];
}
/** 폭포 칸 직사각형(지도 좌표, 양 끝 칸 포함). */
export interface WaterfallDef {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** 고정 위치 줍기 아이템(지도 좌표). 계정당 한 번만 주울 수 있다. */
export interface BerryDef extends Pt {
  /** 열매 id(shared BERRY_IDS) */
  item: string;
}
export interface PickupDef extends Pt {
  id: string;
  item: string;
  qty: number;
}
/** 다리 한 개: 가로(h)는 y1==y2, 세로(v)는 x1==x2. x1<=x2, y1<=y2 로 맞춰 둔다. 양 끝 칸은 땅에 닿는 칸(end), 그 사이가 위층(deck). */
export interface BridgeDef {
  axis: "h" | "v";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
/** 플레이어가 선 층: 0 = 땅(다리 아래 포함), 1 = 다리 위 */
export type Layer = 0 | 1;
export type WeatherKind = "snow" | "rain-cycle" | "fog";
export const WEATHER_KINDS: readonly WeatherKind[] = ["snow", "rain-cycle", "fog"];
export interface GridMap {
  id: string;
  name: string;
  region: string;
  section: string;
  start: Pt;
  legend: Record<string, string>;
  rows: string[];
  /** 높이층 격자(줄마다 숫자 0~3). 없으면 빈 배열 */
  heights: string[];
  buildings: BuildingDef[];
  doors: DoorDef[];
  exits: ExitDef[];
  connects: ConnectDef[];
  warps: WarpDef[];
  signs: SignDef[];
  cutTrees: CutTreeDef[];
  rocks: RockDef[];
  boulders: BoulderDef[];
  waterfalls: WaterfallDef[];
  rockClimbs: RockClimbDef[];
  pickups: PickupDef[];
  /** 열매나무(`berry:` 줄, 지도 좌표) */
  berries: BerryDef[];
  /** 전설 포켓몬이 선 칸(지도 좌표) */
  legendaries: LegendaryDef[];
  /** 필드 트레이너(`trainer:` 줄, 지도 좌표) */
  trainers: FieldTrainerDef[];
  /** 다리(지도 좌표). 없으면 빈 배열 */
  bridges: BridgeDef[];
  /** 파도타기로 건너는 바다 지도(검증이 물 칸도 걸을 수 있는 칸으로 본다) */
  surf: boolean;
  /** 동굴·지하층 같은 안쪽 지도(`indoor: yes`). 타운맵이 바깥 지도를 대신 보여 주는 데 쓴다. */
  indoor: boolean;
  /** 지역 고정 날씨(`weather:` 줄). 없으면 null */
  weather: WeatherKind | null;
  /** 원작 지도 그림을 바닥으로 쓰는 지도(`bg:` 줄). 없으면 null */
  bg: { file: string; sx: number; sy: number } | null;
  /** 월드 배치에서 이 덩어리의 왼쪽 위를 놓을 칸(`world:` 줄). 없으면 순서대로 놓는다. */
  pin?: Pt;
  /** 월드 배치 순서 전용 이웃(orderlink: 줄). 실제 연결이 아니다. */
  orderLinks: string[];
}

export const DEFAULT_LEGEND: Record<string, string> = {
  ".": "grass",
  s: "sand",
  A: "asphalt",
  W: "sea",
  L: "streetLamp",
  "#": "townPaving",
  "=": "dirtPath",
  ",": "tallGrass",
  "~": "pond",
  C: "cliff",
  ":": "rockFloor",
  "^": "stair",
  v: "ledgeDown",
  V: "ledgeHgssDown",
  "<": "ledgeLeft",
  ">": "ledgeRight",
  T: "tree",
  o: "boulder",
  f: "fence",
  S: "sign",
  "*": "flowers",
  "+": "flowerWhite",
  "'": "tuft",
  '"': "tuftDark",
};

const BUILDING_KINDS = new Set(["house", "center", "shop", "gym", "lab", "cave", "gate"]);
const PARK_FURNITURE = new Set(["bench", "fountain"]);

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
    heights: [],
    buildings: [],
    doors: [],
    exits: [],
    connects: [],
    warps: [],
    signs: [],
    cutTrees: [],
    rocks: [],
    boulders: [],
    waterfalls: [],
    orderLinks: [],
    rockClimbs: [],
    pickups: [],
    berries: [],
    legendaries: [],
    trainers: [],
    bridges: [],
    surf: false,
    indoor: false,
    weather: null,
    bg: null,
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
      case "connect": {
        const cm = /^(up|down|left|right)\s+(\d+)-(\d+)\s*->\s*(\S+)\s+([+-]?\d+)$/.exec(val);
        if (!cm) throw new MapSyntaxError(`connect 형식 오류: ${line}`);
        map.connects.push({ dir: cm[1] as Dir, from: Number(cm[2]), to: Number(cm[3]), target: cm[4]!, offset: Number(cm[5]) });
        break;
      }
      case "warp": {
        const wm = /^(-?\d+,-?\d+)\s*->\s*(\S+)\s+(-?\d+,-?\d+)(?:\s+(up|down|left|right)(?:\s+via\s+(gateNorth))?)?$/.exec(val);
        if (!wm) throw new MapSyntaxError(`warp 형식 오류: ${line}`);
        map.warps.push({ ...pt(wm[1]!, line), target: wm[2]!, to: pt(wm[3]!, line), dir: (wm[4] as Dir | undefined) ?? "up", ...(wm[5] ? { via: "gateNorth" as const } : {}) });
        break;
      }
      case "hole": {
        const hm = /^(-?\d+,-?\d+)\s*->\s*(\S+)\s+(-?\d+,-?\d+)$/.exec(val);
        if (!hm) throw new MapSyntaxError(`hole 형식 오류: ${line}`);
        map.warps.push({ ...pt(hm[1]!, line), target: hm[2]!, to: pt(hm[3]!, line), dir: "down", fall: true });
        break;
      }
      case "sign": {
        const sm = /^(-?\d+,-?\d+)\s+(.+)$/.exec(val);
        if (!sm) throw new MapSyntaxError(`sign 형식 오류: ${line}`);
        map.signs.push({ ...pt(sm[1]!, line), text: sm[2]! });
        break;
      }
      case "tree": map.cutTrees.push(pt(val, line)); break;
      case "rock": map.rocks.push(pt(val, line)); break;
      case "boulder": map.boulders.push(pt(val, line)); break;
      case "waterfall": {
        const fm = /^(-?\d+),(-?\d+)-(-?\d+),(-?\d+)$/.exec(val.trim());
        if (!fm) throw new MapSyntaxError(`waterfall 형식 오류: ${line}`);
        map.waterfalls.push({ x0: Number(fm[1]), y0: Number(fm[2]), x1: Number(fm[3]), y1: Number(fm[4]) });
        break;
      }
      case "rockclimb": {
        const rm = /^(-?\d+),(-?\d+)-(-?\d+),(-?\d+)$/.exec(val.trim());
        if (!rm) throw new MapSyntaxError(`rockclimb 형식 오류: ${line}`);
        map.rockClimbs.push({ x0: Number(rm[1]), y0: Number(rm[2]), x1: Number(rm[3]), y1: Number(rm[4]) });
        break;
      }
      case "pickup": {
        const pm = /^(-?\d+,-?\d+)\s+([a-z0-9-]+)\s+([a-z0-9-]+)\s+(\d+)$/.exec(val);
        if (!pm) throw new MapSyntaxError(`pickup 형식 오류: ${line}`);
        map.pickups.push({ ...pt(pm[1]!, line), id: pm[2]!, item: pm[3]!, qty: Number(pm[4]) });
        break;
      }
      case "berry": {
        const bm = /^(-?\d+,-?\d+)\s+([a-z0-9-]+)$/.exec(val.trim());
        if (!bm) throw new MapSyntaxError(`berry 형식 오류: ${line}`);
        map.berries.push({ ...pt(bm[1]!, line), item: bm[2]! });
        break;
      }
      case "trainer": {
        const tm = /^(-?\d+,-?\d+)\s+(up|down|left|right)\s+([a-z0-9-]+)\s+([a-z0-9]+)\s+(?:(talk-only)\s+)?([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*(.+)$/.exec(val);
        if (!tm) throw new MapSyntaxError(`trainer 형식 오류: ${line}`);
        map.trainers.push({ ...pt(tm[1]!, line), dir: tm[2] as Dir, id: tm[3]!, sheet: tm[4]!, ...(tm[5] ? { talkOnly: true as const } : {}), nameKo: tm[6]!, line: tm[7]!, afterLine: tm[8]! });
        break;
      }
      case "legendary": {
        const lm = /^(-?\d+,-?\d+)\s+([a-z0-9-]+)\s+(\d+)\s+(\d+)$/.exec(val);
        if (!lm) throw new MapSyntaxError(`legendary 형식 오류: ${line}`);
        map.legendaries.push({ ...pt(lm[1]!, line), id: lm[2]!, species: Number(lm[3]), level: Number(lm[4]) });
        break;
      }
      case "bridge": {
        const bm = /^([hv])\s+(-?\d+,-?\d+)-(-?\d+,-?\d+)$/.exec(val);
        if (!bm) throw new MapSyntaxError(`bridge 형식 오류: ${line}`);
        const a = pt(bm[2]!, line);
        const b = pt(bm[3]!, line);
        map.bridges.push({ axis: bm[1] as "h" | "v", x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) });
        break;
      }
      case "world": {
        if (!/^\d+,\d+$/.test(val.trim())) throw new MapSyntaxError(`world 형식 오류(예: world: 140,60): ${line}`);
        map.pin = pt(val.trim(), line);
        break;
      }
      case "orderlink": map.orderLinks.push(val.trim()); break;
      case "surf": map.surf = val.trim() === "yes"; break;
      case "indoor": map.indoor = val.trim() === "yes"; break;
      case "weather": {
        const w = val.trim() as WeatherKind;
        if (!WEATHER_KINDS.includes(w)) throw new MapSyntaxError(`weather 는 snow|rain-cycle|fog 중 하나여야 한다: ${line}`);
        map.weather = w;
        break;
      }
      case "bg": {
        const bm = /^(\S+\.png)\s+(\d+),(\d+)$/.exec(val.trim());
        if (!bm || bm[1]!.includes("..")) throw new MapSyntaxError(`bg 형식 오류: ${line}`);
        map.bg = { file: bm[1]!, sx: Number(bm[2]), sy: Number(bm[3]) };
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
      case "height": {
        for (;;) {
          if (i >= lines.length) throw new MapSyntaxError("height 블록에 end 가 없다");
          const g = lines[i++]!;
          if (g.trim() === "end") break;
          map.heights.push(g.trim());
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

  const baseId = legend["."];
  const baseDef = (PALETTE as Record<string, { type: string }>)[baseId ?? ""];
  const baseGround: PaletteId = baseDef?.type === "ground" ? baseId as PaletteId : "grass";
  const scene: TownScene = {
    w: W,
    h: H,
    ground: Array.from({ length: H }, () => Array<PaletteId>(W).fill(baseGround)),
    auto: Array.from({ length: H }, () => Array<PaletteId | null>(W).fill(null)),
    decals: [],
    stretches: [],
    objects: [],
    ledges: [],
  };

  // legend 항목 확인
  for (const [ch, id] of Object.entries(map.legend)) {
    if (id === "fence" || id === "tree" || id === "treeHgss") continue;
    const d = (PALETTE as Record<string, (typeof PALETTE)[PaletteId]>)[id];
    if (!d) err(`legend '${ch}' = ${id}: 팔레트에 없는 이름`);
    else if (d.type === "object" && !(d.footprint.w === 1 && d.footprint.h === 1 && d.region.cols === 1 && d.region.rows === 1))
      err(`legend '${ch}' = ${id}: 여러 칸 물체는 글자로 못 쓴다(building 으로 놓는다)`);
    else if (d.type === "stretch" || d.type === "ledge") err(`legend '${ch}' = ${id}: ${d.type} 는 기본 글자(~ C v < >)만`);
  }

  for (let y = 0; y < H; y++)
    if (map.rows[y]!.length !== W) err(`줄 ${y}: 길이 ${map.rows[y]!.length} (첫 줄은 ${W})`);
  if (map.heights.length > 0) {
    if (map.heights.length !== H) err(`height 줄 수 ${map.heights.length} 가 ground 줄 수 ${H} 와 다르다`);
    for (let y = 0; y < map.heights.length; y++) {
      const hr = map.heights[y]!;
      if (hr.length !== W) err(`height 줄 ${y}: 길이 ${hr.length} (ground 는 ${W})`);
      else if (!/^[0-9]+$/.test(hr)) err(`height 줄 ${y}: 0~9 숫자만 쓸 수 있다`);
    }
  }
  if (errors.length > 0) return { scene, errors };
  if (map.heights.length > 0) scene.heights = map.heights.map((r) => r.split("").map(Number));
  if (map.bg && map.rows.length > 0) scene.bgs = [{ file: map.bg.file, sx: map.bg.sx, sy: map.bg.sy, x: 0, y: 0, w: map.rows[0]!.length, h: map.rows.length }];
  // 높이 1 이상인 칸 위의 물체·나무·장식은 바닥이 흙바닥이다(풀색이 비치지 않게)
  const rockUnder = (x: number, y: number) => {
    if ((scene.heights?.[y]?.[x] ?? 0) > 0 && scene.ground[y]![x] !== "rockFloorSnow") scene.ground[y]![x] = "rockFloor";
  };

  const isFence = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && legend[map.rows[y]![x]!] === "fence";
  const treeCells = new Map<string, "tree" | "treeHgss">();
  const stretchCells = new Map<string, Set<string>>();
  const ledgeCells = new Map<string, string>(); // 칸 -> 팔레트 id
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
      if (id === "tree" || id === "treeHgss") {
        treeCells.set(cellOf(x, y), id);
        rockUnder(x, y);
        continue;
      }
      if (id === "fence") {
        rockUnder(x, y);
        const horiz = isFence(x - 1, y) || isFence(x + 1, y);
        const vert = isFence(x, y - 1) || isFence(x, y + 1);
        scene.objects.push({ id: !horiz && vert ? "fenceV" : "fenceH", x, y });
        continue;
      }
      const d = (PALETTE as Record<string, (typeof PALETTE)[PaletteId]>)[id];
      if (!d) continue; // 위에서 이미 오류
      switch (d.type) {
        case "ground":
        case "rockFloor":
        case "stair": scene.ground[y]![x] = id as PaletteId; break;
        case "autotile": scene.auto[y]![x] = id as PaletteId; break;
        case "decal": scene.decals.push({ id: id as PaletteId, x, y }); rockUnder(x, y); break;
        case "stretch": {
          let set = stretchCells.get(id);
          if (!set) stretchCells.set(id, (set = new Set()));
          set.add(cellOf(x, y));
          break;
        }
        case "ledge": ledgeCells.set(cellOf(x, y), id); break;
        case "object":
          scene.objects.push({ id: id as PaletteId, x, y });
          rockUnder(x, y);
          if (id === "sign") signCells.add(cellOf(x, y));
          break;
      }
    }
  if (unknown.size > 0) err(`범례에 없는 글자: ${[...unknown].map((c) => `'${c}'`).join(" ")}`);

  // 다리 끝 칸: 땅에 닿는 널빤지 칸(바닥을 널빤지로 바꾸고 오토타일은 걷어 낸다). 가운데 칸 그림은 앱이 위층으로 따로 그린다.
  for (const b of map.bridges)
    for (const c of bridgeCells(b)) {
      if (c.kind !== "end" || c.x < 0 || c.y < 0 || c.x >= W || c.y >= H) continue;
      scene.ground[c.y]![c.x] = b.axis === "h" ? "bridgeBoardsH" : "bridgeBoardsV";
      scene.auto[c.y]![c.x] = null;
    }

  // 나무: 2x2 덩어리 하나 = 한 그루(행 우선으로 왼쪽 위부터 묶는다)
  const used = new Set<string>();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = cellOf(x, y);
      if (!treeCells.has(k) || used.has(k)) continue;
      const block = [cellOf(x, y), cellOf(x + 1, y), cellOf(x, y + 1), cellOf(x + 1, y + 1)];
      if (!block.every((c) => treeCells.get(c) === treeCells.get(k) && !used.has(c))) {
        err(`나무 'T' 는 2x2 덩어리여야 한다 (${x},${y} 부근)`);
        continue;
      }
      for (const c of block) used.add(c);
      // 나무 그림은 막히는 영역(2x2)에서 왼쪽 1칸·위 2칸 튀어나온다.
      scene.objects.push({ id: treeCells.get(k)!, x: x - 1, y: y - 2 });
    }

  // 물·절벽·바위산: 직사각형 덩어리(2x2 이상)만 -> stretch
  for (const [sid, cells] of stretchCells) {
    const label = sid === "pond" ? "물 '~'" : "절벽 'C'";
    const seen = new Set<string>();
    for (const k of cells) {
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
          if (cells.has(nk) && !seen.has(nk)) {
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
      if (w * h !== comp.length) err(`${label} 덩어리는 직사각형이어야 한다 (${x0},${y0} 부근)`);
      else if (w < 2 || h < 2) err(`${label} 덩어리는 2x2 이상이어야 한다 (${x0},${y0} 부근)`);
      else scene.stretches.push({ id: sid as PaletteId, x: x0, y: y0, w, h } satisfies StretchPlaced);
    }
  }

  // 턱: 같은 글자가 이어진 한 줄. 가로(down)는 왼쪽 끝·가운데·오른쪽 끝, 세로(left/right)는 위 끝·가운데·아래 끝 조각을 고른다.
  for (const [k, id] of ledgeCells) {
    const [x, y] = k.split(",").map(Number) as [number, number];
    const d = PALETTE[id as PaletteId] as LedgeDef;
    const same = (dx: number, dy: number) => ledgeCells.get(cellOf(x + dx, y + dy)) === id;
    const horiz = d.dir === "down";
    // 줄 방향: 가로 턱은 좌우, 세로 턱은 위아래로만 이어진다
    if (horiz ? same(0, -1) || same(0, 1) : same(-1, 0) || same(1, 0)) {
      err(`턱 '${map.rows[y]![x]}' (${x},${y}) 는 ${horiz ? "가로" : "세로"} 한 줄이어야 한다`);
      continue;
    }
    const before = horiz ? same(-1, 0) : same(0, -1);
    const after = horiz ? same(1, 0) : same(0, 1);
    // 그림 배경은 양 끝을 그릴 필요가 없어 바위 사이 한 칸만 뛰어내릴 수도 있다.
    if (!before && !after && !map.bg) {
      err(`턱 '${map.rows[y]![x]}' (${x},${y}) 는 2칸 이상 이어져야 한다`);
      continue;
    }
    if (!horiz && !before && !map.bg) {
      let n = 1;
      while (same(0, n)) n++;
      if (n < 3) {
        err(`세로 턱 '${map.rows[y]![x]}' (${x},${y}) 는 3칸 이상이어야 한다`);
        continue;
      }
    }
    let tile: (typeof d.tiles)[number];
    let tileIndex = 0;
    if (horiz) {
      tileIndex = !before ? 0 : !after ? 2 : 1;
      tile = d.tiles[tileIndex]!;
    } else {
      // 줄 안 순번(0부터)에 따라 가운데 조각 두 개를 번갈아 쓴다
      let idx = 0;
      while (same(0, -(idx + 1))) idx++;
      tile = !before ? d.tiles[0]! : !after ? d.tiles[3]! : idx % 2 === 1 ? d.tiles[1]! : d.tiles[2]!;
    }
    const rect = d.sourceRects?.[tileIndex];
    scene.ledges!.push({ id: id as PaletteId, x, y, col: tile.col, row: tile.row, flip: d.flip, ...(rect ? { source: { sheet: tile.sheet, rect } } : {}) });
  }

  // 표지판 글과 S 칸이 서로 맞는지
  const signTextCells = new Set(map.signs.map((s) => cellOf(s.x, s.y)));
  for (const c of signCells) if (!signTextCells.has(c)) err(`표지판 S (${c}) 에 sign 글이 없다`);
  for (const s of map.signs) if (!signCells.has(cellOf(s.x, s.y))) err(`sign (${s.x},${s.y}) 위치에 글자 S 가 없다`);

  // 건물
  const occupied = new Map<string, string>(); // 막히는 칸 -> 누가
  for (const b of map.buildings) {
    const d = (PALETTE as Record<string, (typeof PALETTE)[PaletteId]>)[b.id];
    if (!d || d.type !== "object" || (!BUILDING_KINDS.has(d.kind) && b.id !== "woodenSteps" && b.id !== "forestSteps" && b.id !== "oceanRock" && !PARK_FURNITURE.has(b.id))) {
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
        if (((def.kind === "gate" || PARK_FURNITURE.has(b.id)) ? !".=#:".includes(ch) : b.id === "oceanRock" ? ch !== "N" : ch !== "." && ch !== ":")) err(`building ${b.id} (${b.x},${b.y}) 아래 칸 (${x},${y}) 의 바닥이 '${ch}' (풀 '.' 이나 바위 바닥 ':' 이어야 함)`);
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

const WALKABLE = new Set([".", "g", "D", "^"]);
const LEDGE_DIR: Record<string, Pt> = { v: { x: 0, y: 1 }, "<": { x: -1, y: 0 }, ">": { x: 1, y: 0 } };
export const DIR_VEC: Record<Dir, Pt> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
export const OPPOSITE: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

/** 연결이 붙는 가장자리 칸 목록(지도 크기 W x H 기준). 범위가 지도를 벗어나면 벗어난 칸도 그대로 돌려준다. */
export function connectionCells(c: ConnectDef, W: number, H: number): Pt[] {
  const out: Pt[] = [];
  for (let k = c.from; k <= c.to; k++) {
    if (c.dir === "up") out.push({ x: k, y: 0 });
    else if (c.dir === "down") out.push({ x: k, y: H - 1 });
    else if (c.dir === "left") out.push({ x: 0, y: k });
    else out.push({ x: W - 1, y: k });
  }
  return out;
}

/**
 * 걷기 규칙(순수 함수): (x,y)에서 dir 로 한 걸음 가면 어디에 서는가.
 * 충돌 지도 col 의 문자로 판정한다. 막혀 있으면 null, 턱이면 한 칸 건너 내려선 칸(걸을 수 있을 때만).
 * heights(높이층, 선택)가 있으면 높이도 지킨다:
 *   - 평범한 칸 사이 이동은 높이가 같아야 한다.
 *   - 계단('^')이 낀 이동: 세로(위·아래)는 높이 차 1 이하, 가로는 높이가 같아야 한다.
 *   - 건물 문 칸('D')으로 들어가거나 나오는 이동은 높이를 보지 않는다.
 *   - 턱은 같은 높이에서 들어가 같거나 낮은 칸으로만 내려선다.
 *   - surf(파도타기 중)이면 물 칸('~')도 걸을 수 있다. 땅 칸으로 가는 것은 그대로 된다(내림).
 * 지도 가장자리·연결은 여기서 다루지 않는다(stepAcross).
 */
export function stepOnGrid(col: string[], x: number, y: number, dir: Dir, heights?: number[][], surf = false): Pt | null {
  const v = DIR_VEC[dir];
  const nx = x + v.x;
  const ny = y + v.y;
  const ch = col[ny]?.[nx];
  if (ch === undefined) return null;
  const hAt = (px: number, py: number) => heights?.[py]?.[px] ?? 0;
  const ld = LEDGE_DIR[ch];
  if (ld) {
    if (ld.x !== v.x || ld.y !== v.y) return null;
    const lx = nx + v.x;
    const ly = ny + v.y;
    const lc = col[ly]?.[lx];
    if (lc === undefined || !(WALKABLE.has(lc) || (surf && lc === "~"))) return null;
    if (heights && (hAt(x, y) !== hAt(nx, ny) || hAt(lx, ly) > hAt(nx, ny))) return null;
    return { x: lx, y: ly };
  }
  if (!(WALKABLE.has(ch) || (surf && ch === "~"))) return null;
  if (heights) {
    const here = col[y]?.[x];
    if (ch !== "D" && here !== "D") {
      const diff = Math.abs(hAt(x, y) - hAt(nx, ny));
      const stair = ch === "^" || here === "^";
      if (stair && v.y !== 0) {
        if (diff > 1) return null;
      } else if (diff !== 0) return null;
    }
  }
  return { x: nx, y: ny };
}

/** 다리 칸 목록: 양 끝 칸(end)과 가운데 칸(deck, 위층). */
export function bridgeCells(b: BridgeDef): (Pt & { kind: "end" | "deck" })[] {
  const out: (Pt & { kind: "end" | "deck" })[] = [];
  for (let y = b.y1; y <= b.y2; y++)
    for (let x = b.x1; x <= b.x2; x++) out.push({ x, y, kind: (x === b.x1 && y === b.y1) || (x === b.x2 && y === b.y2) ? "end" : "deck" });
  return out;
}

export interface BridgeCellInfo {
  bridge: BridgeDef;
  kind: "end" | "deck";
}
/** (x,y)가 다리 칸이면 어느 다리의 끝/가운데 칸인지, 아니면 null. */
export function bridgeCellAt(bridges: readonly BridgeDef[] | undefined, x: number, y: number): BridgeCellInfo | null {
  if (!bridges) return null;
  for (const b of bridges) {
    if (x < b.x1 || x > b.x2 || y < b.y1 || y > b.y2) continue;
    return { bridge: b, kind: (x === b.x1 && y === b.y1) || (x === b.x2 && y === b.y2) ? "end" : "deck" };
  }
  return null;
}
const alongAxis = (b: BridgeDef, v: Pt) => (b.axis === "h" ? v.y === 0 : v.x === 0);

/**
 * 다리를 아는 걷기 규칙: (x,y)에서 layer 층에 선 채로 dir 로 한 걸음 가면 어디에 어느 층으로 서는가. 못 가면 null.
 * bridges 가 비었으면 stepOnGrid 와 같다(층은 늘 0).
 *   - 위층(layer 1, 가운데 칸): 다리 방향으로만 간다. 옆은 난간으로 막힌다. 끝 칸으로 나가면 땅(층 0)이다.
 *   - 아래층(layer 0, 가운데 칸 밑): 다리와 직각으로만 지나간다(밑 땅이 걸을 수 있을 때만, 평소 규칙 그대로).
 *   - 끝 칸에서 다리 방향으로 가운데 칸에 들어서면 위층, 옆에서 가운데 칸에 들어서면 아래층.
 *   - 다른 플레이어가 서 있는 칸은 충돌 지도에서 '#' 이 되므로, 가운데 칸에서도 '#' 이면 못 들어선다.
 */
export function stepOnBridge(col: string[], x: number, y: number, layer: Layer, dir: Dir, heights?: number[][], surf = false, bridges?: readonly BridgeDef[]): (Pt & { layer: Layer }) | null {
  const base = () => {
    const to = stepOnGrid(col, x, y, dir, heights, surf);
    return to ? { ...to, layer: 0 as Layer } : null;
  };
  if (!bridges || bridges.length === 0) return base();
  const v = DIR_VEC[dir];
  const nx = x + v.x;
  const ny = y + v.y;
  const here = bridgeCellAt(bridges, x, y);
  const there = bridgeCellAt(bridges, nx, ny);
  const c = col[ny]?.[nx];
  if (here?.kind === "deck") {
    if (layer === 1) {
      if (!alongAxis(here.bridge, v) || c === undefined) return null;
      if (there?.kind === "deck") return c === "#" ? null : { x: nx, y: ny, layer: 1 };
      return there?.kind === "end" && WALKABLE.has(c) ? { x: nx, y: ny, layer: 0 } : null;
    }
    return alongAxis(here.bridge, v) ? null : base();
  }
  if (there?.kind === "deck") {
    if (alongAxis(there.bridge, v)) return here?.kind === "end" && here.bridge === there.bridge && c !== undefined && c !== "#" ? { x: nx, y: ny, layer: 1 } : null;
    return base();
  }
  return base();
}

/** 다른 플레이어가 지금 어느 층에 있는가를 마지막 이동 방향으로 추정한다: 가운데 칸에서 다리 방향으로 걸어 들어왔으면 위층. */
export function bridgeLayerOf(bridges: readonly BridgeDef[] | undefined, x: number, y: number, dir: Dir): Layer {
  const c = bridgeCellAt(bridges, x, y);
  return c?.kind === "deck" && alongAxis(c.bridge, DIR_VEC[dir]) ? 1 : 0;
}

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
  // 파도타기 지도(surf: yes)는 연결·도달 검사에서 물 칸도 걸을 수 있는 칸으로 본다.
  const walkS = (x: number, y: number) => walk(x, y) || (map.surf && at(x, y) === "~");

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

  // 전설 포켓몬 칸
  for (const l of map.legendaries) if (!walk(l.x, l.y)) err(`legendary ${l.id} (${l.x},${l.y}) 칸을 걸을 수 없다 ('${at(l.x, l.y)}')`);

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

  // 워프: 칸이 지도 안이고 걸을 수 있어야 한다(가장자리여도 된다). 같은 칸에 둘 이상 놓을 수 없다.
  const warpSeen = new Set<string>();
  for (const w of map.warps) {
    const label = `warp (${w.x},${w.y}) -> ${w.target}`;
    if (w.x < 0 || w.y < 0 || w.x >= W || w.y >= H) {
      err(`${label}: 칸이 지도 밖이다`);
      continue;
    }
    if (!walk(w.x, w.y)) err(`${label}: 워프 칸을 걸을 수 없다 ('${at(w.x, w.y)}')`);
    if (w.via && w.dir !== "up" && w.dir !== "down") err(`${label}: 북문 통과 방향은 up 또는 down 이어야 한다`);
    if (warpSeen.has(cellOf(w.x, w.y))) err(`${label}: 같은 칸에 워프가 둘 이상이다`);
    warpSeen.add(cellOf(w.x, w.y));
    if (w.target === map.id) err(`${label}: 자기 자신으로 워프할 수 없다`);
  }

  // 풀베기 나무: 걸을 수 있는 땅 칸이어야 하고, 같은 칸에 둘 이상 놓을 수 없다(충돌 격자에는 반영하지 않는다)
  const treeSeen = new Set<string>();
  for (const t of map.cutTrees) {
    const label = `tree (${t.x},${t.y})`;
    if (t.x < 0 || t.y < 0 || t.x >= W || t.y >= H) {
      err(`${label}: 칸이 지도 밖이다`);
      continue;
    }
    if (!walk(t.x, t.y)) err(`${label}: 걸을 수 있는 땅 칸이어야 한다 ('${at(t.x, t.y)}')`);
    if (treeSeen.has(cellOf(t.x, t.y))) err(`${label}: 같은 칸에 둘 이상이다`);
    treeSeen.add(cellOf(t.x, t.y));
  }

  // 바위깨기 바위·줍기 아이템: 걸을 수 있는 땅 칸이어야 하고 같은 칸에 둘 이상 놓을 수 없다(충돌 격자에는 반영하지 않는다). 나무와도 겹치지 않는다.
  const propSeen = new Map<string, string>(treeSeen.size ? [...treeSeen].map((k) => [k, "tree"] as const) : []);
  const checkProp = (label: string, p: Pt) => {
    if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) {
      err(`${label}: 칸이 지도 밖이다`);
      return;
    }
    if (!walk(p.x, p.y)) err(`${label}: 걸을 수 있는 땅 칸이어야 한다 ('${at(p.x, p.y)}')`);
    const k = cellOf(p.x, p.y);
    if (propSeen.has(k)) err(`${label}: 같은 칸에 ${propSeen.get(k)} 가 이미 있다`);
    propSeen.set(k, label.split(" ")[0]!);
  };
  for (const r of map.rocks) checkProp(`rock (${r.x},${r.y})`, r);
  for (const b of map.boulders) checkProp(`boulder (${b.x},${b.y})`, b);
  for (const t of map.trainers) checkProp(`trainer ${t.id} (${t.x},${t.y})`, t);
  for (const f of map.waterfalls) {
    const label = `waterfall (${f.x0},${f.y0})-(${f.x1},${f.y1})`;
    if (f.x0 > f.x1 || f.y0 > f.y1 || f.x0 < 1 || f.y0 < 1 || f.x1 >= W - 1 || f.y1 >= H - 1) {
      err(`${label}: 직사각형이 지도 안(가장자리 안쪽)에 있어야 한다`);
      continue;
    }
    for (let y = f.y0; y <= f.y1; y++)
      for (let x = f.x0; x <= f.x1; x++) if (walkS(x, y)) err(`${label}: 칸 (${x},${y}) 이 막힌 칸이어야 한다 ('${at(x, y)}')`);
    for (let x = f.x0; x <= f.x1; x++) {
      if (at(x, f.y0 - 1) !== "~") err(`${label}: 위 줄 (${x},${f.y0 - 1}) 은 물이어야 한다`);
      if (at(x, f.y1 + 1) !== "~") err(`${label}: 아래 줄 (${x},${f.y1 + 1}) 은 물이어야 한다`);
    }
  }
  for (const f of map.rockClimbs) {
    const label = `rockclimb (${f.x0},${f.y0})-(${f.x1},${f.y1})`;
    if (f.x0 > f.x1 || f.y0 > f.y1 || f.x0 < 1 || f.y0 < 1 || f.x1 >= W - 1 || f.y1 >= H - 1) {
      err(`${label}: 직사각형이 지도 안(가장자리 안쪽)에 있어야 한다`);
      continue;
    }
    for (let y = f.y0; y <= f.y1; y++)
      for (let x = f.x0; x <= f.x1; x++) if (walkS(x, y)) err(`${label}: 칸 (${x},${y}) 이 막힌 칸이어야 한다 ('${at(x, y)}')`);
  }
  // 암벽오르기: 줄마다 위·아래 끝에 걸을 수 있는 칸이 있어야 오르내릴 수 있다
  for (const line of rockClimbLines(map.rockClimbs)) {
    const ends = rockClimbEnds(line, (x, y) => walkS(x, y));
    const first = line[0]!;
    // 위·아래 끝이 모두 열려 있거나(세로 암벽), 둘레에 서로 떨어진 걸을 수 있는 칸이 둘 이상(비스듬·가로 암벽)이어야 한다
    const ring = rockClimbRing(line, (x, y) => walkS(x, y));
    const spread = ring.some((a) => ring.some((b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= 2));
    if (!(ends.top.length > 0 && ends.bottom.length > 0) && !spread) err(`rockclimb 줄 (${first.x0},${first.y0}) 부근: 오르내릴 양쪽 끝 칸을 걸을 수 있어야 한다`);
  }
  const pickupIds = new Set<string>();
  for (const q of map.pickups) {
    checkProp(`pickup (${q.x},${q.y})`, q);
    if (pickupIds.has(q.id)) err(`pickup ${q.id}: 식별자가 같은 지도 안에서 겹친다`);
    pickupIds.add(q.id);
    if (!Number.isInteger(q.qty) || q.qty < 1 || q.qty > 99) err(`pickup ${q.id}: 개수는 1~99 여야 한다`);
  }
  for (const b of map.berries) {
    checkProp(`berry (${b.x},${b.y})`, b);
    if (!(b.item in BERRY_COLORS)) err(`berry (${b.x},${b.y}): 모르는 열매 '${b.item}'`);
  }
  // 다리: 가로·세로 한 줄(가운데 칸 1칸 이상), 지도 안, 서로 겹치지 않고, 끝 칸 바깥은 걸을 수 있고, 가운데 칸 밑은 막힌 칸이 아니고, 높이가 같다
  const bridgeSeen = new Set<string>();
  for (const b of map.bridges) {
    const label = `bridge ${b.axis} (${b.x1},${b.y1})-(${b.x2},${b.y2})`;
    const line = b.axis === "h" ? b.y1 === b.y2 && b.x2 - b.x1 >= 2 : b.x1 === b.x2 && b.y2 - b.y1 >= 2;
    if (!line) {
      err(`${label}: ${b.axis === "h" ? "가로" : "세로"} 한 줄이고 3칸 이상이어야 한다`);
      continue;
    }
    if (b.x1 < 0 || b.y1 < 0 || b.x2 >= W || b.y2 >= H) {
      err(`${label}: 칸이 지도 밖이다`);
      continue;
    }
    const heightsHere = new Set<number>();
    for (const c of bridgeCells(b)) {
      const k = cellOf(c.x, c.y);
      if (bridgeSeen.has(k)) err(`${label}: 칸 (${c.x},${c.y}) 이 다른 다리와 겹친다`);
      bridgeSeen.add(k);
      heightsHere.add(heightAt(scene, c.x, c.y));
      if (c.kind === "deck" && at(c.x, c.y) === "#") err(`${label}: 가운데 칸 (${c.x},${c.y}) 밑이 막힌 칸이다`);
    }
    if (heightsHere.size > 1) err(`${label}: 다리 칸은 모두 높이가 같아야 한다`);
    const before = b.axis === "h" ? { x: b.x1 - 1, y: b.y1 } : { x: b.x1, y: b.y1 - 1 };
    const after = b.axis === "h" ? { x: b.x2 + 1, y: b.y2 } : { x: b.x2, y: b.y2 + 1 };
    for (const o of [before, after]) {
      if (o.x < 0 || o.y < 0 || o.x >= W || o.y >= H) continue; // 지도 가장자리 밖은 연결이 맡는다
      if (!walk(o.x, o.y)) err(`${label}: 끝 칸 바깥 칸 (${o.x},${o.y}) 을 걸을 수 없다 ('${at(o.x, o.y)}')`);
    }
  }

  // 연결(끊김 없는 이어짐)
  const connCells: Pt[] = [];
  const connKeys = new Set<string>();
  for (const c of map.connects) {
    const label = `connect ${c.dir} ${c.from}-${c.to} -> ${c.target}`;
    const len = c.dir === "up" || c.dir === "down" ? W : H;
    if (c.from > c.to || c.from < 0 || c.to >= len) {
      err(`${label}: 칸 범위가 면 안에 없다 (0~${len - 1})`);
      continue;
    }
    if (c.target === map.id) err(`${label}: 자기 자신에 연결할 수 없다`);
    for (const p of connectionCells(c, W, H)) {
      connCells.push(p);
      connKeys.add(cellOf(p.x, p.y));
      if (!walkS(p.x, p.y)) err(`${label}: 가장자리 칸 (${p.x},${p.y}) 을 걸을 수 없다 ('${at(p.x, p.y)}')`);
    }
  }

  // 가장자리 칸이 걸을 수 있다면 연결이나 출구여야 한다(밖으로 걸어 나가 버리는 틈 방지)
  const exitKeys = new Set([...map.exits.flatMap((e) => exitCells(e).map((p) => cellOf(p.x, p.y))), ...map.warps.map((w) => cellOf(w.x, w.y))]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (x !== 0 && y !== 0 && x !== W - 1 && y !== H - 1) continue;
      const k = cellOf(x, y);
      if (walk(x, y) && !connKeys.has(k) && !exitKeys.has(k)) err(`가장자리 칸 (${x},${y}) 이 걸을 수 있는데 연결·출구가 아니다 ('${at(x, y)}')`);
    }

  // 턱: 들어가는 쪽 칸과 내려설 칸이 걸을 수 있어야 한다
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const ld = LEDGE_DIR[at(x, y)];
      if (!ld) continue;
      if (!walk(x - ld.x, y - ld.y)) err(`턱 (${x},${y}) 위쪽(들어가는 쪽) 칸을 걸을 수 없다`);
      if (!walk(x + ld.x, y + ld.y)) err(`턱 (${x},${y}) 내려설 칸 (${x + ld.x},${y + ld.y}) 을 걸을 수 없다`);
      if (scene.heights) {
        const hl = heightAt(scene, x, y);
        if (heightAt(scene, x - ld.x, y - ld.y) !== hl) err(`턱 (${x},${y}) 은 들어가는 쪽 칸과 높이가 같아야 한다`);
        if (heightAt(scene, x + ld.x, y + ld.y) > hl) err(`턱 (${x},${y}) 내려설 칸이 턱보다 높다`);
      }
    }

  // 계단: 세로로 이어진 한 줄이고, 위쪽 끝 바로 위·아래쪽 끝 바로 아래가 걸을 수 있으며 높이가 1 차이여야 한다. 계단 칸의 높이는 위쪽 단 높이.
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (at(x, y) !== "^" || at(x, y - 1) === "^") continue; // 줄 맨 위 칸에서 한 번만 본다
      let yb = y;
      while (at(x, yb + 1) === "^") yb++;
      const up = { x, y: y - 1 };
      const down = { x, y: yb + 1 };
      const where = `계단 (${x},${y}~${yb})`;
      if (!walk(up.x, up.y)) err(`${where}: 위쪽 끝 바로 위 칸 (${up.x},${up.y}) 을 걸을 수 없다`);
      if (!walk(down.x, down.y)) err(`${where}: 아래쪽 끝 바로 아래 칸 (${down.x},${down.y}) 을 걸을 수 없다`);
      const hu = heightAt(scene, up.x, up.y);
      const hd = heightAt(scene, down.x, down.y);
      if (Math.abs(hu - hd) !== 1) err(`${where}: 위(${hu})·아래(${hd}) 높이가 1 차이여야 한다`);
      for (let yy = y; yy <= yb; yy++) if (heightAt(scene, x, yy) !== Math.max(hu, hd)) err(`${where}: 계단 칸 (${x},${yy}) 높이는 위쪽 단 높이 ${Math.max(hu, hd)} 여야 한다`);
    }

  // 암벽오르기 암벽(rockclimb: 줄)마다 둘레의 걸을 수 있는 칸 묶음(기술이 생기기 전 표시용: 도달 검사만 이 묶음을 한 덩어리로 본다)
  const rockRings = rockClimbRings(map.rockClimbs, (x, y) => walkS(x, y));

  // 도달 가능성(BFS, 턱은 한 방향으로만 통과): 시작 칸과 각 연결 입구에서 모든 출구·문·연결 칸에 갈 수 있어야 한다
  const reach = (from: Pt): Set<string> => {
    const seen = new Set<string>([cellOf(from.x, from.y)]);
    const seenState = new Set<string>([`${from.x},${from.y},0`]);
    const queue: (Pt & { layer: Layer })[] = [{ ...from, layer: 0 }];
    while (queue.length > 0) {
      const c = queue.shift()!;
      // 폭포오르기: 파도타기 중 폭포 위·아래 물 줄은 서로 이어진 것으로 본다(런타임 fieldMove waterfall)
      if (map.surf)
        for (const f of map.waterfalls) {
          if (c.x < f.x0 || c.x > f.x1) continue;
          const to = c.y === f.y0 - 1 ? f.y1 + 1 : c.y === f.y1 + 1 ? f.y0 - 1 : null;
          if (to === null || seenState.has(`${c.x},${to},0`)) continue;
          seenState.add(`${c.x},${to},0`);
          seen.add(cellOf(c.x, to));
          queue.push({ x: c.x, y: to, layer: 0 });
        }
      // 암벽오르기(표시용): 암벽 둘레의 걸을 수 있는 칸끼리는 서로 이어진 것으로 본다
      for (const ring of rockRings) {
        if (!ring.has(cellOf(c.x, c.y))) continue;
        for (const k of ring) {
          if (seen.has(k)) continue;
          const [rx, ry] = k.split(",").map(Number) as [number, number];
          seenState.add(`${rx},${ry},0`);
          seen.add(k);
          queue.push({ x: rx, y: ry, layer: 0 });
        }
      }
      for (const d of ["right", "left", "down", "up"] as const) {
        const n = stepOnBridge(col, c.x, c.y, c.layer, d, scene.heights, map.surf, map.bridges);
        if (!n) continue;
        const ks = `${n.x},${n.y},${n.layer}`;
        if (seenState.has(ks)) continue;
        seenState.add(ks);
        seen.add(cellOf(n.x, n.y));
        queue.push(n);
      }
    }
    return seen;
  };
  const targets: { p: Pt; what: string }[] = [
    ...map.exits.flatMap((e) => exitCells(e).filter((c) => walk(c.x, c.y)).map((c) => ({ p: c, what: `출구 칸 (${c.x},${c.y})` }))),
    ...doorCells.map((dc) => ({ p: dc, what: `${dc.building} 의 문 (${dc.x},${dc.y})` })),
    ...connCells.filter((c) => walkS(c.x, c.y)).map((c) => ({ p: c, what: `연결 칸 (${c.x},${c.y})` })),
    ...map.warps.filter((w) => walk(w.x, w.y)).map((w) => ({ p: { x: w.x, y: w.y }, what: `워프 칸 (${w.x},${w.y})` })),
  ];
  const sources: { p: Pt; name: string }[] = [{ p: map.start, name: "시작 칸" }];
  for (const c of map.connects) {
    const first = connectionCells(c, W, H).find((p) => walkS(p.x, p.y));
    if (first) sources.push({ p: first, name: `연결(${c.dir} ${c.from}-${c.to}) 입구 (${first.x},${first.y})` });
  }
  // 워프로 들어오는 땅(사다리 방처럼 다른 지도에서만 들어가는 곳)은 그 워프 칸에서 닿는 것도 닿는 것으로 본다
  const viaWarp = new Set<string>();
  for (const w of map.warps) if (walk(w.x, w.y)) for (const k of reach({ x: w.x, y: w.y })) viaWarp.add(k);
  for (const s of sources) {
    if (!walkS(s.p.x, s.p.y)) continue;
    const seen = reach(s.p);
    for (const t of targets) if (!seen.has(cellOf(t.p.x, t.p.y)) && !viaWarp.has(cellOf(t.p.x, t.p.y))) err(`${s.name} 에서 ${t.what} 에 갈 수 없다`);
  }
  return errors;
}

/** 지도 여러 개의 검증 + 출구 짝(도착 칸 = 상대 출구 칸의 안쪽 한 칸). */
export function validateWorld(maps: GridMap[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const pickupIds = new Set<string>();
  for (const m of maps) {
    if (ids.has(m.id)) errors.push(`지도 id 중복: ${m.id}`);
    ids.add(m.id);
    errors.push(...validateMap(m));
    for (const q of m.pickups) {
      if (pickupIds.has(q.id)) errors.push(`[${m.id}] pickup ${q.id}: 다른 지도와 식별자가 겹친다`);
      pickupIds.add(q.id);
    }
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
  errors.push(...validateConnections(maps));
  errors.push(...validateWarps(maps));
  return errors;
}

// ---- 연결로 이어진 월드(순수 함수) ----

export interface WorldLayout {
  /** 지도 id -> 월드 좌표에서의 왼쪽 위 칸 */
  origins: Map<string, Pt>;
  /** 지도 id -> 이어진 덩어리 번호(서로 연결로 이어진 지도끼리 같은 번호) */
  groups: Map<string, number>;
  errors: string[];
}

const sizeOf = (m: GridMap) => ({ w: m.rows[0]?.length ?? 0, h: m.rows.length });

/**
 * 연결(connect)을 따라 지도들을 한 좌표계에 배치한다. 덩어리마다 첫 지도(maps 순서)가 (0,0).
 * 한 지도가 두 길로 다른 자리에 놓이거나, 놓인 지도끼리 겹치면 errors 에 적는다.
 */
export function layoutWorld(maps: GridMap[]): WorldLayout {
  const byId = new Map(maps.map((m) => [m.id, m]));
  const origins = new Map<string, Pt>();
  const groups = new Map<string, number>();
  const errors: string[] = [];
  // 한쪽에만 적힌 연결도 반대쪽에서 따라갈 수 있게 역방향을 더한다
  const conns = new Map<string, ConnectDef[]>(maps.map((m) => [m.id, [...m.connects]]));
  for (const m of maps)
    for (const c of m.connects) {
      const t = byId.get(c.target);
      if (t) conns.get(t.id)!.push({ dir: OPPOSITE[c.dir], from: c.from + c.offset, to: c.to + c.offset, target: m.id, offset: -c.offset });
    }
  let group = 0;
  for (const root of maps) {
    if (origins.has(root.id)) continue;
    origins.set(root.id, { x: 0, y: 0 });
    groups.set(root.id, group);
    const queue = [root];
    while (queue.length > 0) {
      const m = queue.shift()!;
      const o = origins.get(m.id)!;
      const { w, h } = sizeOf(m);
      for (const c of conns.get(m.id)!) {
        const t = byId.get(c.target);
        if (!t) continue; // 상대 지도 없음은 validateWorld 가 알린다
        const ts = sizeOf(t);
        let to: Pt;
        if (c.dir === "up") to = { x: o.x - c.offset, y: o.y - ts.h };
        else if (c.dir === "down") to = { x: o.x - c.offset, y: o.y + h };
        else if (c.dir === "left") to = { x: o.x - ts.w, y: o.y - c.offset };
        else to = { x: o.x + w, y: o.y - c.offset };
        const prev = origins.get(t.id);
        if (!prev) {
          origins.set(t.id, to);
          groups.set(t.id, group);
          queue.push(t);
        } else if (prev.x !== to.x || prev.y !== to.y) {
          errors.push(`지도 ${t.id} 가 연결에 따라 두 자리에 놓인다: (${prev.x},${prev.y}) 와 (${to.x},${to.y}) ([${m.id}] connect ${c.dir})`);
        }
      }
    }
    group++;
  }
  // 같은 덩어리 안에서 겹침 검사
  const placed = maps.filter((m) => origins.has(m.id));
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i]!;
      const b = placed[j]!;
      if (groups.get(a.id) !== groups.get(b.id)) continue;
      const oa = origins.get(a.id)!;
      const ob = origins.get(b.id)!;
      const sa = sizeOf(a);
      const sb = sizeOf(b);
      if (oa.x < ob.x + sb.w && ob.x < oa.x + sa.w && oa.y < ob.y + sb.h && ob.y < oa.y + sa.h) errors.push(`지도 ${a.id} 와 ${b.id} 가 월드에서 겹친다`);
    }
  return { origins, groups, errors };
}

/** 지도 안 칸 -> 월드 좌표. */
export function localToWorld(layout: WorldLayout, mapId: string, p: Pt): Pt | null {
  const o = layout.origins.get(mapId);
  return o ? { x: o.x + p.x, y: o.y + p.y } : null;
}

/** 월드 좌표 -> (어느 지도, 지도 안 좌표). 어느 지도에도 없으면 null. */
export function worldToLocal(layout: WorldLayout, maps: GridMap[], p: Pt): { mapId: string; x: number; y: number } | null {
  for (const m of maps) {
    const o = layout.origins.get(m.id);
    if (!o) continue;
    const { w, h } = sizeOf(m);
    if (p.x >= o.x && p.y >= o.y && p.x < o.x + w && p.y < o.y + h) return { mapId: m.id, x: p.x - o.x, y: p.y - o.y };
  }
  return null;
}

/**
 * 연결을 따라 이웃 찾기: (mapId, x, y)에서 dir 로 한 칸 옮긴 자리.
 * 지도 안이면 같은 지도, 가장자리를 넘어가면 연결 범위 안일 때 이웃 지도의 맞은편 칸. 연결이 없으면 null.
 * 충돌(막힘·턱)은 판단하지 않는다.
 */
export function stepAcross(maps: GridMap[], mapId: string, p: Pt, dir: Dir): { mapId: string; x: number; y: number } | null {
  const m = maps.find((q) => q.id === mapId);
  if (!m) return null;
  const { w, h } = sizeOf(m);
  const v = DIR_VEC[dir];
  const nx = p.x + v.x;
  const ny = p.y + v.y;
  if (nx >= 0 && ny >= 0 && nx < w && ny < h) return { mapId, x: nx, y: ny };
  if (dir === "up" && ny >= 0) return null;
  const along = dir === "up" || dir === "down" ? p.x : p.y;
  for (const c of m.connects) {
    if (c.dir !== dir || along < c.from || along > c.to) continue;
    const t = maps.find((q) => q.id === c.target);
    if (!t) return null;
    const ts = sizeOf(t);
    const a = along + c.offset;
    if (dir === "up") return { mapId: t.id, x: a, y: ts.h - 1 };
    if (dir === "down") return { mapId: t.id, x: a, y: 0 };
    if (dir === "left") return { mapId: t.id, x: ts.w - 1, y: a };
    return { mapId: t.id, x: 0, y: a };
  }
  return null;
}

/** 이 지도에 연결로 붙은 이웃 지도 id(중복 없이). */
export function connectedNeighbors(map: GridMap): string[] {
  return [...new Set(map.connects.map((c) => c.target))];
}

/**
 * 여러 지도 장면을 월드 배치대로 한 장면으로 합친다(이어 붙인 큰 그림용).
 * covered[y][x] 는 어느 지도가 덮은 칸인지. 덮이지 않은 칸은 기본 풀이다.
 */
export function mergeScenes(placements: { scene: TownScene; origin: Pt }[]): { scene: TownScene; covered: boolean[][]; offset: Pt } {
  const minX = Math.min(...placements.map((p) => p.origin.x));
  const minY = Math.min(...placements.map((p) => p.origin.y));
  const maxX = Math.max(...placements.map((p) => p.origin.x + p.scene.w));
  const maxY = Math.max(...placements.map((p) => p.origin.y + p.scene.h));
  const W = maxX - minX;
  const H = maxY - minY;
  const scene: TownScene = {
    w: W,
    h: H,
    ground: Array.from({ length: H }, () => Array<PaletteId>(W).fill("grass")),
    auto: Array.from({ length: H }, () => Array<PaletteId | null>(W).fill(null)),
    decals: [],
    stretches: [],
    objects: [],
    ledges: [],
    heights: Array.from({ length: H }, () => Array<number>(W).fill(0)),
    bgs: [],
  };
  const covered = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
  for (const { scene: s, origin } of placements) {
    const ox = origin.x - minX;
    const oy = origin.y - minY;
    for (let y = 0; y < s.h; y++)
      for (let x = 0; x < s.w; x++) {
        scene.ground[oy + y]![ox + x] = s.ground[y]![x]!;
        scene.auto[oy + y]![ox + x] = s.auto[y]![x] ?? null;
        scene.heights![oy + y]![ox + x] = s.heights?.[y]?.[x] ?? 0;
        covered[oy + y]![ox + x] = true;
      }
    for (const d of s.decals) scene.decals.push({ ...d, x: d.x + ox, y: d.y + oy });
    for (const t of s.stretches) scene.stretches.push({ ...t, x: t.x + ox, y: t.y + oy });
    for (const o of s.objects) scene.objects.push({ ...o, x: o.x + ox, y: o.y + oy });
    for (const l of s.ledges ?? []) scene.ledges!.push({ ...l, x: l.x + ox, y: l.y + oy });
    for (const b of s.bgs ?? []) scene.bgs!.push({ ...b, x: b.x + ox, y: b.y + oy });
  }
  return { scene, covered, offset: { x: minX, y: minY } };
}

/** 연결 짝(상대 지도·반대 방향·같은 칸 범위·오프셋 부호 반대)과 경계 칸 대응, 월드 배치. */
export function validateConnections(maps: GridMap[]): string[] {
  const errors: string[] = [];
  const byId = new Map(maps.map((m) => [m.id, m]));
  const okGrid = (m: GridMap) => m.rows.length > 0 && m.rows.every((r) => r.length === m.rows[0]!.length);
  const cols = new Map<string, string[]>();
  const colOf = (m: GridMap): string[] | null => {
    if (!okGrid(m)) return null;
    let c = cols.get(m.id);
    if (!c) {
      try {
        c = buildCollision(mapToScene(m));
      } catch {
        return null; // 장면 오류는 validateMap 이 알린다
      }
      cols.set(m.id, c);
    }
    return c;
  };
  for (const m of maps) {
    if (!okGrid(m)) continue;
    const { w, h } = sizeOf(m);
    for (const c of m.connects) {
      const label = `[${m.id}] connect ${c.dir} ${c.from}-${c.to} -> ${c.target}`;
      const t = byId.get(c.target);
      if (!t) {
        errors.push(`${label}: 상대 지도가 없다`);
        continue;
      }
      if (!okGrid(t)) continue;
      const back = t.connects.find((b) => b.target === m.id && b.dir === OPPOSITE[c.dir] && b.from === c.from + c.offset && b.to === c.to + c.offset);
      if (!back) {
        errors.push(`${label}: 상대 지도 ${t.id} 에 짝(connect ${OPPOSITE[c.dir]} ${c.from + c.offset}-${c.to + c.offset} -> ${m.id} ${c.offset === 0 ? "0" : -c.offset > 0 ? "+" + -c.offset : -c.offset})이 없다`);
        continue;
      }
      if (back.offset !== -c.offset) errors.push(`${label}: 상대 지도의 오프셋이 ${back.offset} 인데 ${-c.offset} 이어야 한다`);
      const a = colOf(m);
      const b = colOf(t);
      if (!a || !b) continue;
      const { w: tw, h: th } = sizeOf(t);
      const mine = connectionCells(c, w, h);
      const theirs = connectionCells(back, tw, th);
      for (let k = 0; k < mine.length; k++) {
        const p = mine[k]!;
        const q = theirs[k];
        if (!q) break;
        if (q.x < 0 || q.y < 0 || q.x >= tw || q.y >= th || p.x < 0 || p.y < 0 || p.x >= w || p.y >= h) continue; // 범위 오류는 validateMap
        const okA = WALKABLE.has(a[p.y]![p.x]!) || (m.surf && a[p.y]![p.x] === "~");
        const okB = WALKABLE.has(b[q.y]![q.x]!) || (t.surf && b[q.y]![q.x] === "~");
        if (!okA || !okB) errors.push(`${label}: 경계 칸 (${p.x},${p.y}) <-> ${t.id} (${q.x},${q.y}) 이 이어 걸을 수 없다 ('${a[p.y]![p.x]}' / '${b[q.y]![q.x]}')`);
      }
    }
  }
  errors.push(...layoutWorld(maps.filter(okGrid)).errors);
  return errors;
}

// ---- 워프(순간 이동) ----

/** (지도 id, 칸) 에 걸어 도착하면 이동하는 워프. 없으면 null. */
export function warpAt(maps: GridMap[], mapId: string, p: Pt): WarpDef | null {
  const m = maps.find((q) => q.id === mapId);
  return m?.warps.find((w) => w.x === p.x && w.y === p.y) ?? null;
}

/**
 * 워프 검증: 대상 지도와 도착 칸(걸을 수 있고 워프 칸이 아님), 그리고 연결·워프로 이어진 지도 덩어리 안에서
 * 모든 지도의 시작 칸끼리 서로 걸어(연결 + 워프 칸 밟기) 닿을 수 있는지. 워프가 없는 덩어리는 보지 않는다.
 */
export function validateWarps(maps: GridMap[]): string[] {
  const errors: string[] = [];
  if (!maps.some((m) => m.warps.length > 0)) return errors;
  const byId = new Map(maps.map((m) => [m.id, m]));
  const okGrid = (m: GridMap) => m.rows.length > 0 && m.rows.every((r) => r.length === m.rows[0]!.length);
  const cols = new Map<string, string[]>();
  const colOf = (m: GridMap): string[] | null => {
    if (!okGrid(m)) return null;
    let c = cols.get(m.id);
    if (!c) {
      try {
        c = buildCollision(mapToScene(m));
      } catch {
        return null;
      }
      cols.set(m.id, c);
    }
    return c;
  };
  for (const m of maps) {
    for (const w of m.warps) {
      const label = `[${m.id}] warp (${w.x},${w.y}) -> ${w.target} ${w.to.x},${w.to.y}`;
      const t = byId.get(w.target);
      if (!t) {
        errors.push(`${label}: 대상 지도가 없다`);
        continue;
      }
      const tc = colOf(t);
      if (!tc) continue;
      const { w: tw, h: th } = sizeOf(t);
      if (w.to.x < 0 || w.to.y < 0 || w.to.x >= tw || w.to.y >= th) {
        errors.push(`${label}: 도착 칸이 대상 지도 밖이다`);
        continue;
      }
      if (!WALKABLE.has(tc[w.to.y]![w.to.x]!)) errors.push(`${label}: 도착 칸을 걸을 수 없다 ('${tc[w.to.y]![w.to.x]}')`);
      if (t.warps.some((b) => b.x === w.to.x && b.y === w.to.y)) errors.push(`${label}: 도착 칸이 대상 지도의 워프 칸이라 왔다갔다 한다`);
    }
  }

  // 덩어리(연결·워프를 이웃으로 본다)
  const parent = new Map<string, string>(maps.map((m) => [m.id, m.id]));
  const find = (a: string): string => {
    while (parent.get(a) !== a) a = parent.get(a)!;
    return a;
  };
  const join = (a: string, b: string) => {
    if (parent.has(a) && parent.has(b)) parent.set(find(a), find(b));
  };
  for (const m of maps) {
    for (const c of m.connects) join(m.id, c.target);
    for (const w of m.warps) join(m.id, w.target);
  }

  // 칸 단위 BFS 번호
  const base = new Map<string, number>();
  let total = 0;
  for (const m of maps) {
    base.set(m.id, total);
    total += okGrid(m) ? sizeOf(m).w * sizeOf(m).h : 0;
  }
  const nodeOf = (id: string, p: Pt) => base.get(id)! + p.y * sizeOf(byId.get(id)!).w + p.x;
  const reachFrom = (rootMap: GridMap): Set<number> => {
    const seen = new Set<number>();
    const queue: { id: string; x: number; y: number }[] = [{ id: rootMap.id, ...rootMap.start }];
    seen.add(nodeOf(rootMap.id, rootMap.start));
    const push = (id: string, x: number, y: number) => {
      const k = nodeOf(id, { x, y });
      if (seen.has(k)) return;
      seen.add(k);
      queue.push({ id, x, y });
    };
    const rockRingCache = new Map<string, Set<string>[]>();
    for (let qi = 0; qi < queue.length; qi++) {
      const cur = queue[qi]!;
      const m = byId.get(cur.id)!;
      const col = colOf(m);
      if (!col) continue;
      const { w, h } = sizeOf(m);
      if (m.surf)
        for (const f of m.waterfalls) {
          if (cur.x < f.x0 || cur.x > f.x1) continue;
          const to = cur.y === f.y0 - 1 ? f.y1 + 1 : cur.y === f.y1 + 1 ? f.y0 - 1 : null;
          if (to !== null) push(cur.id, cur.x, to); // 폭포오르기: 폭포 위·아래 물 줄
        }
      // 암벽오르기(표시용): 암벽 둘레의 걸을 수 있는 칸끼리 이어진 것으로 본다
      if (m.rockClimbs.length > 0) {
        let rings = rockRingCache.get(m.id);
        if (!rings) {
          const walkHere = (x: number, y: number) => {
            const ch = col[y]?.[x];
            return ch !== undefined && (WALKABLE.has(ch) || (m.surf === true && ch === "~"));
          };
          rings = rockClimbRings(m.rockClimbs, walkHere);
          rockRingCache.set(m.id, rings);
        }
        for (const ring of rings) {
          if (!ring.has(`${cur.x},${cur.y}`)) continue;
          for (const k of ring) {
            const [rx, ry] = k.split(",").map(Number) as [number, number];
            push(cur.id, rx, ry);
          }
        }
      }
      for (const d of ["right", "left", "down", "up"] as const) {
        const n = stepOnGrid(col, cur.x, cur.y, d, undefined, m.surf);
        if (n) {
          push(cur.id, n.x, n.y);
          continue;
        }
        const v = DIR_VEC[d];
        const nx = cur.x + v.x;
        const ny = cur.y + v.y;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h) continue;
        if (!WALKABLE.has(col[cur.y]![cur.x]!) && !(m.surf && col[cur.y]![cur.x] === "~")) continue;
        const a = stepAcross(maps, cur.id, cur, d);
        if (!a || a.mapId === cur.id) continue;
        const tc = colOf(byId.get(a.mapId)!);
        const tm = byId.get(a.mapId)!;
        const tch = tc?.[a.y]?.[a.x] ?? "#";
        if (tc && (WALKABLE.has(tch) || (tm.surf && tch === "~"))) push(a.mapId, a.x, a.y);
      }
      const warp = m.warps.find((q) => q.x === cur.x && q.y === cur.y);
      if (warp && byId.has(warp.target)) {
        const tc = colOf(byId.get(warp.target)!);
        if (tc && WALKABLE.has(tc[warp.to.y]?.[warp.to.x] ?? "#")) push(warp.target, warp.to.x, warp.to.y);
      }
    }
    return seen;
  };
  const comps = new Map<string, GridMap[]>();
  for (const m of maps) {
    if (!okGrid(m) || !colOf(m)) continue;
    const r = find(m.id);
    comps.set(r, [...(comps.get(r) ?? []), m]);
  }
  for (const members of comps.values()) {
    if (members.length < 2 || !members.some((m) => m.warps.length > 0)) continue;
    for (const from of members) {
      if (!WALKABLE.has(colOf(from)![from.start.y]?.[from.start.x] ?? "#")) continue;
      const seen = reachFrom(from);
      for (const to of members) if (to !== from && !seen.has(nodeOf(to.id, to.start))) errors.push(`${from.id} 의 시작 칸에서 연결·워프로 ${to.id} 의 시작 칸에 갈 수 없다`);
    }
  }
  return errors;
}

/**
 * 월드 전체 배치: layoutWorld 의 덩어리 가운데, 기준 지도(mainId)의 덩어리에서 워프로 닿는 덩어리를 찾아
 * 기준 덩어리 오른쪽에 위가 맞게 차례로 놓는다(덩어리 사이 gap 칸, 한 줄이 maxRowWidth 칸을 넘으면 다음 줄). 워프로 닿지 않는 지도는 origins 에 없다.
 */
export function layoutAll(maps: GridMap[], mainId: string, gap = 20, maxRowWidth = 320): WorldLayout {
  const base = layoutWorld(maps);
  const errors = [...base.errors];
  const mainGroup = base.groups.get(mainId);
  if (mainGroup === undefined) return { origins: new Map(), groups: new Map(), errors: [...errors, `기준 지도 ${mainId} 가 없다`] };
  // 워프로 닿는 덩어리(발견 순서)
  const order = [mainGroup];
  for (let qi = 0; qi < order.length; qi++)
    for (const m of maps) {
      if (base.groups.get(m.id) !== order[qi]) continue;
      for (const target of [...m.warps.map((w) => w.target), ...m.orderLinks]) {
        const g = base.groups.get(target);
        if (g !== undefined && !order.includes(g)) order.push(g);
      }
    }
  const origins = new Map<string, Pt>();
  const groups = new Map<string, number>();
  let nextX = 0;
  let rowY = 0;
  let rowH = 0;
  const pinned: GridMap[] = [];
  for (const g of order) {
    const members = maps.filter((m) => base.groups.get(m.id) === g);
    const pin = members.find((m) => m.pin)?.pin;
    if (pin) {
      // 고정 덩어리: 순서·줄바꿈 계산에 끼지 않아 다른 덩어리의 자리를 바꾸지 않는다.
      const pminX = Math.min(...members.map((m) => base.origins.get(m.id)!.x));
      const pminY = Math.min(...members.map((m) => base.origins.get(m.id)!.y));
      for (const m of members) {
        const o = base.origins.get(m.id)!;
        origins.set(m.id, { x: o.x - pminX + pin.x, y: o.y - pminY + pin.y });
        groups.set(m.id, g);
        pinned.push(m);
      }
      continue;
    }
    const minX = Math.min(...members.map((m) => base.origins.get(m.id)!.x));
    const minY = Math.min(...members.map((m) => base.origins.get(m.id)!.y));
    const maxX = Math.max(...members.map((m) => base.origins.get(m.id)!.x + sizeOf(m).w));
    const maxY = Math.max(...members.map((m) => base.origins.get(m.id)!.y + sizeOf(m).h));
    // 한 줄이 maxRowWidth 칸을 넘으면 다음 줄로 내려 놓는다(바닥 그림 한 장이 웹뷰의 이미지 크기 한도(16384px)를 넘지 않게)
    if (nextX > 0 && nextX + (maxX - minX) > maxRowWidth) {
      nextX = 0;
      rowY += rowH + gap;
      rowH = 0;
    }
    for (const m of members) {
      const o = base.origins.get(m.id)!;
      origins.set(m.id, { x: o.x - minX + nextX, y: o.y - minY + rowY });
      groups.set(m.id, g);
    }
    nextX += maxX - minX + gap;
    rowH = Math.max(rowH, maxY - minY);
  }
  // 고정 덩어리가 다른 지도와 겹치면 알린다.
  for (const a of pinned) {
    const oa = origins.get(a.id)!;
    const sa = sizeOf(a);
    for (const b of maps) {
      const ob = origins.get(b.id);
      if (!ob || b === a || (pinned.includes(b) && maps.indexOf(b) < maps.indexOf(a))) continue;
      const sb = sizeOf(b);
      if (oa.x < ob.x + sb.w && ob.x < oa.x + sa.w && oa.y < ob.y + sb.h && ob.y < oa.y + sa.h) errors.push(`고정 지도 ${a.id} 가 월드에서 ${b.id} 와 겹친다`);
    }
  }
  return { origins, groups, errors };
}
