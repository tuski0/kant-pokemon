/** GET /health 응답 계약. 서버·운영자 웹·데스크톱이 함께 사용한다. */
export interface HealthResponse {
  status: "ok" | "error";
  /** 서버 시각 (ISO 8601) */
  time: string;
  db: {
    ok: boolean;
    /** 적용된 마이그레이션 중 가장 큰 버전. DB가 닫혀 있으면 null */
    schemaVersion: number | null;
  };
}

export const HEALTH_PATH = "/health";
export const DEFAULT_SERVER_PORT = 3001;
export const DEFAULT_API_BASE_URL = `http://localhost:${DEFAULT_SERVER_PORT}`;

// ---- 입력 횟수 동기화 (Authorization: Bearer 토큰의 계정 기준) ----
/** 보유할 수 있는 입력 횟수 상한 */
export const MAX_INPUT_BALANCE = 60_000;
export const INPUT_SYNC_PATH = "/input/sync";
export const INPUT_BALANCE_PATH = "/input/balance";

/** 로컬에서 센 증가분을 묶어 보낸다. batchId 가 같으면 서버는 한 번만 더한다. */
export interface InputSyncRequest {
  batchId: string;
  delta: number;
}

export interface InputSyncResponse {
  /** 반영 후 서버 잔액 */
  balance: number;
  /** 이번 요청에서 실제로 더한 양 */
  accepted: number;
  /** 상한(60,000)이나 속도 제한 때문에 버린 양 */
  rejected: number;
  /** 이미 처리한 batchId 의 재전송이면 true (잔액은 변하지 않음) */
  duplicate: boolean;
}

export interface InputBalanceResponse {
  balance: number;
}

// ---- 계정과 세션 ----
export const AUTH_LOGIN_PATH = "/auth/login";
export const AUTH_LOGOUT_PATH = "/auth/logout";
export const AUTH_ME_PATH = "/auth/me";

export type AccountRole = "player" | "admin";

export interface AccountInfo {
  id: string;
  loginId: string;
  role: AccountRole;
}

export interface LoginRequest {
  loginId: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  account: AccountInfo;
}

export interface MeResponse {
  account: AccountInfo;
}

// ---- 초대 코드·가입·비밀번호 재설정 ----
export const AUTH_SIGNUP_PATH = "/auth/signup";
export const AUTH_RESET_PASSWORD_PATH = "/auth/reset-password";
export const ADMIN_INVITES_PATH = "/admin/invites";
export const ADMIN_ACCOUNTS_PATH = "/admin/accounts";
/** 계정 id 를 넣어 경로를 만든다. 서버 라우트는 `/admin/accounts/:id/reset-code`. */
export const adminAccountPath = (accountId: string) => `${ADMIN_ACCOUNTS_PATH}/${accountId}`;
export const adminResetCodePath =(accountId: string) => `${ADMIN_ACCOUNTS_PATH}/${accountId}/reset-code`;

export interface SignupRequest {
  inviteCode: string;
  loginId: string;
  password: string;
}

export interface ResetPasswordRequest {
  loginId: string;
  resetCode: string;
  newPassword: string;
}

export interface InviteCreateResponse {
  /** 표시 형식 `ABCD-EFGH` */
  code: string;
  createdAt: number;
}

export interface InviteListItem {
  code: string;
  createdAt: number;
  usedAt: number | null;
  usedByLoginId: string | null;
}

export interface AdminAccountItem {
  id: string;
  loginId: string;
  role: AccountRole;
  createdAt: number;
}

export interface ResetCodeResponse {
  code: string;
}

// ---- WebSocket (/ws) ----
export const WS_PATH = "/ws";
/** 같은 계정이 다른 곳에서 로그인했다. 이 접속은 끊긴다. */
export const WS_CLOSE_SESSION_REPLACED = 4001;
/** 토큰 무효, 인증 시간 초과, 로그아웃, 비밀번호 재설정. */
export const WS_CLOSE_SESSION_INVALID = 4002;
/** 연결 후 첫 메시지를 이 시간 안에 보내야 한다. */
export const WS_AUTH_TIMEOUT_MS = 5000;
/** 서버가 ping 프레임을 보내는 간격. */
export const WS_PING_INTERVAL_MS = 30_000;

/** pause/resume: 화면 잠금·절전 시작/끝. 인증 직후 기본은 resume 상태다. */
export type WsClientMessage =
  | { type: "auth"; token: string }
  | { type: "ping" }
  | { type: "pause" }
  | { type: "resume" }
  | ({ type: "pos" } & PresencePos)
  /** 건물 안에 들어가 다른 플레이어 화면에서 사라진다(나오면 다시 pos 를 보낸다). */
  | { type: "pos_hide" }
  /** 지난 0.5초 동안 친 입력 횟수(숫자만). 서버가 접속 중인 친구에게 넘겨 친구 창을 흔든다. */
  | { type: "keys"; n: number };

// ---- 다른 플레이어 보기(필드 위치 중계, 서버 메모리에만 둔다) ----
/** 이 거리(칸, 가로·세로 중 큰 쪽) 안의 플레이어끼리만 서로 보인다. */
export const PRESENCE_RANGE = 24;
export const PRESENCE_MAX_COORD = 1023;
export type PresenceMode = "walk" | "run" | "bike" | "surf";
export type PresenceDir = "up" | "down" | "left" | "right";
/** x,y = 걷기 시작한 칸의 도착 칸(제자리면 지금 칸), ms = 그 한 칸에 걸리는 시간(0 = 서 있음). */
export interface PresencePos {
  x: number;
  y: number;
  dir: PresenceDir;
  mode: PresenceMode;
  ms: number;
}
export type PresenceWsMessage =
  | ({ type: "presence"; id: string; name: string; trainer: string | null } & PresencePos)
  | { type: "presence_leave"; id: string };

/** 친구가 친 입력 횟수(그 친구의 친구 창을 흔든다). id 는 roster 의 id. 키 내용은 없다. */
export type KeysWsMessage = { type: "keys"; id: string; n: number };
/** 한 번에 넘기는 입력 횟수 상한(서버가 자른다)과 같은 계정의 최소 간격(ms). */
export const KEYS_RELAY_MAX = 20;
export const KEYS_RELAY_MIN_GAP_MS = 250;

export type WsServerMessage =
  | { type: "ready"; account: AccountInfo }
  | { type: "session_replaced" }
  | { type: "session_invalid" }
  | { type: "pong" }
  | ({ type: "box" } & BoxState)
  /** 시간 경험치로 레벨이 오른 포켓몬(evolve: 지금 진화할 수 있다) */
  /** 지금 접속 중인 다른 플레이어와 그 대표 포켓몬(내 바탕화면에 같이 띄운다). 나는 빼고 보낸다. */
  | { type: "roster"; players: RosterEntry[] }
  /** 다른 플레이어가 내 상자를 대신 열어 준 결과(내 보유 목록에 이미 들어 있다). */
  | { type: "box_gift"; byName: string; reward: BoxReward }
  | { type: "time_levelup"; ups: { nameKo: string; level: number; evolve: boolean }[] };

export interface RosterEntry {
  id: string;
  /** 트레이너 이름(없으면 로그인 ID) */
  name: string;
  /** 대표 포켓몬 도감 번호 */
  speciesId: number;
  /** 대표 포켓몬 모양(안농 글자). 없으면 기본 모양 */
  form?: string;
  /** 대표 포켓몬이 이로치(친구 창이 이로치 그림을 쓴다). 아니면 없음 */
  shiny?: boolean;
  /** 이 사람이 열지 않은 상자를 가지고 있다(친구가 대신 열어 줄 수 있다). */
  hasBox: boolean;
  /** 은빛산 정상의 레드를 이긴 적이 있다(이스터에그 ②, 친구 창 칭호). 아니면 없음 */
  redBeaten?: true;
}

// ---- 상자 시간 (서버가 유효 실행 시간을 잰다) ----
export const BOX_PATH = "/box";
/** 상자 지급 간격 기본값(20분). 서버 환경 변수 BOX_INTERVAL_MS 로 줄일 수 있다. */
export const DEFAULT_BOX_INTERVAL_MS = 20 * 60 * 1000;

export interface BoxState {
  hasBox: boolean;
  /** 현재 상자를 향해 쌓인 시간(응답을 만든 순간 기준). 상자 보유 중에는 0. */
  progressMs: number;
  intervalMs: number;
  /** 지금 시간이 흐르는 중인가. */
  running: boolean;
}
export type BoxResponse = BoxState;

// ---- 마을 ----
export const TOWNS_PATH = "/towns";
export const TOWN_PATH = "/town";
export interface TownItem {
  generation: number;
  nameKo: string;
}
export interface TownsResponse {
  towns: TownItem[];
  selected: number;
}
export interface TownSelectRequest {
  generation: number;
}
export interface TownSelectResponse {
  selected: number;
}

// ---- 스타팅 선택과 보유 개체 (참가자 전용, Authorization: Bearer) ----
export const STARTER_PATH = "/starter";
export const STARTER_REROLL_PATH = "/starter/reroll";
export const STARTER_CHOOSE_PATH = "/starter/choose";
export const CREATURES_PATH = "/creatures";
/** 2세대 열기 선물(2026-11-26): 이미 가입해 스타팅을 고른 계정이 2세대 스타팅 3마리 중 1마리를 한 번 받는다. */
export const GIFT_STARTER_PATH = "/gift/starter";
export const GIFT_STARTER_CHOOSE_PATH = "/gift/starter/choose";
/** none = 받을 선물 없음(신규 가입자 등), available = 고를 수 있음, claimed = 이미 받음. */
export type GiftResponse =
  | { status: "none" }
  | { status: "claimed" }
  | { status: "available"; candidates: Candidate[] };
/** 스프라이트 경로. 인증 없음. id 는 1~1025 정수. */
export const spritePath = (speciesId: number) => `/sprites/${speciesId}.png`;
/** 스타팅 리롤은 없다(2026-11-20, 2026-11-23 결정: 2세대를 열어도 6마리 중 서로 다른 3마리를 무작위로 보여 주고 다시 뽑지 않는다). */
export const MAX_STARTER_REROLLS = 0;

export interface TypeRef {
  id: number;
  nameKo: string;
}

export interface StatValues {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

export interface Candidate {
  speciesId: number;
  nameKo: string;
  types: TypeRef[];
}

export interface Creature {
  id: string;
  speciesId: number;
  nameKo: string;
  level: number;
  exp: number;
  /** 현재 레벨이 시작되는 누적 경험치(원작 성장 그룹 표). 경험치 막대의 0%. */
  levelBaseExp: number;
  /** 다음 레벨이 시작되는 누적 경험치. 최대 레벨이면 null. 경험치 막대의 100%. */
  expToNext: number | null;
  types: TypeRef[];
  nature: { id: number; nameKo: string };
  ability: { id: number; nameKo: string; hidden: boolean };
  ivs: StatValues;
  evs: StatValues;
  /** 9세대 공식으로 계산한 실제 능력치(레벨·종족값·개체값·노력값·성격 반영). */
  stats: StatValues;
  acquiredVia: "starter" | "box" | "wild" | "egg";
  /** 이로치(1/100, 획득 순간 서버가 추첨). 모습만 다르다. */
  shiny?: boolean;
  /** 모양(안농 글자 a~z·exclamation·question). 없으면 기본 모양. 그림만 다르다. */
  form?: string;
  /** 교환으로 받았으면 true(없으면 직접 얻은 것) */
  traded?: boolean;
  /** 교환으로 받은 포켓몬의 원래 주인(어버이) 트레이너 이름 */
  originalTrainerName?: string | null;
  createdAt: number;
  /** 지금 체력과 상태이상(전투 뒤에도 남는다). 센터·회복 물건으로 회복한다. */
  hp: number;
  status: string | null;
}

export type StarterResponse =
  | { status: "choosing"; candidates: Candidate[]; rerollsLeft: number }
  | { status: "done" };

export interface StarterChooseRequest {
  speciesId: number;
}

export interface StarterChooseResponse {
  creature: Creature;
}

/** 파티 최대 칸 수, 박스 한 개의 칸 수, 박스 번호 상한. */
export const PARTY_SIZE = 6;
export const BOX_SIZE = 30;
export const MAX_BOX_COUNT = 50;
export const CREATURES_MOVE_PATH = "/creatures/move";
export const CREATURES_REPRESENTATIVE_PATH = "/creatures/representative";

export interface CreaturesResponse {
  /** 대표 = 파티 1번(party[0]). */
  representativeId: string | null;
  creatures: Creature[];
  /** 파티 순서대로 개체 id (최대 6, 빈틈 없음). */
  party: string[];
  /** 박스들. box 는 1부터, slots 는 30칸(빈칸 null). 마지막 박스 뒤에 빈 박스 하나가 이어질 수 있다. */
  boxes: { box: number; slots: (string | null)[] }[];
}

export type CreaturePlace = { kind: "party"; slot: number } | { kind: "box"; box: number; slot: number };
export interface CreatureMoveRequest {
  creatureId: string;
  to: CreaturePlace;
}
export interface CreatureRepresentativeRequest {
  creatureId: string;
}

// ---- 상자 개봉 ----
export const BOX_OPEN_PATH = "/box/open";
export const INVENTORY_PATH = "/inventory";
/** 상자 한 개를 여는 데 드는 입력 횟수. */
export const BOX_OPEN_COST = 1000;
/** 개봉 보상이 알일 확률(%). */
export const EGG_REWARD_PERCENT = 5;
/** 상자 개봉 때 기본 보상과 따로 기술머신 CD 를 추가로 받을 확률(%). */
export const CD_REWARD_PERCENT = 25;

/** 개체 최대 레벨, 새로 얻는 레벨(스타팅 5, 상자 2~5, 부화 1). */
export const MAX_LEVEL = 99;
/**
 * 시간 경험치: 게임을 켜 둔 시간 분당 경험치. 지금 레벨 구간에 따라 다르다(2026-11-23 계단식, 박스는 파티의 약 1/6. 2026-11-24 재미가 없어 약 1/8 로 낮춤, 모두 정수).
 * 낮은 순서로, minLevel 이상이면 그 구간.
 */
export const TIME_EXP_TIERS: readonly { minLevel: number; party: number; box: number }[] = [
  { minLevel: 1, party: 19, box: 3 },
  { minLevel: 20, party: 12, box: 2 },
  { minLevel: 40, party: 8, box: 1 },
  { minLevel: 60, party: 5, box: 1 },
];
/** 이 레벨의 분당 시간 경험치. */
export function timeExpPerMin(level: number, inParty: boolean): number {
  let tier = TIME_EXP_TIERS[0]!;
  for (const t of TIME_EXP_TIERS) if (level >= t.minLevel) tier = t;
  return inParty ? tier.party : tier.box;
}
export const STARTER_LEVEL = 5;
/** 스타팅을 고르는 신규 회원에게 한 번 주는 몬스터볼 개수(2026-11-20). */
export const STARTER_POKE_BALLS = 10;
export const BOX_CREATURE_MIN_LEVEL = 2;
export const BOX_CREATURE_MAX_LEVEL = 5;
export const HATCH_LEVEL = 1;

export interface BoxOpenRequest {
  requestId: string;
}
/** 상자에서 함께 나온 기술머신 CD(25% 추가 보상). */
export interface BoxCd {
  moveId: number;
  nameKo: string;
  typeId: number;
}
export type BoxReward = ({ kind: "creature"; creature: Creature } | { kind: "egg" }) & { cd?: BoxCd };
export interface BoxOpenResponse {
  reward: BoxReward;
  inputBalance: number;
  eggs: number;
}
/**
 * 친구의 상자 대신 열어 주기(액션 "box.gift", payload `{ targetId }`, 2026-11-25).
 * 입력 1,000회는 연 사람이 내고(`inputBalance` = 연 사람의 새 잔액) 보상은 상자 주인이 받는다. 연 사람에게 보상은 없다.
 * 실패 코드: invalid_target(자기 자신·없는 사람), target_no_box(그 사람에게 상자가 없다), not_enough_input(연 사람 입력 부족).
 */
export interface BoxGiftResult {
  ownerName: string;
  reward: BoxReward;
  inputBalance: number;
}
export interface InventoryResponse {
  eggs: number;
}

// ---- 알 부화 ----
export const EGG_HATCH_PATH = "/egg/hatch";
/** 알 1개를 부화시키는 데 드는 입력 횟수(상자 개봉과 같은 입력 잔액에서 차감). */
export const EGG_HATCH_COST = 2000;
export interface EggHatchRequest {
  requestId: string;
}
export interface EggHatchResponse {
  /** 새로 태어난 포켓몬(Lv.1, 이로치일 수 있다). */
  creature: Creature;
  inputBalance: number;
  /** 부화 뒤 남은 알 개수. */
  eggs: number;
}
export * from "./world.js";
export * from "./chat.js";
export * from "./duel.js";
export * from "./trade.js";
export * from "./obedience.js";
export * from "./forms.js";
export * from "./alph.js";

// ---- 액션 시퀀스 큐 (입력을 쓰는 요청을 계정별 순서 번호로 한 번씩만 처리) ----
export const ACTIONS_PATH = "/actions";
export const ACTIONS_STATE_PATH = "/actions/state";

export interface ActionsStateResponse {
  /** 서버가 처리한 마지막 순서 번호(없으면 0). 다음 요청은 lastSeq + 1 */
  lastSeq: number;
}

/** kind 별 payload·result. 새 액션은 여기에 한 줄을 더하고 서버 처리기를 등록한다. */
export interface ActionKinds {
  "input.sync": { payload: { delta: number }; result: InputSyncResponse };
  "box.open": { payload: Record<string, never>; result: BoxOpenResponse };
}
export type ActionKind = keyof ActionKinds;

export interface ActionRequest {
  seq: number;
  kind: string;
  payload: Record<string, unknown>;
}
export type ActionResponse =
  | { seq: number; ok: true; result: unknown }
  | { seq: number; ok: false; error: string; detail?: Record<string, unknown> };
/** 409 seq_gap 본문 */
export interface ActionSeqGapResponse {
  error: "seq_gap";
  expected: number;
}

// ---- 트레이너(주인공 모습) ----
export const TRAINER_PATH = "/trainer";
/** 고를 수 있는 주인공. id 는 필드 그림 파일 이름(hero-<id>-walk|run|bike.png)에도 쓴다. */
export const TRAINERS = [
  // 레드는 달리기·자전거 그림이 없어 뺐다(그림을 구하면 다시 넣는다).
  { id: "ethan", nameKo: "히비키", hasRun: true },
  { id: "lyra", nameKo: "코토네", hasRun: true },
  { id: "lucas", nameKo: "광휘", hasRun: true },
  { id: "dawn", nameKo: "빛나", hasRun: true },
  { id: "bw-boy", nameKo: "블랙·화이트 남자 주인공", hasRun: true },
  { id: "bw-girl", nameKo: "블랙·화이트 여자 주인공", hasRun: true },
  { id: "b2w2-boy", nameKo: "블랙2·화이트2 남자 주인공", hasRun: true },
  { id: "b2w2-girl", nameKo: "블랙2·화이트2 여자 주인공", hasRun: true },
] as const;
export type TrainerId = (typeof TRAINERS)[number]["id"];
export const isTrainerId = (v: unknown): v is TrainerId => TRAINERS.some((t) => t.id === v);
export interface TrainerOption {
  id: TrainerId;
  nameKo: string;
}
export interface TrainerResponse {
  /** null 이면 아직 고르지 않음 */
  trainer: TrainerId | null;
  options: TrainerOption[];
}
export interface TrainerSetRequest {
  trainer: string;
}

// ---- 트레이너 이름(닉네임) ----
export const TRAINER_NAME_PATH = "/trainer/name";
export const TRAINER_NAME_CHECK_PATH = "/trainer/name/check";
export const TRAINER_NAME_MAX_LENGTH = 7;
export const TRAINER_NAME_MAX_HANGUL = 5;
export type TrainerNameReason = "invalid_name" | "name_taken";
export interface TrainerNameResponse {
  /** null 이면 아직 정하지 않음 */
  name: string | null;
}
export interface TrainerNameSetRequest {
  name: string;
}
export interface TrainerNameCheckResponse {
  ok: boolean;
  reason?: TrainerNameReason;
}

/**
 * 이름 규칙: 완성형 한글(가~힣)·영문·숫자만, 1~7자, 한글은 5자까지. 앞뒤 공백은 잘라서 검사한다.
 * 통과하면 잘린 이름과 중복 비교용 키(소문자)를, 아니면 null 을 돌려준다.
 */
export function validateTrainerName(raw: unknown): { name: string; key: string } | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  if (!/^[가-힣A-Za-z0-9]+$/.test(name)) return null;
  const chars = [...name];
  if (chars.length < 1 || chars.length > TRAINER_NAME_MAX_LENGTH) return null;
  if (chars.filter((c) => /[가-힣]/.test(c)).length > TRAINER_NAME_MAX_HANGUL) return null;
  return { name, key: name.toLowerCase() };
}

// ---- 상점: 볼·회복약·상태 회복·진화의 돌·도구·중요한 물건(러닝슈즈·자전거)을 입력 횟수로 산다 ----
export const SHOP_PATH = "/shop";
export const SHOP_BUY_PATH = "/shop/buy";
export const SHOP_ITEMS = [
  // 중요한 물건
  { id: "running-shoes", nameKo: "러닝슈즈", price: 2000, hint: "x 를 누른 채 움직이면 달린다", stack: false, cat: "key" },
  { id: "bicycle", nameKo: "자전거", price: 6000, hint: "c 로 타고 내린다", stack: false, cat: "key" },
  { id: "fishing-rod", nameKo: "낚싯대", price: 2000, hint: "물가를 보고 v 키로 낚시(WASD 방식은 m), 입질엔 A 키(WASD 방식은 m)", stack: false, cat: "key" },
  // 볼: 원작 가격(원) × 2 = 입력 횟수
  { id: "poke-ball", nameKo: "몬스터볼", price: 400, hint: "야생 포켓몬에게 던져 잡는 볼", stack: true, cat: "ball" },
  { id: "great-ball", nameKo: "슈퍼볼", price: 1200, hint: "몬스터볼보다 잘 잡히는 볼", stack: true, cat: "ball" },
  { id: "ultra-ball", nameKo: "하이퍼볼", price: 2400, hint: "슈퍼볼보다 더 잘 잡히는 볼", stack: true, cat: "ball" },
  // 마스터볼(2026-12-14): 포켓몬리그 우승 보상으로만 얻는다(noShop). 반드시 잡힌다.
  { id: "master-ball", nameKo: "마스터볼", price: 0, hint: "어떤 포켓몬이든 반드시 잡을 수 있는 볼", stack: true, cat: "ball", noShop: true },
  // 이상한사탕(2026-12-14): 크리스마스 선물로만 얻는다(noShop). 가방 회복 주머니에서 포켓몬에게 쓰면 레벨이 1 오른다(전투에서는 못 쓴다, levelUp).
  { id: "rare-candy", nameKo: "이상한사탕", price: 0, hint: "먹으면 포켓몬의 레벨이 1 오른다", stack: true, cat: "heal", noShop: true, levelUp: true },
  // 회복약
  { id: "potion", nameKo: "상처약", price: 600, hint: "포켓몬의 체력을 20 회복한다", stack: true, cat: "heal", heal: 20 },
  { id: "super-potion", nameKo: "좋은상처약", price: 1400, hint: "포켓몬의 체력을 50 회복한다", stack: true, cat: "heal", heal: 50 },
  { id: "hyper-potion", nameKo: "고급상처약", price: 2400, hint: "포켓몬의 체력을 200 회복한다", stack: true, cat: "heal", heal: 200 },
  { id: "max-potion", nameKo: "풀회복약", price: 5000, hint: "포켓몬의 체력을 모두 회복한다", stack: true, cat: "heal", heal: "full" },
  { id: "revive", nameKo: "기력의조각", price: 3000, hint: "쓰러진 포켓몬을 체력 절반으로 되살린다", stack: true, cat: "heal", revive: true },
  // 상태 회복
  { id: "antidote", nameKo: "해독제", price: 200, hint: "독 상태를 낫게 한다", stack: true, cat: "status", cures: ["psn", "tox"] },
  { id: "paralyze-heal", nameKo: "마비치료제", price: 400, hint: "마비 상태를 낫게 한다", stack: true, cat: "status", cures: ["par"] },
  { id: "awakening", nameKo: "잠깨는약", price: 500, hint: "잠든 상태를 깨운다", stack: true, cat: "status", cures: ["slp"] },
  { id: "burn-heal", nameKo: "화상치료제", price: 500, hint: "화상 상태를 낫게 한다", stack: true, cat: "status", cures: ["brn"] },
  { id: "ice-heal", nameKo: "얼음상태치료제", price: 500, hint: "얼음 상태를 녹인다", stack: true, cat: "status", cures: ["frz"] },
  { id: "full-heal", nameKo: "만병통치제", price: 1200, hint: "모든 상태이상을 낫게 한다", stack: true, cat: "status", cures: "all" },
  // 열매(2026-12-10): 열매나무에서만 얻는다(noShop = 상점 목록·구매에서 뺀다). 회복약·상태 회복과 같은 주머니에서 쓴다. 원작 2세대 효과.
  { id: "oran-berry", nameKo: "오렌열매", price: 0, hint: "포켓몬의 체력을 10 회복한다", stack: true, cat: "heal", heal: 10, noShop: true },
  { id: "sitrus-berry", nameKo: "시트러스열매", price: 0, hint: "포켓몬의 체력을 30 회복한다", stack: true, cat: "heal", heal: 30, noShop: true },
  { id: "cheri-berry", nameKo: "버치열매", price: 0, hint: "마비 상태를 낫게 한다", stack: true, cat: "status", cures: ["par"], noShop: true },
  { id: "pecha-berry", nameKo: "복슝열매", price: 0, hint: "독 상태를 낫게 한다", stack: true, cat: "status", cures: ["psn", "tox"], noShop: true },
  { id: "chesto-berry", nameKo: "유루열매", price: 0, hint: "잠든 상태를 깨운다", stack: true, cat: "status", cures: ["slp"], noShop: true },
  // 도구(2026-12-01): 동굴탈출로프는 원작 가격 550 × 2. 지금은 알프 퍼즐 방 벽 글씨 앞에서만 쓴다(가방에서는 못 쓴다).
  { id: "escape-rope", nameKo: "동굴탈출로프", price: 1100, hint: "동굴이나 유적 안에서 쓰는 밧줄. 쓸 곳에서만 쓸 수 있다", stack: true, cat: "tool" },
  // 진화의 돌: 진화 물건은 모두 3,000회(원작 가격 3,000원과 같은 숫자)
  { id: "fire-stone", nameKo: "불꽃의돌", price: 3000, hint: "특정 포켓몬을 불꽃의 모습으로 진화시킨다", stack: true, cat: "evo" },
  { id: "water-stone", nameKo: "물의돌", price: 3000, hint: "특정 포켓몬을 물의 모습으로 진화시킨다", stack: true, cat: "evo" },
  { id: "thunder-stone", nameKo: "천둥의돌", price: 3000, hint: "특정 포켓몬을 전기의 모습으로 진화시킨다", stack: true, cat: "evo" },
  { id: "leaf-stone", nameKo: "리프의돌", price: 3000, hint: "특정 포켓몬을 풀의 모습으로 진화시킨다", stack: true, cat: "evo" },
  { id: "moon-stone", nameKo: "달의돌", price: 3000, hint: "특정 포켓몬을 달빛의 모습으로 진화시킨다", stack: true, cat: "evo" },
  // 3~5세대 진화 물건(2026-12-07, 5세대를 열며): 낮밤·친밀도·장소·교환 진화 중 이 게임에 없는 조건은 이 물건으로 바꿨다. 가격은 모두 3,000회.
  { id: "sun-stone", nameKo: "태양의돌", price: 3000, hint: "특정 포켓몬을 햇빛의 모습으로 진화시킨다", stack: true, cat: "evo" },
  { id: "shiny-stone", nameKo: "빛의돌", price: 3000, hint: "특정 포켓몬을 눈부신 모습으로 진화시킨다", stack: true, cat: "evo" },
  { id: "dusk-stone", nameKo: "어둠의돌", price: 3000, hint: "특정 포켓몬을 어둠의 모습으로 진화시킨다", stack: true, cat: "evo" },
  { id: "dawn-stone", nameKo: "각성의돌", price: 3000, hint: "특정 포켓몬을 각성한 모습으로 진화시킨다", stack: true, cat: "evo" },
  { id: "ice-stone", nameKo: "얼음의돌", price: 3000, hint: "이브이를 얼음의 모습으로 진화시킨다", stack: true, cat: "evo" },
  { id: "oval-stone", nameKo: "동글동글돌", price: 3000, hint: "특정 포켓몬을 진화시키는 둥근 돌", stack: true, cat: "evo" },
  { id: "razor-claw", nameKo: "예리한손톱", price: 3000, hint: "특정 포켓몬을 진화시키는 날카로운 손톱", stack: true, cat: "evo" },
  { id: "razor-fang", nameKo: "예리한이빨", price: 3000, hint: "특정 포켓몬을 진화시키는 날카로운 이빨", stack: true, cat: "evo" },
  { id: "kings-rock", nameKo: "왕의징표석", price: 3000, hint: "특정 포켓몬을 진화시키는 왕의 징표", stack: true, cat: "evo" },
  { id: "metal-coat", nameKo: "금속코트", price: 3000, hint: "특정 포켓몬을 진화시키는 금속 막", stack: true, cat: "evo" },
  { id: "dragon-scale", nameKo: "용의비늘", price: 3000, hint: "특정 포켓몬을 진화시키는 용의 비늘", stack: true, cat: "evo" },
  { id: "up-grade", nameKo: "업그레이드", price: 3000, hint: "특정 포켓몬을 진화시키는 수상한 기계", stack: true, cat: "evo" },
  { id: "dubious-disc", nameKo: "괴상한패치", price: 3000, hint: "특정 포켓몬을 진화시키는 괴상한 패치", stack: true, cat: "evo" },
  { id: "protector", nameKo: "프로텍터", price: 3000, hint: "특정 포켓몬을 진화시키는 단단한 보호구", stack: true, cat: "evo" },
  { id: "electirizer", nameKo: "에레키부스터", price: 3000, hint: "특정 포켓몬을 진화시키는 전기 장치", stack: true, cat: "evo" },
  { id: "magmarizer", nameKo: "마그마부스터", price: 3000, hint: "특정 포켓몬을 진화시키는 불꽃 장치", stack: true, cat: "evo" },
  { id: "reaper-cloth", nameKo: "영계의천", price: 3000, hint: "특정 포켓몬을 진화시키는 으스스한 천", stack: true, cat: "evo" },
  { id: "deep-sea-tooth", nameKo: "심해의이빨", price: 3000, hint: "특정 포켓몬을 진화시키는 바다 깊은 곳의 이빨", stack: true, cat: "evo" },
  { id: "deep-sea-scale", nameKo: "심해의비늘", price: 3000, hint: "특정 포켓몬을 진화시키는 바다 깊은 곳의 비늘", stack: true, cat: "evo" },
  { id: "prism-scale", nameKo: "고운비늘", price: 3000, hint: "빈티나를 진화시키는 아름다운 비늘", stack: true, cat: "evo" },
] as const;
export type ShopCategory = "ball" | "heal" | "status" | "evo" | "tool" | "key";
export const SHOP_CATEGORIES: { id: ShopCategory; nameKo: string }[] = [
  { id: "ball", nameKo: "볼" },
  { id: "heal", nameKo: "회복약" },
  { id: "status", nameKo: "상태 회복" },
  { id: "evo", nameKo: "진화" },
  { id: "tool", nameKo: "도구" },
  { id: "key", nameKo: "중요한 물건" },
];

// ---- 진화 ----
export const EVOLUTIONS_PATH = "/evolutions";
export const EVOLVE_PATH = "/creatures/:id/evolve";
/** 개체 하나가 할 수 있는 진화 하나. ready 면 지금 바로 할 수 있다(요구 레벨 도달, 필요한 물건 보유). */
export interface EvolutionOption {
  to: number;
  nameKo: string;
  kind: "level" | "trade" | "item";
  /** level 진화의 요구 레벨 */
  minLevel: number | null;
  /** 필요한 물건 id(진화의 돌 등). 없으면 null */
  item: string | null;
  itemNameKo: string | null;
  ready: boolean;
}
export interface EvolutionsResponse {
  /** 개체 id → 진화 경로(진화 계열에 다음 단계가 있는 개체만) */
  creatures: Record<string, EvolutionOption[]>;
}
/** 도감 한 칸. 못 본 종(unseen)은 번호만, 본 종(seen)은 이름·타입, 잡은 종(caught)은 분류·키·몸무게·설명까지 온다. */
export interface DexEntry {
  id: number;
  status: "unseen" | "seen" | "caught";
  nameKo?: string;
  types?: { id: number; nameKo: string }[];
  /** 분류(예: "씨앗포켓몬"). 데이터에 없으면 빈 문자열 */
  genus?: string;
  /** 키(0.1m 단위)·몸무게(0.1kg 단위) */
  heightDm?: number;
  weightHg?: number;
  flavor?: string;
  /** 이로치로 잡은 적이 있으면 true(일반과 별도 칸) */
  shinyCaught?: boolean;
}
/** GET /pokedex: 수록된 세대까지 번호순 전체 목록과 본 수·잡은 수. */
export interface DexResponse {
  total: number;
  seen: number;
  caught: number;
  /** 이로치로 잡아 본 종 수 */
  shinyCaught: number;
  entries: DexEntry[];
  /** 세대별 완성 보상 상태(열린 세대마다 하나). 옛 서버는 보내지 않는다. */
  rewards?: DexGenReward[];
}
/** 도감 세대 완성 보상 단계: 절반(대상의 50% 이상 잡음)·완성(대상 전부 잡음). */
export type DexRewardStage = "half" | "full";
export interface DexStageState {
  /** 이미 받았나 */
  claimed: boolean;
  /** 지금 받을 수 있나(조건을 채웠고 아직 안 받음) */
  claimable: boolean;
}
/** 한 세대의 보상 상태. 대상은 그 세대 종에서 환상 종을 뺀 것. */
export interface DexGenReward {
  generation: number;
  total: number;
  caught: number;
  half: DexStageState;
  full: DexStageState;
}
/** POST /pokedex/reward 본문. 오류: invalid_request(400), not_eligible(409). */
export interface DexRewardRequest {
  generation: number;
  stage: DexRewardStage;
}
export interface DexRewardResponse {
  generation: number;
  stage: DexRewardStage;
  /** 이번에 처음 받았으면 false, 이미 받았던 것을 다시 요청했으면 true(아무것도 더 주지 않음) */
  alreadyClaimed: boolean;
  input: number;
  items: { item: string; nameKo: string; qty: number }[];
  /** 지급 뒤 입력 횟수 잔액 */
  balance: number;
}
// ---- 명예의 전당(2026-12-14, 챔피언로드 4단계) ----
export const HALL_PATH = "/hall";
export const HALL_FINISH_PATH = "/hall/finish";
export interface HallMember {
  speciesId: number;
  nameKo: string;
  level: number;
  shiny?: boolean;
  form?: string;
}
export interface HallEntry {
  id: number;
  /** 트레이너 이름(없으면 로그인 ID) */
  name: string;
  clearedAtMs: number;
  party: HallMember[];
  /** 내 기록이면 true */
  mine: boolean;
  /** 이 계정이 레드를 이긴 적이 있다(이스터에그 ②). 아니면 없음 */
  redBeaten?: true;
  /** 내 기록이고 이 우승에서 처음 보상을 받았으면 보상 내용 */
  reward?: { input: number; items: { item: string; nameKo: string; qty: number }[] };
}
/** GET /hall: 최근 우승 기록(최근 순, 최대 50). 로그인한 누구나 읽는다. */
export interface HallResponse {
  entries: HallEntry[];
}
/** 우승 보상: 계정당 처음 한 번만. */
export const LEAGUE_FIRST_CLEAR = { input: 20000, item: "master-ball", qty: 1 } as const;

/** 진화 요청 본문: 어느 진화형으로 갈지 도감 번호. 오류 코드: not_ready(400), no_item(400), battle_active(409), creature_not_found(404), invalid_request(400). */
export interface EvolveRequest {
  to: number;
}
export interface EvolveResponse {
  fromNameKo: string;
  creature: Creature;
}

export interface MonState {
  hp: number;
  maxHp: number;
  status: string | null;
}
export type ItemUse =
  | { ok: true; hp: number; status: string | null; healed: number; cured: boolean; revived: boolean }
  | { ok: false; reason: "not_usable" | "fainted" | "full" | "no_effect" };

/** 회복 물건을 포켓몬에게 쓴 결과(순수 함수: 서버 전투·가방이 같이 쓴다). */
export function applyItem(itemId: string, mon: MonState): ItemUse {
  const def = SHOP_ITEMS.find((i) => i.id === itemId) as { cat: string; heal?: number | "full"; revive?: boolean; cures?: readonly string[] | "all" } | undefined;
  if (!def || (def.cat !== "heal" && def.cat !== "status")) return { ok: false, reason: "not_usable" };
  if (def.revive) {
    if (mon.hp > 0) return { ok: false, reason: "no_effect" };
    const hp = Math.max(1, Math.floor(mon.maxHp / 2));
    return { ok: true, hp, status: null, healed: hp, cured: false, revived: true };
  }
  if (mon.hp <= 0) return { ok: false, reason: "fainted" };
  if (def.heal !== undefined) {
    if (mon.hp >= mon.maxHp) return { ok: false, reason: "full" };
    const hp = def.heal === "full" ? mon.maxHp : Math.min(mon.maxHp, mon.hp + def.heal);
    return { ok: true, hp, status: mon.status, healed: hp - mon.hp, cured: false, revived: false };
  }
  const cures = def.cures;
  if (!mon.status || !(cures === "all" || (cures ?? []).includes(mon.status))) return { ok: false, reason: "no_effect" };
  return { ok: true, hp: mon.hp, status: null, healed: 0, cured: true, revived: false };
}
export const MAX_STACK = 99;
export type ShopItemId = (typeof SHOP_ITEMS)[number]["id"];
export const isShopItemId = (v: unknown): v is ShopItemId => SHOP_ITEMS.some((i) => i.id === v);
export interface ShopResponse {
  balance: number;
  /** stack 물건은 count(가진 개수), 아니면 owned */
  items: { id: ShopItemId; nameKo: string; price: number; hint: string; stack: boolean; cat: ShopCategory; owned: boolean; count: number }[];
  /** 상점에서 팔지 않지만 가진 중요한 물건 id(도감 완성 증서). 가방 중요한 물건 주머니에 보인다. */
  bonusKeys?: string[];
  /** 가방 전체 개수(상점에서 팔지 않는 이상한사탕·열매·마스터볼 포함). `items` 에는 팔지 않는 물건이 없어 가방 화면은 이것으로 센다. 옛 서버는 안 준다. */
  bag?: Record<string, number>;
}
export interface ShopBuyRequest {
  item: string;
  /** 쌓이는 물건의 개수(1~99). 중요한 물건은 무시한다. */
  qty?: number;
  /** 쌓이는 물건은 요청마다 고유 값을 보낸다. 같은 값을 다시 받으면 두 번 차감하지 않는다. */
  requestId?: string;
}
/** 구매 오류 코드: invalid_item(400), invalid_qty(400), request_id_required(400), already_owned(409), not_enough_input(400, balance 포함). */

// ---- 가방: 중요한 물건 그림·설명 ----
export type BagPocketKey = "items" | "tm" | "key";
export interface BagItemInfo {
  id: string;
  nameKo: string;
  /** /sprites/items/<sprite>.png */
  sprite: string;
  desc: string;
}
/** 아직 상점에서 사는 중요한 물건. 설명은 새로 쓴 문장이다. */
export const KEY_ITEM_INFO: Record<string, BagItemInfo> = {
  "running-shoes": { id: "running-shoes", nameKo: "러닝슈즈", sprite: "running-shoes", desc: "발이 가벼워지는 신발이다. x 를 누른 채 움직이면 달릴 수 있다." },
  bicycle: { id: "bicycle", nameKo: "자전거", sprite: "bicycle", desc: "아주 빠르게 달리는 자전거다. c 를 누르면 타고 내릴 수 있다." },
  "fishing-rod": { id: "fishing-rod", nameKo: "낚싯대", sprite: "old-rod", desc: "물가를 바라보고 v 키(WASD 방식은 m)를 누르면 낚시를 할 수 있다. 입질이 오면 바로 키보드 A 키(WASD 방식은 m 한 번 더)로 끌어올리자." },
  "dex-certificate": { id: "dex-certificate", nameKo: "도감 완성 증서", sprite: "dex-certificate", desc: "모든 포켓몬을 만난 기념으로 받은 증서. 쓸 수는 없지만 자랑스럽다." },
  egg: { id: "egg", nameKo: "알", sprite: "egg", desc: "전설·환상 포켓몬이 태어나는 알이다. A 키로 부화시킨다(입력 2,000회)." },
};

// ---- 야생 전투 ----
export const WILD_PATH = "/wild";
export const WILD_START_PATH = "/wild/start";
/** 낚시(2026-11-24): 낚싯대를 가진 사람이 물가에서 낚는다. 요청 { section: 구간 이름("none"·"town"·"3"~"6"), x, y: 바라보는 물 칸 }, 응답은 야생 전투 시작과 같다. */
export const WILD_FISH_PATH = "/wild/fish";
// ---- 전설 포켓몬(쌍둥이섬 아르티노): 바라보고 A 로 전투를 건다. 전투 중 행동은 /wild/action 을 그대로 쓴다 ----
export const LEGENDARIES_PATH = "/legendaries";
export const LEGENDARY_START_PATH = "/legendary/start";
export interface LegendariesResponse {
  /** 이 계정이 이미 잡은 전설 포켓몬 id(예: "articuno"). 잡은 전설은 필드에 다시 나타나지 않는다 */
  caught: string[];
}
export interface LegendaryStartRequest {
  id: string;
}
/** 오류 코드: not_found(404), already_caught(409), too_far(400), battle_active(409), no_party·party_fainted(400), too_soon(429), duel_active·trade_active(409). */
export const WILD_ACTION_PATH = "/wild/action";
// ---- 트레이너 전투(체육관): 전투 중 행동은 /wild/action 을 그대로 쓴다 ----
export const GYM_TRAINERS_PATH = "/trainers";
export const GYM_TRAINER_START_PATH = "/trainer/start";
export interface GymTrainersResponse {
  /** 챔피언로드의 뱃지 조건. 이전 서버 응답에는 없다. */
  championRoadBadges?: number;
  /** 가진 뱃지 id(예: "boulder") */
  badges: string[];
  /** 이긴 트레이너 id(이긴 트레이너와는 다시 싸우지 못한다) */
  defeated: string[];
  /** 포켓몬리그 우승 계정에게만 true: 은빛산 정상에 레드가 선다(이스터에그 ②). 이전 서버 응답에는 없다. */
  redOpen?: boolean;
}
/** 이스터에그 ②: 은빛산 정상의 레드. 서버 트레이너 id, 서는 칸(지도 jh-5-top 안쪽 좌표, 원작 HGSS 자리, 길 끝). */
export const RED_TRAINER_ID = "red";
export const RED_SPOT = { map: "jh-5-top", x: 20, y: 2 } as const;
export interface TrainerStartRequest {
  trainerId: string;
}
/** 비전머신(가방 "기술머신" 주머니). 상점에서 팔지 않고 체육관 관장 보상으로만 받는다. */
export const HM_ITEMS = [
  { id: "hm-cut", nameKo: "풀베기", hint: "뱃지가 있으면 길을 막은 작은 나무를 벨 수 있다", cat: "tm", moveId: 15, sprite: "hm-normal" },
  { id: "hm-fly", nameKo: "공중날기", hint: "뱃지가 있으면 가 본 마을로 날아갈 수 있다", cat: "tm", moveId: 19, sprite: "hm-flying" },
  { id: "hm-surf", nameKo: "파도타기", hint: "뱃지가 있으면 물가에서 물 위로 올라타 바다를 건널 수 있다", cat: "tm", moveId: 57, sprite: "hm-water" },
  { id: "hm-rock-smash", nameKo: "바위깨기", hint: "뱃지가 있으면 길을 막은 작은 바위를 부술 수 있다(가끔 꼬마돌이 튀어나온다)", cat: "tm", moveId: 249, sprite: "hm-normal" },
  { id: "hm-strength", nameKo: "괴력", hint: "뱃지가 있으면 길을 막은 큰 바위를 한 칸 밀 수 있다", cat: "tm", moveId: 70, sprite: "hm-normal" },
  { id: "hm-waterfall", nameKo: "폭포오르기", hint: "뱃지가 있으면 파도타기 중 폭포를 오르내릴 수 있다", cat: "tm", moveId: 127, sprite: "hm-water" },
  { id: "hm-rock-climb", nameKo: "암벽오르기", hint: "뱃지가 있으면 가파른 바위벽을 따라 위아래로 오르내릴 수 있다", cat: "tm", moveId: 431, sprite: "hm-normal" },
] as const;
// ---- 기술머신 CD (1회용, 기술 하나 = 아이템 하나, 가방 키 `tm-<기술번호>`) ----
export const CD_ITEM_PREFIX = "tm-";
export const cdItemId = (moveId: number): string => `${CD_ITEM_PREFIX}${moveId}`;
/** 타입 번호(PokéAPI) -> 영문 이름. 기술머신 CD 그림 이름(`tm-<타입>`)에 쓴다. */
export const TYPE_IDENTIFIER: Record<number, string> = { 1: "normal", 2: "fighting", 3: "flying", 4: "poison", 5: "ground", 6: "rock", 7: "bug", 8: "ghost", 9: "steel", 10: "fire", 11: "water", 12: "grass", 13: "electric", 14: "psychic", 15: "ice", 16: "dragon", 17: "dark", 18: "fairy" };
/** 이 타입 기술머신 CD 의 그림(/sprites/items/<이름>.png). */
export const cdSprite = (typeId: number): string => `tm-${TYPE_IDENTIFIER[typeId] ?? "normal"}`;
/** `tm-157` 같은 가방 키에서 기술 번호를 꺼낸다. CD 키가 아니면 null. */
export const cdMoveIdOf = (item: unknown): number | null => {
  if (typeof item !== "string") return null;
  const m = /^tm-(\d{1,4})$/.exec(item);
  return m ? Number(m[1]) : null;
};
/** 가방의 기술머신 CD 목록(GET /cds). 가진 것만, 기술 번호 오름차순. */
export interface CdListResponse {
  /** 옛 서버는 아래 damageClass~flavor 를 보내지 않는다(없으면 설명을 줄인다). */
  cds: { item: string; moveId: number; nameKo: string; typeId: number; qty: number; damageClass?: "status" | "physical" | "special"; power?: number | null; accuracy?: number | null; pp?: number; flavor?: string }[];
}
/** CD 가르치기 대상 목록(GET /cd/:item/targets). 파티만, 파티 순서. status 는 비전머신과 같다. */
export interface CdTargetsResponse {
  item: string;
  moveId: number;
  nameKo: string;
  typeId: number;
  qty: number;
  creatures: { id: string; speciesId: number; nameKo: string; level: number; status: "can" | "knows" | "cannot" }[];
}
export interface TeachCdRequest {
  item: string;
  /** 기술이 4개로 가득일 때 잊을 칸(0~3) */
  forgetSlot?: number;
}
/** CD 가르치기 오류 코드(POST /creatures/:id/teach-cd): invalid_item(400), no_item(404 CD 없음), creature_not_found(404), cannot_learn(400), already_known(400), forget_required(400), invalid_slot(400), battle_active(409), duel_active(409), trade_active(409). GET /cd/:item/targets: invalid_item(400), no_item(404). 성공하면 CD 1개가 줄고 응답은 CreatureMovesResponse + left(남은 CD 수). */
/** 비전머신 가르치기 대상 목록(GET /hm/:item/targets). 파티만, 파티 순서. status: can 배울 수 있음 / knows 이미 앎 / cannot 못 배움 */
export interface HmTargetsResponse {
  item: string;
  moveId: number;
  nameKo: string;
  creatures: { id: string; speciesId: number; nameKo: string; level: number; status: "can" | "knows" | "cannot" }[];
}
export interface TeachHmRequest {
  item: string;
  /** 기술이 4개로 가득일 때 잊을 칸(0~3) */
  forgetSlot?: number;
}
/** 가르치기 오류 코드(POST /creatures/:id/teach-hm): invalid_item(400), no_item(404 가방에 없음), creature_not_found(404), cannot_learn(400 호환 안 됨), already_known(400), forget_required(400), invalid_slot(400), battle_active(409), duel_active(409). GET /hm/:item/targets: invalid_item(400), no_item(404). */
/** 트레이너 전투 승리 보상 이벤트(WildResponse.events 에 들어간다) */
export interface TrainerRewardEvent {
  type: "reward";
  badge?: string;
  input?: number;
  items?: { item: string; qty: number; /** CD 는 기술 이름(표시용) */ nameKo?: string }[];
}
export interface WildMoveView {
  moveId: number;
  /** 기술 영어 이름(연출 구분용) */
  identifier: string;
  /** 물리·특수·변화(연출 구분용) */
  cls: "physical" | "special" | "status";
  nameKo: string;
  typeId: number;
  pp: number;
  maxPp: number;
  /** 위력(변화기 등은 null) */
  power: number | null;
  /** 명중(필중기 등은 null) */
  accuracy: number | null;
}
export interface WildMonView {
  speciesId: number;
  nameKo: string;
  level: number;
  hp: number;
  maxHp: number;
  status: string | null;
  creatureId?: string;
  /** 이로치 개체 */
  shiny?: boolean;
  /** 모양(안농 글자). 없으면 기본 모양 */
  form?: string;
  moves?: WildMoveView[];
}
export interface WildBattleView {
  turn: number;
  section: number;
  /** 파티(앞에서부터) */
  player: WildMonView[];
  active: number;
  enemy: WildMonView;
  /** 기절한 포켓몬 대신 내보낼 포켓몬을 골라야 한다 */
  pending: boolean;
  /** 가진 볼(도구 주머니에서 던진다) */
  balls: { item: string; nameKo: string; count: number }[];
  /** 가진 회복 물건(체력·상태 회복). 쓰면 한 턴을 쓴다. */
  healItems: { item: string; nameKo: string; count: number }[];
  /** 트레이너 전투일 때만(없으면 야생). remaining = 아직 안 쓰러진 상대 포켓몬 수, total = 상대 전체 수 */
  trainer?: { id: string; nameKo: string; remaining: number; total: number };
  /** 끝났으면 결과 */
  result: "win" | "lose" | "fled" | "draw" | "caught" | null;
}
/** turn 은 화면이 알고 있는 전투 턴 번호. 같은 요청이 다시 와도(재전송) 두 번 진행되지 않게 서버가 맞는지 확인한다(어긋나면 409 stale_turn). */
export type WildAction = ({ kind: "move"; slot: number } | { kind: "switch"; to: number } | { kind: "run" } | { kind: "ball"; item: string } | { kind: "item"; item: string; target: number }) & { turn: number };
export interface WildResponse {
  battle: WildBattleView | null;
  /** 일어난 일(@kant/battle 의 BattleEvent). 화면이 차례로 보여 준다. */
  events: unknown[];
  /** 트레이너 전투 승리 보상으로 입력 잔액이 바뀌었을 때만: 지급 뒤 잔액 */
  balance?: number;
}
/** 트레이너 시작 오류 코드(추가): invalid_trainer(400), already_defeated(409). 트레이너 전투 중 run·ball 행동은 400 trainer_battle. 오류 코드: stale_turn(409), no_party(400), party_fainted(400), battle_active(409), no_battle(404), invalid_action(400), too_soon(429), invalid_section(400). */

// ---- 기술 관리(떠올리기) ----
export const MAX_MOVE_SLOTS = 4;
/** 잊은 기술을 다시 떠올리는 데 드는 입력 횟수 */
export const MOVE_RELEARN_COST = 2000;
export interface MoveDetail {
  moveId: number;
  nameKo: string;
  typeId: number;
  cls: "physical" | "special" | "status";
  power: number | null;
  accuracy: number | null;
  /** 기본 PP(최대) */
  pp: number;
  /** 한국어 기술 설명(기술머신 CD 설명과 같은 출처). 옛 서버·자료가 없으면 없다 */
  desc?: string;
}
export interface MoveSlotView extends MoveDetail {
  /** 지금 남은 PP */
  curPp: number;
}
export interface CreatureMovesResponse {
  creatureId: string;
  nameKo: string;
  level: number;
  current: MoveSlotView[];
  /** 지금 떠올릴 수 있는 기술(레벨 이하에서 배우는데 아직 모르는 것). level = 배우는 레벨 */
  learnable: (MoveDetail & { level: number; cost?: number })[];
  /** 학습 응답에만: 차감 뒤 입력 잔액 */
  balance?: number;
  /** CD 가르치기 응답에만: 남은 CD 수 */
  left?: number;
}
export interface LearnMoveRequest {
  moveId: number;
  /** 슬롯이 가득일 때 잊을 칸(0~3) */
  forgetSlot?: number;
}
/** 오류 코드: creature_not_found(404), battle_active(409), not_learnable(400), already_known(409), slots_full(409), invalid_slot(400), not_enough_input(400, 잊은 기술을 다시 배울 입력 횟수 부족). */
export * from "./interiors.js";
export * from "./treasure.js";
export * from "./rareball.js";

// ---- 고정 위치 줍기 아이템(알프의 유적 등, 계정당 한 번) ----
export const PICKUPS_PATH = "/pickups";
export const PICKUP_TAKE_PATH = "/pickup/take";
/** 이 계정이 이미 주운 줍기 아이템 id 목록(지도 `pickup:` 줄의 식별자). 주운 것은 앱이 필드에서 그리지 않는다. */
export interface PickupsResponse {
  taken: string[];
}
export interface PickupTakeRequest {
  id: string;
}
export interface PickupTakeResponse {
  ok: true;
  item: string;
  nameKo: string;
  qty: number;
}
/** 오류 코드: not_found(404), already_taken(409), too_far(400), battle_active·duel_active·trade_active(409). */

// ---- 날씨(2026-12-10): 보기만, 전투·출현에는 영향 없음 ----
/** 비가 오가는 지역(`weather: rain-cycle`)의 한 주기와 비가 오는 길이(실제 시간). 유닉스 시각만으로 정해져 모든 플레이어가 같다. */
export const RAIN_CYCLE_MS = 20 * 60 * 1000;
export const RAIN_LENGTH_MS = 6 * 60 * 1000;
/** 비 세기 0~1: 주기 앞 6분이 비, 시작·끝 15초는 서서히 세졌다 약해진다. */
export function rainAmount(ms: number): number {
  const t = ((ms % RAIN_CYCLE_MS) + RAIN_CYCLE_MS) % RAIN_CYCLE_MS;
  if (t >= RAIN_LENGTH_MS) return 0;
  const ramp = 15000;
  return Math.max(0, Math.min(1, t / ramp, (RAIN_LENGTH_MS - t) / ramp));
}

// ---- 열매나무(2026-12-10): 나무마다 계정당 실제 한국 시간(KST) 하루에 한 번 열매 1~3개 ----
export const BERRIES_PATH = "/berries";
export const BERRY_PICK_PATH = "/berry/pick";
/** 열매 종류(world.json·지도 `berry:` 줄의 열매 id). */
export const BERRY_IDS = ["oran-berry", "sitrus-berry", "cheri-berry", "pecha-berry", "chesto-berry"] as const;
export const BERRY_MIN = 1;
export const BERRY_MAX = 3;
/** 한국 시간(UTC+9) 기준 날짜 번호(1970-01-01 KST 부터 센 날수). 하루에 한 번 따기의 기준. */
export const kstDay = (ms: number): number => Math.floor((ms + 9 * 3600 * 1000) / 86400000);
export interface BerriesResponse {
  /** 오늘(KST) 이미 딴 나무 id 목록 */
  picked: string[];
  day: number;
}
export interface BerryPickRequest {
  id: string;
}
export interface BerryPickResponse {
  ok: true;
  item: string;
  nameKo: string;
  qty: number;
}
/** 오류 코드: not_found(404), already_picked(409), too_far(400), battle_active·duel_active·trade_active(409). */

// ---- 필드 기술(풀베기 등: 필드의 장애물을 치운다) ----
export const FIELD_MOVE_PATH = "/field-move";
export type FieldMoveName = "cut" | "surf" | "rock" | "strength" | "waterfall" | "rockclimb";
export interface FieldMoveRequest {
  move: FieldMoveName;
}
export interface FieldMoveResponse {
  ok: true;
  /** 그 기술을 쓴 포켓몬 이름(파티에서 슬롯 순서상 첫 번째) */
  byNameKo: string;
  /** 바위깨기만: 바위를 부수자 야생 포켓몬이 튀어나왔다(서버가 굴린 결과). 앱은 곧바로 `wild/start` 에 `rock: true` 를 보내 전투를 시작한다. */
  encounter?: boolean;
}
/** 오류 코드: invalid_move(400), battle_active·duel_active·trade_active(409), no_badge·no_move_pokemon(403). */

// ---- 공중날기(타운맵 순간이동) ----
export const FLY_PATH = "/fly";
/** 공중날기 도착지로 쓸 수 있는 마을 id(월드 지도 구간 id 와 같다). plaza = 광장, tc-town = 태초마을, jh-town = 도라지시티, jh-goldenrod = 금빛시티, indigo-plateau = 석영고원(도착은 포켓몬리그 로비 문 앞). */
export type FlyTownId = "plaza" | "tc-town" | "jh-town" | "jh-goldenrod" | "indigo-plateau";
export interface FlyRequest {
  town: FlyTownId;
}
export interface FlyResponse {
  ok: true;
  /** 도착 칸(그 마을 센터 문 앞, 월드 칸 좌표) */
  x: number;
  y: number;
  nameKo: string;
  /** 공중날기를 쓴 포켓몬 이름 */
  byNameKo: string;
}
/** 오류 코드: invalid_town(400), battle_active·duel_active·trade_active(409), no_badge·no_fly_pokemon·not_visited(403), town_not_found(404). */

// ---- 시간대(2026-12-09): 하루 = 실제 24분(게임 1시간 = 실제 1분). 서버 시계 하나로 모두 같다. 아침 4~10시·낮 10~20시·밤 20~4시(게임 시각) ----
export type TimePeriod = "morning" | "day" | "night";
export const TIME_PATH = "/time";
/** 게임 하루의 실제 길이(ms): 24분. 게임 1시간 = 실제 1분. */
export const GAME_DAY_MS = 24 * 60_000;
export interface TimeResponse {
  period: TimePeriod;
  /** 서버가 이 시간대를 쟀을 때의 서버 시각(ms). */
  serverMs: number;
  /** 지금 열린 이벤트(2026-12-14 이스터에그 ①). 없으면 null. 옛 서버 응답에는 없다. */
  event?: EventKind | null;
  /** 시험용 환경 변수(KANT_FORCE_EVENT)로 고정한 경우 true. 앱은 이때만 event 를 그대로 믿고, 아니면 서버 시각으로 직접 판정한다(자정에 저절로 바뀌게). */
  eventForced?: boolean;
}
/** 서버 시각(ms) → 게임 시각(0~23). 기준은 유닉스 시각 0 = 게임 0시라서 서버·시험이 같은 값을 얻는다. */
export function gameHourAt(ms: number): number {
  return Math.floor((((ms % GAME_DAY_MS) + GAME_DAY_MS) % GAME_DAY_MS) / 60_000);
}
/** 서버 시각 → 시간대. 앱은 직접 계산하지 않고 TIME_PATH 로 받는다. */
export function timePeriodAt(ms: number): TimePeriod {
  const hour = gameHourAt(ms);
  if (hour >= 4 && hour < 10) return "morning";
  if (hour >= 10 && hour < 20) return "day";
  return "night";
}

// ---- 이스터에그 ① 크리스마스·새해(2026-12-14): 한국 시간(KST) 12/24~25 = 크리스마스, 1/1 = 새해. 광장 NPC 에게 말을 걸면 계정당 해마다 한 번 선물 ----
export type EventKind = "christmas" | "newyear";
export const EVENT_KINDS: readonly EventKind[] = ["christmas", "newyear"];
/** 서버 시각(ms) → 그때 열린 이벤트(KST). 12/24 00:00 ~ 12/25 23:59:59 = christmas, 1/1 하루 = newyear, 그 밖 null. */
export function eventAt(ms: number): EventKind | null {
  const d = new Date(ms + 9 * 3600 * 1000);
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  if (month === 12 && (day === 24 || day === 25)) return "christmas";
  if (month === 1 && day === 1) return "newyear";
  return null;
}
/** 선물이 해마다 한 번인 기준 해(KST). 크리스마스·새해는 서로 다른 이벤트라 해가 같아도 따로 받는다. */
export const kstYear = (ms: number): number => new Date(ms + 9 * 3600 * 1000).getUTCFullYear();
// ---- 이스터에그 ③ 개발자 방(2026-12-14): 도감 완성 증서 ----
export const DEVROOM_CERT_PATH = "/devroom/certificate";
/** 가방 중요한 물건 id. 상점에는 없고 개발자 방 '만든 사람'만 준다(계정당 한 번). */
export const DEX_CERTIFICATE_ITEM = "dex-certificate";
export interface DevroomCertResponse {
  ok: true;
  /** true 면 이미 받았다(아무것도 더 주지 않는다). */
  already: boolean;
}
/** 오류 코드: not_complete(409, 열린 세대 도감을 환상 제외 전부 채우지 않았다), battle_active·duel_active·trade_active(409). */
export const EVENT_GIFT_PATH = "/event/gift";
/** 이벤트 NPC 가 서는 칸: 광장 지도 안쪽 좌표(센터 문 앞 길가, 길을 막지 않는다). 월드 좌표는 world.json 의 plaza 지도 위치를 더한다. */
export const EVENT_NPC_LOCAL = { x: 12, y: 10 } as const;
/** 말 걸 때 내 위치와 NPC 칸 사이 허용 거리(맨해튼, 칸 보고가 한 걸음 늦을 수 있어 넉넉히). */
export const EVENT_RANGE = 3;
/**
 * 이벤트별 선물. claim = 받음 기록(event_gifts.event)의 키 — 선물을 바꿔 이미 받은 계정에도 다시 주려면 새 키를 쓴다.
 * legends = 바로 받는 이로치 전설·환상 마리 수, anyEggs = 모든 종이 나오는 이로치 확정 알 수.
 */
export interface EventGift {
  claim: string;
  item?: string;
  qty?: number;
  legends?: number;
  anyEggs?: number;
}
export const EVENT_GIFTS: Record<EventKind, EventGift> = {
  christmas: { claim: "christmas2", legends: 2, anyEggs: 5 },
  newyear: { claim: "newyear", item: "poke-ball", qty: 10 },
};
export interface EventGiftResponse {
  ok: true;
  event: EventKind;
  /** true 면 올해 이미 받았다(인사만, 아무것도 안 줬다). */
  already: boolean;
  input?: number;
  item?: string;
  nameKo?: string;
  qty?: number;
}
/** 오류 코드: no_event(409, 지금 이벤트 기간이 아니다), too_far(400), battle_active·duel_active·trade_active(409). */
