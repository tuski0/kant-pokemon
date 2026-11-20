// 플레이어 교환의 앱 전역 상태. 서버의 trade_* 알림(Rust 가 `trade-event` 로 넘긴다)과 사용자의 선택으로 바뀐다.
// 상대 이름 등은 화면에 보이는 동안 메모리에만 둔다(저장·로그 없음).
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { TradeActionResponse, TradeInviteResponse, TradeStartResponse, TradeStateResponse, TradeWsMessage } from "@kant/shared";
import { closeDuelUi, getDuel } from "./duelState";
import { applyEnd, applyTradeEvent, applyTradeServerState, blocksFieldForTrade, expireTradeUi, INITIAL_TRADE, tradeErrorText, type TradeState, type TradeUi } from "./tradeLogic";

let state: TradeState = INITIAL_TRADE;
const listeners = new Set<() => void>();
const set = (next: TradeState) => {
  if (next === state) return;
  state = next;
  listeners.forEach((f) => f());
};
const setUi = (ui: TradeUi) => set({ ...state, ui });
const info = (text: string) => setUi({ kind: "info", text });
const codeOf = (e: unknown) => String(e);

export const getTrade = (): TradeState => state;
export const subscribeTrade = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
export const useTrade = (): TradeState => useSyncExternalStore(subscribeTrade, getTrade, getTrade);
/** 필드 걷기·메뉴 키를 막아야 하는가(교환 창이 열려 있거나 교환 중). */
export const tradeBlocks = (): boolean => blocksFieldForTrade(state);

/** 시험용: 상태를 처음으로 되돌린다. */
export function resetTrade(next: TradeState = INITIAL_TRADE): void {
  state = next;
  listeners.forEach((f) => f());
}

export function handleTradeEvent(ev: TradeWsMessage, now: number = Date.now()): void {
  // 대전 선택 창·안내가 열려 있으면 교환 신청이 우선한다(두 창이 키를 두고 다투지 않게)
  if (ev.type === "trade_invite" && !getDuel().duel && ["select", "info"].includes(getDuel().ui.kind)) closeDuelUi();
  set(applyTradeEvent(state, ev, now));
}
export function expireTrade(now: number = Date.now()): void {
  set(expireTradeUi(state, now));
}

/** 서버에서 진행 중인 교환·대기 신청을 다시 받는다(앱 시작·재접속). */
export function refreshTrade(): void {
  invoke<TradeStateResponse>("trade_get")
    .then((r) => set(applyTradeServerState(state, r, Date.now())))
    .catch(() => {});
}

let started = false;
/** 게임 창이 뜰 때 한 번: 서버 알림 받기 + 지금 상태 복구. */
export function initTrade(): void {
  if (started) return;
  started = true;
  listen<TradeWsMessage>("trade-event", (e) => handleTradeEvent(e.payload)).catch(() => {});
  listen("trade-connected", () => refreshTrade()).catch(() => {});
  refreshTrade();
}

// ---------- 사용자의 선택 ----------
export const dismissTradeInfo = () => {
  if (state.ui.kind === "info") setUi({ kind: "none" });
};

/** 대전·교환 선택 창에서 "교환 신청". 응답이 오기 전에 다시 눌러도 두 번 보내지 않도록 호출한 쪽이 먼저 창을 닫는다. */
export function sendTradeInvite(targetId: string, name: string): void {
  if (state.trade || state.end || state.ui.kind === "out" || state.ui.kind === "in") return;
  invoke<TradeInviteResponse>("trade_invite", { targetId })
    .then((r) => {
      if (state.trade) return;
      setUi({ kind: "out", inviteId: r.inviteId, name, expiresAt: Date.now() + r.expiresInMs });
    })
    .catch((e: unknown) => info(tradeErrorText(codeOf(e))));
}

/** 기다리는 중 "취소". */
export function cancelTradeInvite(): void {
  const ui = state.ui;
  if (ui.kind !== "out") return;
  setUi({ kind: "none" });
  invoke("trade_cancel", { inviteId: ui.inviteId }).catch(() => {});
}

/** 수락 창 "예". */
export function acceptTradeInvite(): void {
  const ui = state.ui;
  if (ui.kind !== "in") return;
  setUi({ kind: "none" });
  invoke<TradeStartResponse>("trade_accept", { inviteId: ui.inviteId })
    .then((r) => set(applyTradeEvent(state, { type: "trade_start", view: r.view }, Date.now())))
    .catch((e: unknown) => info(tradeErrorText(codeOf(e))));
}

/** 수락 창 "아니요". */
export function declineTradeInvite(): void {
  const ui = state.ui;
  if (ui.kind !== "in") return;
  setUi({ kind: "none" });
  invoke("trade_decline", { inviteId: ui.inviteId }).catch(() => {});
}

const apply = (r: TradeActionResponse) => {
  if (r.end) set(applyEnd(state, r.end));
  else if (r.view && state.trade && state.trade.tradeId === r.view.tradeId && !state.end) set({ ...state, trade: r.view });
};

const SYNC_CODES = new Set(["no_trade"]);
function failText(e: unknown): string {
  const code = codeOf(e);
  if (SYNC_CODES.has(code)) refreshTrade(); // 서버와 화면이 어긋났다: 서버 상태로 다시 맞춘다
  return tradeErrorText(code);
}

/** 내놓을 파티 포켓몬을 고른다. 오류가 있으면 화면에 보일 문장을 돌려준다. */
export async function offerTrade(creatureId: string): Promise<string | null> {
  const t = state.trade;
  if (!t || state.end) return null;
  try {
    apply(await invoke<TradeActionResponse>("trade_offer", { tradeId: t.tradeId, creatureId }));
    return null;
  } catch (e) {
    return failText(e);
  }
}

/** "예": 서버가 양쪽 확인이 모이면 맞바꾼다. */
export async function confirmTrade(): Promise<string | null> {
  const t = state.trade;
  if (!t || state.end) return null;
  try {
    apply(await invoke<TradeActionResponse>("trade_confirm", { tradeId: t.tradeId }));
    return null;
  } catch (e) {
    return failText(e);
  }
}

/** "아니요"·취소: 아무것도 바뀌지 않고 끝난다. */
export async function cancelTrade(): Promise<string | null> {
  const t = state.trade;
  if (!t || state.end) return null;
  try {
    apply(await invoke<TradeActionResponse>("trade_cancel", { tradeId: t.tradeId }));
    return null;
  } catch (e) {
    return failText(e);
  }
}

/** 결과 문장을 보고 A 로 닫는다: 필드로 돌아가고, 파티·박스를 다시 읽도록 알린다. */
export function closeTradeResult(): void {
  if (!state.end) return;
  set({ ...INITIAL_TRADE });
  window.dispatchEvent(new CustomEvent("kant:trade-over"));
}
