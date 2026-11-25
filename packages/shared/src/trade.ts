// 플레이어 교환. 서버가 기준 상태이고, 앱은 선택·확인만 보낸다. 교환 대상은 박스에 있는 포켓몬뿐이다(2026-11-25 변경: 파티 포켓몬 -> 박스 포켓몬). 서로 내놓은 칸을 맞바꿔 들어간다.
// 흐름: 신청(POST TRADE_INVITE_PATH) → 상대에게 WebSocket trade_invite → 수락(POST TRADE_ACCEPT_PATH) → 양쪽 trade_start
//       → 각자 내놓을 포켓몬 선택(POST TRADE_OFFER_PATH, 확인 전까지 다시 고를 수 있다) → 양쪽 선택이 모이면 서로의 정보가 보인다
//       → 둘 다 확인(POST TRADE_CONFIRM_PATH)하면 서버가 한 트랜잭션으로 맞바꾸고 양쪽에 trade_end(done).
//       → 한쪽이 "아니요"(POST TRADE_CANCEL_PATH)·연결 끊김·시간 초과면 아무것도 바뀌지 않고 trade_end(cancelled).
// 모든 요청은 Authorization: Bearer 토큰(player). 끊겼다 돌아오면 GET TRADE_PATH 로 진행 중인 교환을 다시 받는다.

export const TRADE_PATH = "/trade";
export const TRADE_INVITE_PATH = "/trade/invite";
export const TRADE_ACCEPT_PATH = "/trade/accept";
export const TRADE_DECLINE_PATH = "/trade/decline";
export const TRADE_CANCEL_PATH = "/trade/cancel";
export const TRADE_OFFER_PATH = "/trade/offer";
export const TRADE_CONFIRM_PATH = "/trade/confirm";

/** 신청에 상대가 응답해야 하는 시간(ms). 지나면 신청이 취소된다. */
export const TRADE_INVITE_TIMEOUT_MS = 30_000;
/** 수락한 뒤 교환이 끝나야 하는 전체 시간. 넘으면 취소된다. */
export const TRADE_TOTAL_MS = 90_000;

/** 상대에게 보여 주는 포켓몬 정보(개체값·기술은 숨긴다). */
export interface TradeMonInfo {
  speciesId: number;
  nameKo: string;
  level: number;
  nature: string;
  ability: string;
  types: { id: number; nameKo: string }[];
}

export interface TradeView {
  tradeId: string;
  /** choose = 각자 고르는 중, confirm = 양쪽이 골라서 서로 정보를 보고 확인하는 중 */
  phase: "choose" | "confirm";
  partner: { id: string; name: string };
  /** 내가 내놓은 박스 포켓몬 id(고르기 전 null) */
  myOfferId: string | null;
  /** 상대가 골랐는지 */
  foeChosen: boolean;
  /** 상대가 내놓은 포켓몬 정보. 양쪽이 모두 고른 뒤(phase confirm)에만 온다. */
  foeMon: TradeMonInfo | null;
  /** 내가 내놓는 포켓몬 정보(phase confirm 에서 확인 창에 쓴다) */
  myMon: TradeMonInfo | null;
  myConfirmed: boolean;
  foeConfirmed: boolean;
  /** 서버가 응답을 만든 시점 기준 남은 시간(ms). 표시용이고 판정은 서버 시계로만 한다. */
  leftMs: number;
}

export type TradeCancelReason = "declined" | "timeout" | "cancelled" | "offline" | "not_ready" | "failed";

export interface TradeEnd {
  tradeId: string;
  result: "done" | "cancelled";
  /** result 가 cancelled 일 때 */
  reason?: TradeCancelReason;
  /** result 가 done 일 때: 내가 내준 것·받은 것(받은 개체의 새 id 포함) */
  gave?: TradeMonInfo & { id: string };
  got?: TradeMonInfo & { id: string };
}

// ---- WebSocket 서버 → 앱 ----
export type TradeWsMessage =
  /** 교환 신청이 왔다. 수락·거절은 inviteId 로. expiresInMs 뒤에 자동 취소된다. */
  | { type: "trade_invite"; inviteId: string; fromId: string; fromName: string; expiresInMs: number }
  /** 신청이 수락되기 전에 취소됐다(거절·시간 초과·신청자 취소·조건 변경). 양쪽에 간다. */
  | { type: "trade_cancelled"; inviteId: string; reason: TradeCancelReason }
  /** 수락되어 교환이 시작됐다. 양쪽에 각자 시점으로 간다. */
  | { type: "trade_start"; view: TradeView }
  /** 상대의 선택·확인이 바뀌었다. */
  | { type: "trade_update"; view: TradeView }
  /** 교환이 끝났다(완료 또는 취소). 양쪽에 간다. */
  | { type: "trade_end"; end: TradeEnd };

// ---- HTTP ----
export interface TradeInviteRequest {
  targetId: string;
}
export interface TradeInviteResponse {
  inviteId: string;
  expiresInMs: number;
}
export interface TradeInviteIdRequest {
  inviteId: string;
}
export interface TradeStartResponse {
  view: TradeView;
}
export interface TradeOfferRequest {
  tradeId: string;
  /** 내놓을 박스 포켓몬 id */
  creatureId: string;
}
export interface TradeConfirmRequest {
  tradeId: string;
}
/** 취소("아니요")는 진행 중이면 tradeId, 아직 수락 전 신청이면 inviteId 로 보낸다. */
export interface TradeCancelRequest {
  tradeId?: string;
  inviteId?: string;
}
/** offer·confirm 의 응답. 이 요청으로 교환이 끝났으면 view 는 null 이고 end 가 온다(재전송하면 같은 end). */
export interface TradeActionResponse {
  view: TradeView | null;
  end: TradeEnd | null;
}
export interface TradeStateResponse {
  trade: TradeView | null;
  pendingInvite: { inviteId: string; direction: "out" | "in"; otherId: string; otherName: string; expiresInMs: number } | null;
  /** 가장 최근에 끝난 교환 결과(재접속해서 trade_end 를 못 받았을 때). 다음 교환을 시작하면 지운다. */
  lastEnd: TradeEnd | null;
}
/**
 * 오류 코드(HTTP 상태):
 *  invalid_request(400), self_trade(400), target_not_found(404), no_invite(404), no_trade(404),
 *  not_adjacent(409), not_in_field(409), target_offline(409), already_in_trade(409, 나 또는 상대가 교환 중),
 *  invite_pending(409), already_in_duel(409, 대전 중이거나 대전 신청 중), in_wild_battle(409), foe_not_ready(409),
 *  creature_not_found(404, 내 포켓몬이 아님), not_in_box(409, 박스에 있는 포켓몬만 내놓을 수 있다), no_tradable(409, 박스에 포켓몬이 없다),
 *  not_chosen(409, 아직 양쪽이 고르지 않아 확인할 수 없다), stale_offer(409),
 *  gamedata_missing(503), trade_active(409, 교환 중에는 포켓몬 상태·명단을 바꾸는 요청을 할 수 없다).
 */
export type TradeErrorCode = string;
