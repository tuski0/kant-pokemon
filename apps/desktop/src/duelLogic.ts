// 플레이어 대전 신청·수락 흐름의 순수한 부분(상태 변환, 문구, 앞 칸 판정). 화면·네트워크는 duelState.ts / DuelOverlay.tsx.
import type { DuelActionResponse, DuelEnd, DuelMoveInfo, DuelStateResponse, DuelView, DuelWsMessage } from "@kant/shared";
import { resultText, startDuelSession } from "./duelBattle";
import { withSubjectParticle } from "./josa";
import type { BattleSession } from "./ui";

export type DuelUi =
  | { kind: "none" }
  /** 필드에서 상대를 바라보고 A: 대전 신청 / 교환 신청 / 취소 */
  | { kind: "select"; targetId: string; name: string }
  /** 내가 신청하고 응답을 기다리는 중 */
  | { kind: "out"; inviteId: string; name: string; expiresAt: number }
  /** 상대가 신청해서 받을지 묻는 중 */
  | { kind: "in"; inviteId: string; name: string; expiresAt: number }
  /** 결과 안내(거절·시간 초과·오류·대전 종료). 눌러서 닫는다 */
  | { kind: "info"; text: string };

/** 아직 화면에 보여 주지 않은 서버 알림(재생 순서대로). 턴은 사건을 차례로 보여 주고, 끝은 마지막 사건 뒤에 결과를 보인다. */
export type DuelItem =
  | { kind: "turn"; events: unknown[]; moveInfo: Record<number, DuelMoveInfo>; view: DuelView }
  | { kind: "end"; end: DuelEnd; events: unknown[]; moveInfo: Record<number, DuelMoveInfo> };

/** 대전 전투 화면의 표시 상태. */
export interface DuelPlay {
  /** 위 화면이 그리는 값(사건을 재생하는 동안 서버 상태보다 한 박자 늦다). 대전이 없으면 null */
  session: BattleSession | null;
  queue: DuelItem[];
  /** 대전이 끝났다(결과 알림을 받았다). 재생이 끝나면 결과 문장을 보이고 A 로 닫는다 */
  end: DuelEnd | null;
  /** duel 을 받은 시각(ms). 시간 표시를 로컬에서 줄여 가는 기준 */
  syncedAt: number;
  /** 지금까지 받은 가장 큰 행동 번호(같은 알림이 두 번 와도 한 번만 재생한다) */
  seenTurn: number;
}
export const IDLE_PLAY: DuelPlay = { session: null, queue: [], end: null, syncedAt: 0, seenTurn: -1 };

export interface DuelState {
  ui: DuelUi;
  /** 진행 중인 대전(내 시점, 서버가 준 가장 최근 상태). 있으면 필드 걷기를 막는다 */
  duel: DuelView | null;
  play: DuelPlay;
}
export const INITIAL_DUEL: DuelState = { ui: { kind: "none" }, duel: null, play: IDLE_PLAY };

/** 서버 오류 코드 → 화면 문구 */
export function duelErrorText(code: string): string {
  switch (code) {
    case "not_adjacent":
      return "상대가 앞에 있지 않다.";
    case "not_in_field":
      return "지금은 대전을 신청할 수 없는 곳에 있다.";
    case "already_in_duel":
      return "이미 대전 중이다.";
    case "already_in_trade":
      return "교환 중이라 대전할 수 없다.";
    case "invite_pending":
      return "이미 다른 대전 신청을 주고받는 중이다.";
    case "in_wild_battle":
      return "야생 포켓몬과 싸우는 중이라 대전할 수 없다.";
    case "no_party":
      return "파티에 포켓몬이 없다.";
    case "party_fainted":
      return "싸울 수 있는 포켓몬이 없다.";
    case "target_offline":
      return "상대가 접속해 있지 않다.";
    case "target_not_found":
      return "상대를 찾을 수 없다.";
    case "self_duel":
      return "자기 자신과는 대전할 수 없다.";
    case "no_invite":
      return "이미 끝난 대전 신청이다.";
    case "foe_not_ready":
      return "상대가 지금은 대전할 수 없는 상태다.";
    case "no_duel":
      return "진행 중인 대전이 없다.";
    case "duel_active":
      return "대전 중에는 할 수 없다.";
    case "session_invalid":
      return "로그인이 풀렸다. 다시 로그인해 주세요.";
    case "network":
      return "서버에 연결하지 못했다.";
    default:
      return "대전을 진행하지 못했다.";
  }
}

/** 신청이 취소된 이유 → 신청한 사람에게 보일 문장(조용히 닫을 때는 null) */
export function cancelledText(reason: string, direction: "out" | "in", name: string): string | null {
  if (reason === "cancelled") return direction === "out" ? null : `${withSubjectParticle(name)} 대전 신청을 취소했다.`;
  if (direction === "in") {
    if (reason === "timeout") return "대전 신청이 시간 초과로 취소되었다.";
    return reason === "offline" ? `${withSubjectParticle(name)} 접속을 끊었다.` : null;
  }
  switch (reason) {
    case "declined":
      return `${withSubjectParticle(name)} 대전을 거절했다.`;
    case "timeout":
      return `${withSubjectParticle(name)} 응답하지 않아 대전 신청이 취소되었다.`;
    case "offline":
      return `${withSubjectParticle(name)} 접속을 끊어 대전 신청이 취소되었다.`;
    case "not_ready":
      return "지금은 대전을 시작할 수 없는 상태다.";
    default:
      return "대전 신청이 취소되었다.";
  }
}

const info = (text: string | null): DuelUi => (text ? { kind: "info", text } : { kind: "none" });
const inviteIdOf = (ui: DuelUi): string | null => (ui.kind === "out" || ui.kind === "in" ? ui.inviteId : null);

/** 새 대전을 화면에 올린다(상태 복구든 시작이든). 사건 재생 없이 지금 상태 그대로. */
function freshDuel(view: DuelView, now: number, message?: string): DuelState {
  return { ui: { kind: "none" }, duel: view, play: { session: startDuelSession(view, message), queue: [], end: null, syncedAt: now, seenTurn: view.turn } };
}

/** 턴 결과를 재생 줄에 붙이고 서버 상태를 새로 한다. 이미 받은 번호면 무시한다(재전송·HTTP 응답과 WebSocket 알림이 겹칠 때). */
export function enqueueTurn(s: DuelState, m: { events: unknown[]; moveInfo: Record<number, DuelMoveInfo>; view: DuelView }, now: number): DuelState {
  if (!s.duel) return freshDuel(m.view, now);
  if (s.play.end || m.view.duelId !== s.duel.duelId || m.view.turn <= s.play.seenTurn) return s;
  const item: DuelItem = { kind: "turn", events: m.events, moveInfo: m.moveInfo, view: m.view };
  return { ...s, duel: m.view, play: { ...s.play, queue: [...s.play.queue, item], syncedAt: now, seenTurn: m.view.turn } };
}

/** 대전 끝을 재생 줄 맨 뒤에 붙인다. 두 번 받아도(HTTP 응답 + WebSocket) 한 번만. */
export function enqueueEnd(s: DuelState, end: DuelEnd, events: unknown[], moveInfo: Record<number, DuelMoveInfo>): DuelState {
  if (!s.duel) return { ...s, ui: { kind: "info", text: resultText(end) } };
  if (s.play.end) return s;
  return { ...s, play: { ...s.play, end, queue: [...s.play.queue, { kind: "end", end, events, moveInfo }] } };
}

/** 서버 상태만 새로 받았을 때(행동을 보낸 응답·선택 시간 시작·복구). 재생 중인 화면 값(session)은 건드리지 않는다. */
function refreshView(s: DuelState, view: DuelView, now: number): DuelState {
  if (!s.duel || view.duelId !== s.duel.duelId) return freshDuel(view, now, "대전 중!");
  if (view.turn < s.duel.turn) return s;
  const idle = s.play.queue.length === 0 && !s.play.end;
  // 놓친 턴이 있으면(재접속) 사건 재생 없이 지금 상태로 맞춘다
  const session = idle && s.play.session && s.play.session.view.turn !== view.turn ? startDuelSession(view, "대전 중!") : s.play.session;
  return { ...s, duel: view, play: { ...s.play, session, syncedAt: now, seenTurn: Math.max(s.play.seenTurn, view.turn) } };
}

/** 행동을 보낸 HTTP 응답을 반영한다. */
export function applyActionResponse(s: DuelState, r: DuelActionResponse, now: number): DuelState {
  if (r.end) return enqueueEnd(s, r.end, r.events, r.moveInfo);
  if (r.resolved && r.view) return enqueueTurn(s, { events: r.events, moveInfo: r.moveInfo, view: r.view }, now);
  if (r.view) return refreshView(s, r.view, now);
  return s;
}

/** WebSocket 대전 이벤트를 상태에 반영한다. */
export function applyEvent(s: DuelState, ev: DuelWsMessage, now: number): DuelState {
  switch (ev.type) {
    case "duel_invite":
      // 대전 중이거나 내가 이미 신청을 기다리는 중이면 무시한다(서버가 이런 신청은 거절한다). 선택 창이나 안내가 열려 있으면 덮어쓴다.
      if (s.duel || s.ui.kind === "out" || s.ui.kind === "in") return s;
      return { ...s, ui: { kind: "in", inviteId: ev.inviteId, name: ev.fromName, expiresAt: now + ev.expiresInMs } };
    case "duel_cancelled": {
      const mine = s.ui;
      if ((mine.kind !== "out" && mine.kind !== "in") || mine.inviteId !== ev.inviteId) return s;
      return { ...s, ui: info(cancelledText(ev.reason, mine.kind, mine.name)) };
    }
    case "duel_start":
      return freshDuel(ev.view, now);
    case "duel_turn":
      return enqueueTurn(s, ev, now);
    case "duel_phase":
      return refreshView(s, ev.view, now);
    case "duel_end":
      return enqueueEnd(s, ev.end, ev.events, ev.moveInfo);
    default:
      return s;
  }
}

/** `GET /duel` 응답(앱 시작·재접속)으로 상태를 복구한다. */
export function applyServerState(s: DuelState, r: DuelStateResponse, now: number): DuelState {
  if (r.duel) {
    if (s.duel) return refreshView(s, r.duel, now);
    return freshDuel(r.duel, now, "대전 중!");
  }
  const p = r.pendingInvite;
  if (p) {
    const ui: DuelUi = { kind: p.direction === "out" ? "out" : "in", inviteId: p.inviteId, name: p.otherName, expiresAt: now + p.expiresInMs };
    return { ...s, duel: null, play: IDLE_PLAY, ui };
  }
  // 신청도 대전도 없는데 신청 창이 열려 있으면(놓친 취소) 닫는다
  if (!s.duel && (s.ui.kind === "out" || s.ui.kind === "in")) return { ...s, ui: { kind: "none" } };
  if (s.duel) {
    if (s.play.end) return s; // 끝난 대전의 결과를 재생 중이다
    // 놓친 종료 알림: 결과가 있으면 결과 문장까지 보이고, 없으면 조용히 필드로 돌아간다
    return r.lastEnd ? enqueueEnd(s, r.lastEnd, [], {}) : { ...s, duel: null, play: IDLE_PLAY, ui: { kind: "none" } };
  }
  return s;
}

/** 신청 창의 30초가 지났으면 닫는다(서버의 취소 알림이 늦거나 못 왔을 때 대비). */
export function expireUi(s: DuelState, now: number): DuelState {
  const ui = s.ui;
  if ((ui.kind === "out" || ui.kind === "in") && now >= ui.expiresAt) return { ...s, ui: info(cancelledText("timeout", ui.kind, ui.name)) };
  return s;
}

/** 걷기·메뉴 키를 막아야 하는가(창이 열려 있거나 대전 중). */
export const blocksField = (s: DuelState): boolean => s.ui.kind !== "none" || s.duel !== null;

export { inviteIdOf };

// ---------- 앞 칸 판정 ----------
type Facing = "up" | "down" | "left" | "right";
const STEP: Record<Facing, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export interface FrontOther {
  id: string;
  name: string;
  x: number;
  y: number;
}

/** 내가 바라보는 앞 칸에 있는 다른 플레이어(없으면 null). 서버는 방향을 보지 않으므로 앱이 판정한다. */
export function playerInFront(others: FrontOther[], me: { x: number; y: number; facing: Facing }): FrontOther | null {
  const [dx, dy] = STEP[me.facing];
  return others.find((o) => o.x === me.x + dx && o.y === me.y + dy) ?? null;
}
