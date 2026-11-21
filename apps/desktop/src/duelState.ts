// 플레이어 대전의 앱 전역 상태. 서버의 duel_* 알림(Rust 가 `duel-event` 로 넘긴다)과 사용자의 선택으로 바뀐다.
// 상대 이름 등은 화면에 보이는 동안 메모리에만 둔다(저장·로그 없음).
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { BattleEvent } from "@kant/battle";
import type { WildMoveView, DuelActionResponse, DuelEnd, DuelInviteResponse, DuelStartResponse, DuelStateResponse, DuelWsMessage } from "@kant/shared";
import { applyActionResponse, applyEvent, applyServerState, duelErrorText, enqueueEnd, expireUi, INITIAL_DUEL, type DuelItem, type DuelState, type DuelUi } from "./duelLogic";
import { resultText, startDuelSession } from "./duelBattle";
import { playDuelEvents } from "./duelPlay";
import type { BattleSession } from "./ui";

let state: DuelState = INITIAL_DUEL;
const listeners = new Set<() => void>();
const set = (next: DuelState) => {
  if (next === state) return;
  state = next;
  listeners.forEach((f) => f());
};
const setUi = (ui: DuelUi) => set({ ...state, ui });
const info = (text: string) => setUi({ kind: "info", text });
const codeOf = (e: unknown) => String(e);

export const getDuel = (): DuelState => state;
export const subscribeDuel = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
export const useDuel = (): DuelState => useSyncExternalStore(subscribeDuel, getDuel, getDuel);

/** 시험용: 상태를 처음으로 되돌린다. */
export function resetDuel(next: DuelState = INITIAL_DUEL): void {
  state = next;
  skipWait?.();
  listeners.forEach((f) => f());
}

export function handleDuelEvent(ev: DuelWsMessage, now: number = Date.now()): void {
  set(applyEvent(state, ev, now));
  void drain();
}
export function expireDuelUi(now: number = Date.now()): void {
  set(expireUi(state, now));
}

/** 서버에서 진행 중인 대전·대기 신청을 다시 받는다(앱 시작·재접속). */
export function refreshDuel(): void {
  invoke<DuelStateResponse>("duel_get")
    .then((r) => {
      set(applyServerState(state, r, Date.now()));
      void drain();
    })
    .catch(() => {});
}

let started = false;
/** 게임 창이 뜰 때 한 번: 서버 알림 받기 + 지금 상태 복구. */
export function initDuel(): void {
  if (started) return;
  started = true;
  listen<DuelWsMessage>("duel-event", (e) => handleDuelEvent(e.payload)).catch(() => {});
  listen("duel-connected", () => refreshDuel()).catch(() => {});
  refreshDuel();
}

// ---------- 사용자의 선택 ----------
/** 필드에서 앞 칸의 플레이어에게 A: 선택 창을 연다. 이미 창이 있거나 대전 중이면 열지 않는다. */
export function openDuelSelect(targetId: string, name: string): boolean {
  if (state.ui.kind !== "none" || state.duel) return false;
  setUi({ kind: "select", targetId, name });
  return true;
}
export const closeDuelUi = () => setUi({ kind: "none" });
export const dismissDuelInfo = () => {
  if (state.ui.kind === "info") setUi({ kind: "none" });
};

/** 선택 창에서 "대전 신청". */
export function sendDuelInvite(): void {
  const ui = state.ui;
  if (ui.kind !== "select") return;
  const { targetId, name } = ui;
  // 응답이 오기 전에 다시 눌러도 두 번 보내지 않도록 바로 창을 닫는다(성공하면 대기 창으로 바뀐다)
  setUi({ kind: "none" });
  invoke<DuelInviteResponse>("duel_invite", { targetId })
    .then((r) => {
      if (state.duel) return;
      setUi({ kind: "out", inviteId: r.inviteId, name, expiresAt: Date.now() + r.expiresInMs });
    })
    .catch((e: unknown) => info(duelErrorText(codeOf(e))));
}

/** 기다리는 중 "취소". */
export function cancelDuelInvite(): void {
  const ui = state.ui;
  if (ui.kind !== "out") return;
  setUi({ kind: "none" });
  invoke("duel_cancel", { inviteId: ui.inviteId }).catch(() => {});
}

/** 수락 창 "예". */
export function acceptDuelInvite(): void {
  const ui = state.ui;
  if (ui.kind !== "in") return;
  setUi({ kind: "none" });
  invoke<DuelStartResponse>("duel_accept", { inviteId: ui.inviteId })
    .then((r) => set(applyEvent(state, { type: "duel_start", view: r.view }, Date.now())))
    .catch((e: unknown) => info(duelErrorText(codeOf(e))));
}

/** 수락 창 "아니요". */
export function declineDuelInvite(): void {
  const ui = state.ui;
  if (ui.kind !== "in") return;
  setUi({ kind: "none" });
  invoke("duel_decline", { inviteId: ui.inviteId }).catch(() => {});
}

// ---------- 대전 전투 화면 ----------
/** 그림·소리 주소(컴포넌트가 서버 주소를 알려 준다) */
let serverUrl = "";
export const setDuelServerUrl = (url: string) => {
  serverUrl = url;
};

let skipWait: (() => void) | null = null;
/** 지금 기다리는 중인 사건 문장을 바로 넘긴다(A 키·클릭). */
export const skipDuelPlayback = () => skipWait?.();
const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(() => {
      skipWait = null;
      resolve();
    }, ms);
    skipWait = () => {
      clearTimeout(t);
      skipWait = null;
      resolve();
    };
  });

const updateSession = (fn: (s: BattleSession) => BattleSession) => {
  const cur = state.play.session;
  if (!cur) return;
  set({ ...state, play: { ...state.play, session: fn(cur) } });
};

/** 기술 고르기에서 커서를 올린 기술(위 화면 정보창). null 이면 문장으로 돌아간다. */
export function setDuelMoveHint(hint: WildMoveView | null): void {
  const cur = state.play.session;
  if (!cur || (cur.moveHint ?? null) === hint) return;
  set({ ...state, play: { ...state.play, session: { ...cur, moveHint: hint } } });
}

let draining = false;
/** 재생 줄을 앞에서부터 하나씩 보여 준다. 턴이 끝날 때마다 연출을 끝냈다고 서버에 알린다. */
async function drain(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    while (state.play.queue.length > 0 && state.play.session) {
      const item: DuelItem = state.play.queue[0]!;
      const env = { url: serverUrl, session: () => state.play.session!, update: updateSession, wait };
      await playDuelEvents(env, item.events as BattleEvent[], item.moveInfo, item.kind === "turn" ? item.view : null);
      if (!state.play.session) return; // 그 사이 닫혔다
      if (item.kind === "end") updateSession((s) => ({ ...s, disp: { ...s.disp, message: resultText(item.end) } }));
      set({ ...state, play: { ...state.play, queue: state.play.queue.slice(1) } });
      if (item.kind === "turn") invoke("duel_ready", { turn: item.view.turn }).catch(() => {});
    }
    // 재생이 끝났는데 서버 상태와 화면이 어긋나 있으면(재접속으로 놓친 턴) 맞춘다
    const p = state.play;
    if (state.duel && !p.end && p.queue.length === 0 && p.session && p.session.view.turn !== state.duel.turn) {
      set({ ...state, play: { ...p, session: startDuelSession(state.duel, "대전 중!") } });
    }
  } finally {
    draining = false;
  }
}

/** 결과 문장을 보고 A 로 닫는다: 필드로 돌아가고, 대전에서 바뀐 HP·PP·상태를 다시 읽도록 알린다. */
export function closeDuelResult(): void {
  if (!state.duel || !state.play.end || state.play.queue.length > 0) return;
  const wiped = !!state.play.end.wiped;
  set({ ...INITIAL_DUEL });
  window.dispatchEvent(new CustomEvent("kant:duel-over"));
  // 파티 전원이 기절했으면(서버가 이미 회복) 야생 전멸처럼 마지막 센터 문 앞으로 순간이동한다
  if (wiped) window.dispatchEvent(new CustomEvent("kant:whiteout"));
}

const SYNC_CODES = new Set(["stale_turn", "not_your_turn", "already_chosen", "no_duel"]);
function failText(e: unknown): string {
  const code = codeOf(e);
  if (SYNC_CODES.has(code)) {
    refreshDuel(); // 서버와 화면이 어긋났다: 서버 상태로 다시 맞춘다
    return code === "no_duel" ? duelErrorText(code) : "화면이 어긋나 새로 맞춥니다";
  }
  return duelErrorText(code);
}

/** 기술·교체를 고른다. 오류가 있으면 화면에 보일 문장을 돌려준다. */
export async function sendDuelAction(a: { kind: "move"; slot: number } | { kind: "switch"; to: number }): Promise<string | null> {
  const d = state.duel;
  if (!d || state.play.end || state.play.queue.length > 0) return null;
  try {
    const r = await invoke<DuelActionResponse>("duel_action", { action: { ...a, turn: d.turn } });
    set(applyActionResponse(state, r, Date.now()));
    void drain();
    return null;
  } catch (e) {
    return failText(e);
  }
}

/** 도망(항복): 확인 창에서 "예"를 골랐을 때. */
export async function forfeitDuel(): Promise<string | null> {
  if (!state.duel || state.play.end) return null;
  try {
    const r = await invoke<{ end: DuelEnd }>("duel_forfeit");
    set(enqueueEnd(state, r.end, [], {}));
    void drain();
    return null;
  } catch (e) {
    return failText(e);
  }
}
