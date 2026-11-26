// 플레이어 교환 흐름의 순수한 부분(상태 변환, 문구, 내놓을 수 있는지 규칙). 화면·네트워크는 tradeState.ts / TradeOverlay.tsx.
import type { TradeCancelReason, TradeEnd, TradeStateResponse, TradeView, TradeWsMessage } from "@kant/shared";
import { withObjectParticle, withSubjectParticle, withWaParticle } from "./josa";

export type TradeUi =
  | { kind: "none" }
  /** 내가 신청하고 응답을 기다리는 중 */
  | { kind: "out"; inviteId: string; name: string; expiresAt: number }
  /** 상대가 신청해서 받을지 묻는 중 */
  | { kind: "in"; inviteId: string; name: string; expiresAt: number }
  /** 결과 안내(거절·시간 초과·오류). 눌러서 닫는다 */
  | { kind: "info"; text: string };

export interface TradeState {
  ui: TradeUi;
  /** 진행 중인 교환(내 시점, 서버가 준 가장 최근 상태). 있으면 필드 걷기를 막는다 */
  trade: TradeView | null;
  /** 교환이 끝났다(완료·취소). 결과 문장을 보이고 A 로 닫는다 */
  end: TradeEnd | null;
  /** 끝난 교환의 상대 이름(결과 문장용) */
  partnerName: string;
}
export const INITIAL_TRADE: TradeState = { ui: { kind: "none" }, trade: null, end: null, partnerName: "" };

/** 서버 오류 코드 → 화면 문구 */
export function tradeErrorText(code: string): string {
  switch (code) {
    case "not_adjacent":
      return "상대가 앞에 있지 않다.";
    case "not_in_field":
      return "지금은 교환을 신청할 수 없는 곳에 있다.";
    case "already_in_trade":
      return "이미 교환 중이다.";
    case "already_in_duel":
      return "대전 중이라 교환할 수 없다.";
    case "invite_pending":
      return "이미 다른 신청을 주고받는 중이다.";
    case "in_wild_battle":
      return "야생 포켓몬과 싸우는 중이라 교환할 수 없다.";
    case "no_tradable":
      return "내놓을 수 있는 포켓몬이 없다. 교환은 박스에 있는 포켓몬끼리 한다. 포켓몬을 박스에 맡겨 두자.";
    case "target_offline":
      return "상대가 접속해 있지 않다.";
    case "target_not_found":
      return "상대를 찾을 수 없다.";
    case "self_trade":
      return "자기 자신과는 교환할 수 없다.";
    case "no_invite":
      return "이미 끝난 교환 신청이다.";
    case "foe_not_ready":
      return "상대가 지금은 교환할 수 없는 상태다.";
    case "no_trade":
      return "진행 중인 교환이 없다.";
    case "not_in_box":
      return "박스에 있는 포켓몬만 내놓을 수 있다.";
    case "creature_not_found":
      return "그 포켓몬을 찾을 수 없다.";
    case "not_chosen":
      return "아직 양쪽이 포켓몬을 고르지 않았다.";
    case "trade_active":
      return "교환 중에는 할 수 없다.";
    case "session_invalid":
      return "로그인이 풀렸다. 다시 로그인해 주세요.";
    case "network":
      return "서버에 연결하지 못했다.";
    default:
      return "교환을 진행하지 못했다.";
  }
}

/** 신청이 취소된 이유 → 화면 문장(조용히 닫을 때는 null) */
export function cancelledText(reason: TradeCancelReason | string, direction: "out" | "in", name: string): string | null {
  if (reason === "cancelled") return direction === "out" ? null : `${withSubjectParticle(name)} 교환 신청을 취소했다.`;
  if (direction === "in") {
    if (reason === "timeout") return "교환 신청이 시간 초과로 취소되었다.";
    return reason === "offline" ? `${withSubjectParticle(name)} 접속을 끊었다.` : null;
  }
  switch (reason) {
    case "declined":
      return `${withSubjectParticle(name)} 교환을 거절했다.`;
    case "timeout":
      return `${withSubjectParticle(name)} 응답하지 않아 교환 신청이 취소되었다.`;
    case "offline":
      return `${withSubjectParticle(name)} 접속을 끊어 교환 신청이 취소되었다.`;
    case "not_ready":
      return "지금은 교환을 시작할 수 없는 상태다.";
    default:
      return "교환 신청이 취소되었다.";
  }
}

/** 교환이 끝났을 때 보일 문장. 완료면 서로 맞바꾼 문장, 취소면 이유. */
export function endText(end: TradeEnd, partner: string): string {
  if (end.result === "done" && end.gave && end.got) return `${withWaParticle(end.gave.nameKo)} ${withObjectParticle(end.got.nameKo)} 교환했다!`;
  switch (end.reason) {
    case "declined":
      return "교환이 이루어지지 않았다. 아무것도 바뀌지 않았다.";
    case "timeout":
      return "시간이 지나 교환이 취소되었다. 아무것도 바뀌지 않았다.";
    case "offline":
      return `${withSubjectParticle(partner || "상대")} 접속을 끊어 교환이 취소되었다. 아무것도 바뀌지 않았다.`;
    case "failed":
      return "교환을 마치지 못해 취소되었다. 아무것도 바뀌지 않았다.";
    default:
      return "교환이 취소되었다. 아무것도 바뀌지 않았다.";
  }
}

/** 고르는 화면 한 쪽에 보이는 포켓몬 수(2x3 칸). 박스 포켓몬은 여러 쪽으로 나눠 보인다. */
export const TRADE_PAGE = 6;

/**
 * 박스 포켓몬 목록(전체 total 마리)에서 방향키로 고른 칸을 옮긴다. 한 쪽(2x3) 안에서는 칸을 옮기고,
 * 쪽의 끝에서 아래·오른쪽이면 다음 쪽 첫 칸, 위·왼쪽이면 앞 쪽 마지막 칸으로 넘어간다. 갈 곳이 없으면 그대로.
 */
export function moveBoxSel(sel: number, ak: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight", total: number): number {
  const page = Math.floor(sel / TRADE_PAGE);
  const local = sel % TRADE_PAGE;
  const col = local % 2;
  const row = Math.floor(local / 2);
  let nCol = col;
  let nRow = row;
  if (ak === "ArrowLeft") nCol = col - 1;
  else if (ak === "ArrowRight") nCol = col + 1;
  else if (ak === "ArrowUp") nRow = row - 1;
  else nRow = row + 1;
  if (nCol >= 0 && nCol <= 1 && nRow >= 0 && nRow <= 2) {
    const idx = page * TRADE_PAGE + nRow * 2 + nCol;
    return idx < total ? idx : sel;
  }
  if ((ak === "ArrowDown" || ak === "ArrowRight") && (page + 1) * TRADE_PAGE < total) return (page + 1) * TRADE_PAGE;
  if ((ak === "ArrowUp" || ak === "ArrowLeft") && page > 0) return page * TRADE_PAGE - 1;
  return sel;
}

/** 확인 창 문장 */
export function confirmQuestion(v: TradeView): string {
  if (!v.myMon || !v.foeMon) return "";
  return `${withObjectParticle(v.myMon.nameKo)} 내주고 ${withObjectParticle(v.foeMon.nameKo)} 받는다. 교환할까요?`;
}

const info = (text: string | null): TradeUi => (text ? { kind: "info", text } : { kind: "none" });

/** 새 교환을 화면에 올린다. */
const fresh = (view: TradeView): TradeState => ({ ui: { kind: "none" }, trade: view, end: null, partnerName: view.partner.name });

/** 교환 끝을 반영한다. 두 번 받아도(HTTP 응답 + WebSocket) 한 번만. 화면이 교환 중이 아니면 안내 문장으로. */
export function applyEnd(s: TradeState, end: TradeEnd): TradeState {
  if (s.end) return s;
  if (!s.trade || s.trade.tradeId !== end.tradeId) return { ...s, ui: { kind: "info", text: endText(end, "") } };
  return { ...s, ui: { kind: "none" }, end };
}

/** WebSocket 교환 이벤트를 상태에 반영한다. */
export function applyTradeEvent(s: TradeState, ev: TradeWsMessage, now: number): TradeState {
  switch (ev.type) {
    case "trade_invite":
      // 교환 중이거나 내가 이미 신청을 기다리는 중이면 무시한다(서버가 이런 신청은 거절한다).
      if (s.trade || s.end || s.ui.kind === "out" || s.ui.kind === "in") return s;
      return { ...s, ui: { kind: "in", inviteId: ev.inviteId, name: ev.fromName, expiresAt: now + ev.expiresInMs } };
    case "trade_cancelled": {
      const mine = s.ui;
      if ((mine.kind !== "out" && mine.kind !== "in") || mine.inviteId !== ev.inviteId) return s;
      return { ...s, ui: info(cancelledText(ev.reason, mine.kind, mine.name)) };
    }
    case "trade_start":
      return fresh(ev.view);
    case "trade_update":
      if (!s.trade || s.end || s.trade.tradeId !== ev.view.tradeId) return s;
      return { ...s, trade: ev.view };
    case "trade_end":
      return applyEnd(s, ev.end);
    default:
      return s;
  }
}

/** `GET /trade` 응답(앱 시작·재접속)으로 상태를 복구한다. */
export function applyTradeServerState(s: TradeState, r: TradeStateResponse, now: number): TradeState {
  if (r.trade) {
    if (s.trade && s.trade.tradeId === r.trade.tradeId) return s.end ? s : { ...s, trade: r.trade };
    return fresh(r.trade);
  }
  const p = r.pendingInvite;
  if (p) {
    const ui: TradeUi = { kind: p.direction === "out" ? "out" : "in", inviteId: p.inviteId, name: p.otherName, expiresAt: now + p.expiresInMs };
    return { ...s, trade: null, end: null, ui };
  }
  if (!s.trade && (s.ui.kind === "out" || s.ui.kind === "in")) return { ...s, ui: { kind: "none" } };
  if (s.trade && !s.end) {
    // 놓친 종료 알림: 결과가 있으면 결과 문장까지 보이고, 없으면 조용히 필드로 돌아간다
    return r.lastEnd && r.lastEnd.tradeId === s.trade.tradeId ? applyEnd(s, r.lastEnd) : INITIAL_TRADE;
  }
  return s;
}

/** 신청 창의 30초가 지났으면 닫는다(서버의 취소 알림이 늦거나 못 왔을 때 대비). */
export function expireTradeUi(s: TradeState, now: number): TradeState {
  const ui = s.ui;
  if ((ui.kind === "out" || ui.kind === "in") && now >= ui.expiresAt) return { ...s, ui: info(cancelledText("timeout", ui.kind, ui.name)) };
  return s;
}

/** 걷기·메뉴 키를 막아야 하는가(창이 열려 있거나 교환 중). */
export const blocksFieldForTrade = (s: TradeState): boolean => s.ui.kind !== "none" || s.trade !== null || s.end !== null;
