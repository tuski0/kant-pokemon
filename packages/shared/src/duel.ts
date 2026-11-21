// 플레이어 수동 대전(싱글배틀). 서버가 기준 상태이고, 앱은 선택만 보낸다.
// 흐름: 신청(POST DUEL_INVITE_PATH) → 상대에게 WebSocket duel_invite → 수락(POST DUEL_ACCEPT_PATH)
//       → 양쪽 duel_start → 매 턴 양쪽이 DUEL_ACTION_PATH 로 행동 → 둘 다 고르면 양쪽 duel_turn → ... → duel_end.
// 모든 요청은 Authorization: Bearer 토큰(player). 끊겼다 돌아오면 GET DUEL_PATH 로 진행 중인 대전을 다시 받는다.
import type { WildMonView } from "./index.js";

export const DUEL_PATH = "/duel";
export const DUEL_INVITE_PATH = "/duel/invite";
export const DUEL_ACCEPT_PATH = "/duel/accept";
export const DUEL_DECLINE_PATH = "/duel/decline";
export const DUEL_CANCEL_PATH = "/duel/cancel";
export const DUEL_ACTION_PATH = "/duel/action";
export const DUEL_FORFEIT_PATH = "/duel/forfeit";
/** 턴 연출을 끝냈다는 신호. 양쪽이 보내면 그때부터 선택 시간이 흐른다. */
export const DUEL_READY_PATH = "/duel/ready";

/** 신청에 상대가 응답해야 하는 시간(ms). 지나면 신청이 취소된다. */
export const DUEL_INVITE_TIMEOUT_MS = 30_000;
/** 한 턴 행동 선택 시간. 넘기면 서버가 고를 수 있는 행동 중 무작위로 고른다. */
export const DUEL_TURN_MS = 45_000;
/** 플레이어별 "내 시간". 행동 선택에 쓴 시간을 합산하고, 다 쓰면 패배. */
export const DUEL_BANK_MS = 7 * 60_000;
/** 대전 전체 시간. 끝나면 남은 포켓몬 수 → 남은 HP 비율 순으로 판정. */
export const DUEL_TOTAL_MS = 20 * 60_000;
/** 한 턴이 처리된 뒤 한쪽이 ready 를 안 보내도 이 시간이 지나면 선택 시간을 시작한다(멈춘 앱 보호). */
export const DUEL_READY_MS = 15_000;
/** 대전 중 연결이 끊긴 채 이 시간이 지나면 그 쪽 패배. */
export const DUEL_DISCONNECT_MS = 30_000;

/** 상대 포켓몬(앞에 나온 것). 기술 목록·PP 는 숨긴다. */
export type DuelFoeMonView = Omit<WildMonView, "moves" | "creatureId">;

/** 한 플레이어가 보는 대전 상태. me = 나, foe = 상대. */
export interface DuelView {
  duelId: string;
  /**
   * 행동 번호. 행동을 보낼 때 그대로 `turn` 에 넣는다. 턴 하나가 처리되거나 강제 교체가 처리될 때마다 1 오른다.
   * (야생 전투의 turn 과 달리 강제 교체에서도 오르므로 재전송이 두 번 처리되지 않는다.)
   */
  turn: number;
  /** choose = 기술·교체 선택, force_switch = 기절한 쪽만 남은 포켓몬 중 교체 선택 */
  phase: "choose" | "force_switch";
  me: { name: string; party: WildMonView[]; active: number };
  foe: { id: string; name: string; active: DuelFoeMonView; partyTotal: number; partyAlive: number };
  /** 내가 지금 행동을 골라야 한다(force_switch 에서 상대만 골라야 하면 false). */
  /** 턴 연출을 기다리는 중. true 인 동안은 선택 시간(turnLeftMs·내 시간)이 흐르지 않는다. 양쪽이 ready 를 보내거나 DUEL_READY_MS 가 지나면 false. */
  waitingReady: boolean;
  needAction: boolean;
  /** 이번 번호에 내가 이미 행동을 보냈다(상대를 기다리는 중). 상대가 뭘 골랐는지는 보내 주지 않는다. */
  submitted: boolean;
  /** 서버가 이 응답을 만든 시점 기준 남은 시간(ms). 화면 표시용이고 판정은 서버 시계로만 한다. */
  turnLeftMs: number;
  myBankLeftMs: number;
  foeBankLeftMs: number;
  totalLeftMs: number;
}

export type DuelEndReason = "faint" | "forfeit" | "bank_time" | "total_time" | "disconnect";
export interface DuelEnd {
  duelId: string;
  /** 내 시점의 결과 */
  result: "win" | "lose" | "draw";
  reason: DuelEndReason;
  /** 승자 계정 id(무승부면 null) */
  winnerId: string | null;
  /** 내 파티가 전원 기절해 서버가 회복시켰다(앱은 센터 문 앞으로 순간이동) */
  wiped?: boolean;
  /** total_time 판정에 쓴 남은 포켓몬 수·HP 비율이 있으면 */
  detail?: { myAlive: number; foeAlive: number; myHpRatio: number; foeHpRatio: number };
}

/** 이벤트에 나온 기술의 표시 정보(기술 id → 이름 등). 상대 기술 이름 문장에 쓴다. */
export interface DuelMoveInfo {
  identifier: string;
  cls: "physical" | "special" | "status";
  nameKo: string;
  typeId: number;
}

// ---- WebSocket 서버 → 앱 ----
export type DuelWsMessage =
  /** 대전 신청이 왔다. 수락·거절은 inviteId 로. expiresInMs 뒤에 자동 취소된다. */
  | { type: "duel_invite"; inviteId: string; fromId: string; fromName: string; expiresInMs: number }
  /** 신청이 취소됐다(거절·시간 초과·신청자 취소·조건 변경). 양쪽에 간다. */
  | { type: "duel_cancelled"; inviteId: string; reason: "declined" | "timeout" | "cancelled" | "offline" | "not_ready" }
  /** 수락되어 대전이 시작됐다. 양쪽에 각자 시점으로 간다. */
  | { type: "duel_start"; view: DuelView }
  /**
   * 한 번의 처리 결과(턴 진행 또는 강제 교체). events 는 @kant/battle 의 BattleEvent 와 같은 형식이고
   * 내 시점이다(side 0 = 나, 1 = 상대). view 는 처리 뒤의 상태(phase 가 force_switch 면 기절한 쪽이 교체를 골라야 한다).
   */
  | { type: "duel_turn"; events: unknown[]; moveInfo: Record<number, DuelMoveInfo>; view: DuelView }
  /** 연출 대기가 끝나 선택 시간이 시작됐다(상대가 ready 를 보냈거나 15초가 지났을 때). 새 view 를 준다. */
  | { type: "duel_phase"; view: DuelView }
  /** 대전이 끝났다. 포켓몬 HP·PP·상태는 이미 저장됐다(경험치·보상은 아직 없다). */
  | { type: "duel_end"; end: DuelEnd; events: unknown[]; moveInfo: Record<number, DuelMoveInfo> };

// ---- HTTP ----
export interface DuelInviteRequest {
  /** 상대 계정 id(필드 presence 의 id) */
  targetId: string;
}
export interface DuelInviteResponse {
  inviteId: string;
  expiresInMs: number;
}
export interface DuelInviteIdRequest {
  inviteId: string;
}
/** 수락 응답은 대전 시작 상태(내 시점). 상대에게도 duel_start 가 간다. */
export interface DuelStartResponse {
  view: DuelView;
}
export type DuelAction = ({ kind: "move"; slot: number } | { kind: "switch"; to: number }) & { turn: number };
export interface DuelActionResponse {
  /** 보냈다. 상대가 아직 안 골랐으면 resolved=false(처리되면 WebSocket duel_turn 이 온다). 처리됐으면 resolved=true 와 이벤트가 같이 온다. */
  resolved: boolean;
  view: DuelView | null;
  events: unknown[];
  moveInfo: Record<number, DuelMoveInfo>;
  /** 이 요청으로 대전이 끝났으면 */
  end: DuelEnd | null;
}
export interface DuelReadyRequest {
  /** 연출이 끝난 턴 번호(DuelView.turn). 재전송해도 안전하다. */
  turn: number;
}
export interface DuelReadyResponse {
  view: DuelView;
}
export interface DuelStateResponse {
  /** 진행 중인 대전 */
  duel: DuelView | null;
  /** 보낸 신청이 응답을 기다리는 중(신청자) / 받은 신청(상대) */
  pendingInvite: { inviteId: string; direction: "out" | "in"; otherId: string; otherName: string; expiresInMs: number } | null;
  /** 가장 최근에 끝난 대전 결과(재접속해서 duel_end 를 못 받았을 때). 다음 대전을 시작하면 지운다. */
  lastEnd: DuelEnd | null;
}
/**
 * 오류 코드(HTTP 상태):
 *  invalid_request(400), invalid_action(400), self_duel(400), target_not_found(404), no_invite(404), no_duel(404),
 *  not_adjacent(409, 바로 앞 칸이 아님), not_in_field(409, 나 또는 상대가 필드 위치가 없음 = 건물 안·접속 전),
 *  target_offline(409), already_in_duel(409, 나 또는 상대가 대전 중), invite_pending(409, 이미 신청을 주고받는 중),
 *  in_wild_battle(409, 나 또는 상대가 야생 전투 중), no_party(400), party_fainted(400), foe_not_ready(409, 수락 시 신청자 파티가 못 쓰는 상태),
 *  stale_turn(409), already_chosen(409, 같은 턴에 다른 행동을 다시 보냄), not_your_turn(409, 강제 교체 중 상대 차례),
 *  gamedata_missing(503), duel_active(409, 대전 중에는 포켓몬 상태·명단을 바꾸는 요청을 할 수 없다).
 * 같은 턴·같은 행동의 재전송은 오류 없이 현재 상태를 돌려준다(두 번 처리되지 않는다).
 */
export type DuelErrorCode = string;
