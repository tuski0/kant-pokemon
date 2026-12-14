// 이스터에그 ④ 보물찾기(2026-12-14): 광장 표지판에서 첫 단서를 얻고, 단서가 가리키는 자리를 바라보고 A 로 조사하면 다음 단서가 나온다.
// 순서대로만 찾을 수 있고 진행(progress)은 서버에 저장한다. 마지막 자리에서 환상의 포켓몬 뮤 Lv.5 + 이로치 확정 알 1개(계정당 한 번).
export const TREASURE_PATH = "/treasure";
export const TREASURE_SEARCH_PATH = "/treasure/search";
export const TREASURE_MEW_ID = 151;
export const TREASURE_MEW_LEVEL = 5;

/** 조사 칸. map·x·y 는 그 지도 안 칸 좌표(월드 좌표는 world.json 의 지도 위치를 더한다). 칸 하나를 바라보고 A. */
export interface TreasureSpot {
  map: string;
  x: number;
  y: number;
}
/** 0 = 광장 표지판(시작), 1~5 = 가운데 단서, 6 = 보물이 묻힌 자리. 번호 순서대로만 찾을 수 있다. */
export const TREASURE_SPOTS: readonly TreasureSpot[] = [
  { map: "plaza", x: 20, y: 24 },
  { map: "tc-1", x: 11, y: 46 },
  { map: "tc-town", x: 12, y: 20 },
  { map: "tc-cave-1", x: 10, y: 37 },
  { map: "jh-town", x: 37, y: 15 },
  { map: "jh-1", x: 50, y: 14 },
  { map: "plaza", x: 31, y: 25 },
];

/** 칸 번호별 찾았을 때의 문장(0 = 표지판 첫 단서, 6 = 보물). */
export const TREASURE_CLUES: readonly string[] = [
  "표지판 뒷면에 낡은 쪽지가 붙어 있다. '첫 모험은 광장에서 남서쪽 길로 시작된다. 두 곳을 잇는 길 팻말 밑, 흙이 살짝 들떠 있는 곳을 살펴라.'",
  "흙 속에서 쪽지가 나왔다. '잘했다. 이제 시작의 마을로 가라. 서쪽 연못, 하늘을 비추는 물가에 다음 쪽지가 있다.'",
  "물가에서 쪽지를 주웠다. '이번엔 어둠 속이다. 마을 위 산의 동굴, 들어서자 보이는 외로운 바위 곁을 더듬어라.'",
  "바위 곁에 쪽지가 끼워져 있다. '용케 찾았구나. 흔들리는 옛 탑이 선 마을로 가라. 탑 앞 팻말 아래 마당에서 기다리겠다.'",
  "마당 흙 속에서 쪽지가 나왔다. '탑의 마을에서 동쪽 길을 따라가라. 어둠으로 이어지는 동굴 팻말 밑을 보라.'",
  "마지막 쪽지다. '이제 돌아갈 시간. 모든 길이 모이는 광장, 남동쪽 길목 팻말 위 땅 속에 보물이 잠들어 있다.'",
  "땅 속에서 낡은 상자가 나왔다! 안에는 반짝이는 알이 들어 있었다. 그때 상자 밑에서 무언가 튀어나왔다. 환상의 포켓몬 뮤다!",
];
export const TREASURE_STEPS = TREASURE_SPOTS.length;

export interface TreasureResponse {
  /** 찾은 칸 수(0 = 아직 시작 전, TREASURE_STEPS = 끝). 다음에 조사할 칸 번호도 이 값이다. */
  progress: number;
}
export interface TreasureSearchResponse {
  ok: true;
  /** found = 이번에 찾았다(다음 단서·보물), again = 이미 찾은 칸(문장만 다시), nothing = 아직 이 칸 차례가 아니다(반응 없음) */
  status: "found" | "again" | "nothing";
  spot: number;
  progress: number;
  /** 보물을 이번에 받았을 때만 */
  reward?: { mew: { speciesId: number; level: number; shiny: boolean }; shinyEgg: true };
}
/** 오류: invalid_spot 400, too_far 400, battle_active·duel_active·trade_active 409. */
