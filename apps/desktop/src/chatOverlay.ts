// 앱 전체가 같이 쓰는 채팅 겹침 상태: 위 화면 아래쪽에 잠깐 보이는 최근 전체 채팅 줄과, Enter 로 여는 빠른 입력칸.
// 글 내용은 화면에 보이는 몇 초 동안 메모리에만 둔다(저장·로그 없음).
import { useSyncExternalStore } from "react";
import type { ChatMessage } from "@kant/shared";

export const RECENT_MAX = 3;
export const RECENT_MS = 6000;

export interface RecentLine {
  id: number;
  name: string;
  body: string;
  /** 도착한 때(ms). 이 값으로 6초 뒤 사라진다. */
  at: number;
}

/** 새 전체 채팅 글을 붙인다: 지난 줄을 걷어내고, 같은 글(id)은 다시 붙이지 않고, 최근 3줄만 남긴다. */
export function addRecent(list: RecentLine[], m: ChatMessage, now: number): RecentLine[] {
  const alive = visibleRecent(list, now);
  if (alive.some((l) => l.id === m.id)) return alive;
  return [...alive, { id: m.id, name: m.senderName || m.senderLoginId, body: m.body, at: now }].slice(-RECENT_MAX);
}

/** 아직 사라질 때가 안 된 줄(최대 3줄). */
export function visibleRecent(list: RecentLine[], now: number): RecentLine[] {
  return list.filter((l) => now - l.at < RECENT_MS).slice(-RECENT_MAX);
}

type Sender = (raw: string) => Promise<string | null>;
interface OverlayState {
  recent: RecentLine[];
  quickOpen: boolean;
  /** 전체 채팅을 보내는 함수. 게임 화면이 떠 있을 때만 있다(없으면 가입 전이라 Enter 가 아무 동작도 하지 않는다). */
  sender: Sender | null;
}

let state: OverlayState = { recent: [], quickOpen: false, sender: null };
const listeners = new Set<() => void>();
const set = (next: OverlayState) => {
  state = next;
  listeners.forEach((f) => f());
};

export const getOverlay = (): OverlayState => state;
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
export const useChatOverlay = (): OverlayState => useSyncExternalStore(subscribe, getOverlay, getOverlay);

export function setQuickSender(sender: Sender | null): void {
  set(sender ? { ...state, sender } : { recent: [], quickOpen: false, sender: null });
}
export function pushRecentChat(m: ChatMessage, now: number = Date.now()): void {
  set({ ...state, recent: addRecent(state.recent, m, now) });
}
export function pruneRecentChat(now: number = Date.now()): void {
  const recent = visibleRecent(state.recent, now);
  if (recent.length !== state.recent.length) set({ ...state, recent });
}
export function setQuickOpen(open: boolean): void {
  if (state.quickOpen !== open) set({ ...state, quickOpen: open });
}
