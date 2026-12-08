// 작은 채팅 창(chatwin)의 순수 로직: 대화 대상, 상대 로그인 ID 찾기, 실시간 글이 이 대화 것인지, 경로.
import type { ChatMessage, ChatPlayerItem } from "@kant/shared";
import { peerOf } from "./chat";

/** Rust(`chatwin.rs`)가 알려 주는 대화. 친구는 트레이너 이름(서버에서 유일)으로 가리킨다. */
export type ChatTarget = { kind: "global" } | { kind: "dm"; name: string };

/** 한 번에 불러오는 글 수. 위로 올리면 이만큼씩 더 불러온다. */
export const PAGE_SIZE = 50;

/**
 * 친구 창이 가진 건 트레이너 이름뿐이고 귓속말 API 는 로그인 ID 를 쓴다.
 * 트레이너 이름은 서버에서 유일하므로 플레이어 목록에서 이름으로 찾는다(이름이 없는 계정은 로그인 ID 가 이름 자리에 온다).
 */
export function resolvePeerLoginId(players: ChatPlayerItem[], name: string): string | null {
  return players.find((p) => p.name === name)?.loginId ?? players.find((p) => p.loginId === name)?.loginId ?? null;
}

export const conversationPath = (peerLoginId: string | null): string =>
  peerLoginId ? `/chat/dm/${peerLoginId}` : "/chat/global";

export const olderPath = (path: string, firstId: number): string => `${path}?limit=${PAGE_SIZE}&before=${firstId}`;
export const latestPath = (path: string): string => `${path}?limit=${PAGE_SIZE}`;

/** 서버가 보낸 실시간 글이 지금 열린 대화의 것인가. */
export function belongsToConversation(
  target: ChatTarget,
  peerLoginId: string | null,
  type: "chat_global" | "chat_dm",
  m: ChatMessage,
  me: string,
): boolean {
  if (target.kind === "global") return type === "chat_global";
  return type === "chat_dm" && peerLoginId !== null && peerOf(m, me) === peerLoginId;
}

export const chatTitle = (t: ChatTarget): string => (t.kind === "global" ? "전체 채팅" : `${t.name}와(과)의 귓속말`);
export const chatPlaceholder = (t: ChatTarget): string => (t.kind === "global" ? "전체에게 보내기" : `${t.name}에게 귓속말`);

/** 글자 크기 배율(Cmd/Ctrl + + / - / 0). */
export const ZOOM_MIN = 0.8;
export const ZOOM_MAX = 2;
export const ZOOM_STEP = 0.1;

/** 단축키 키 값에서 다음 배율. 해당 키가 아니면 null. */
export function nextZoom(current: number, key: string): number | null {
  const round = (n: number) => Math.round(n * 10) / 10;
  if (key === "+" || key === "=") return Math.min(ZOOM_MAX, round(current + ZOOM_STEP));
  if (key === "-" || key === "_") return Math.max(ZOOM_MIN, round(current - ZOOM_STEP));
  if (key === "0") return 1;
  return null;
}

/** 저장된 값을 배율로. 이상한 값은 1. */
export const parseZoom = (raw: string | null): number => {
  const n = Number(raw);
  return Number.isFinite(n) && n >= ZOOM_MIN && n <= ZOOM_MAX ? n : 1;
};

// ---- 안 읽은 수 배지·탭 ----
/** Rust(unread.rs)가 알려 주는 값. */
export interface UnreadSnapshot {
  global: number;
  dms: { login: string; name: string; unread: number; hasWindow: boolean }[];
}

/** 배지 글자: 9 를 넘으면 "9+", 0 이하면 숨김(null). */
export const badgeText = (n: number): string | null => (n <= 0 ? null : n > 9 ? "9+" : String(n));

export interface ChatTab {
  target: ChatTarget;
  label: string;
  unread: number;
}

/** 내 대표 창(전체)을 눌러 연 작은 창의 탭: "전체" + 플로팅 창이 화면에 없는 친구들의 귓속말. 친구 창으로 연 창에는 탭이 없다. */
export function buildTabs(base: ChatTarget | null, snap: UnreadSnapshot): ChatTab[] {
  if (base?.kind !== "global") return [];
  return [
    { target: { kind: "global" }, label: "전체", unread: snap.global },
    ...snap.dms.filter((d) => !d.hasWindow).map((d): ChatTab => ({ target: { kind: "dm", name: d.name }, label: d.name, unread: d.unread })),
  ];
}

export const sameTarget = (a: ChatTarget | null, b: ChatTarget | null): boolean =>
  a === b || (a !== null && b !== null && a.kind === b.kind && (a.kind === "global" || (b.kind === "dm" && a.name === b.name)));
