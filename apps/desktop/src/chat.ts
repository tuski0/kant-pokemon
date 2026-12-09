/** 채팅 화면의 순수 로직: 탭 합치기, 읽지 않은 수, 새 글 붙이기·중복 제거, 오류 문구. */
import { CHAT_MAX_LENGTH, type ChatDmsResponse, type ChatMessage } from "@kant/shared";

/** "global" 또는 `dm:<상대 로그인 ID>`. */
export type TabKey = string;
export const GLOBAL_TAB: TabKey = "global";
export const dmTab = (peer: string): TabKey => `dm:${peer}`;
export const peerOfTab = (tab: TabKey): string | null => (tab.startsWith("dm:") ? tab.slice(3) : null);

/** 화면이 들고 있는 글 수 상한(서버 보관 상한과 같게). */
export const KEEP_PER_TAB = 200;

export interface ChatState {
  messages: Record<TabKey, ChatMessage[]>;
  unread: Record<TabKey, number>;
}

export const emptyChat = (): ChatState => ({ messages: {}, unread: {} });

/** id 로 중복을 없애고 오래된 글부터 정렬, 상한만 남긴다. */
export function mergeMessages(a: ChatMessage[], b: ChatMessage[]): ChatMessage[] {
  const byId = new Map<number, ChatMessage>();
  for (const m of a) byId.set(m.id, m);
  for (const m of b) byId.set(m.id, m);
  const all = [...byId.values()].sort((x, y) => x.id - y.id);
  return all.length > KEEP_PER_TAB ? all.slice(all.length - KEEP_PER_TAB) : all;
}

/** 1:1 글에서 내가 아닌 쪽 로그인 ID. */
export function peerOf(m: ChatMessage, me: string): string {
  return m.senderLoginId === me ? (m.recipientLoginId ?? "") : m.senderLoginId;
}

/**
 * 1:1 상대의 화면용 이름. 그 탭의 가장 최근 글에서 읽고(바뀐 이름이 반영되도록 뒤에서부터),
 * 글이 없으면 귓속말 상대 목록에서 받은 이름(known), 그래도 없으면 로그인 ID.
 */
export function peerDisplayName(s: ChatState, peer: string, known: Record<string, string> = {}): string {
  const list = s.messages[dmTab(peer)] ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i]!;
    const n = m.senderLoginId === peer ? m.senderName : m.recipientName;
    if (n) return n;
  }
  return known[peer] || peer;
}

/** 불러온 글 목록을 탭에 합친다. 읽지 않은 수는 건드리지 않는다. */
export function applyList(s: ChatState, tab: TabKey, list: ChatMessage[]): ChatState {
  return { ...s, messages: { ...s.messages, [tab]: mergeMessages(s.messages[tab] ?? [], list) } };
}

/** `/chat/dms` 응답: 대화 상대 탭을 만들고(마지막 글 포함) 읽지 않은 수를 서버 값으로 맞춘다. */
export function applyDms(s: ChatState, r: ChatDmsResponse): ChatState {
  const messages = { ...s.messages };
  const unread: Record<TabKey, number> = { [GLOBAL_TAB]: r.globalUnread };
  for (const c of r.conversations) {
    const t = dmTab(c.peerLoginId);
    messages[t] = mergeMessages(messages[t] ?? [], [c.last]);
    unread[t] = c.unread;
  }
  return { messages, unread };
}

/** 실시간으로 받은(또는 내가 보낸) 글 하나를 탭에 합친다(읽지 않은 수는 건드리지 않는다). */
export function applyIncoming(s: ChatState, kind: "global" | "dm", m: ChatMessage, me: string, openTab: TabKey | null): ChatState {
  const tab = kind === "global" ? GLOBAL_TAB : dmTab(peerOf(m, me));
  if (kind === "dm" && !peerOf(m, me)) return s;
  void openTab;
  // 안 읽은 수는 여기서 올리지 않는다: 기준은 Rust(unread.rs)이고 `applyUnreadSnapshot` 으로만 맞춘다(게임 창은 표시만).
  return applyList(s, tab, [m]);
}

/** Rust(unread.rs)가 알려 주는 안 읽은 수(`unread-changed`·`get_unread_snapshot`). */
export interface UnreadSnapshotLike {
  global: number;
  dms: { login: string; unread: number }[];
}

/** 안 읽은 수를 Rust 값으로 맞춘다. 지금 열어 둔 탭은 0 으로 보인다(보고 있으니 읽은 것). */
export function applyUnreadSnapshot(s: ChatState, snap: UnreadSnapshotLike, openTab: TabKey | null): ChatState {
  const unread: Record<TabKey, number> = { [GLOBAL_TAB]: snap.global };
  for (const d of snap.dms) unread[dmTab(d.login)] = d.unread;
  if (openTab) unread[openTab] = 0;
  return { ...s, unread };
}

export function clearUnread(s: ChatState, tab: TabKey): ChatState {
  if (!s.unread[tab]) return s;
  return { ...s, unread: { ...s.unread, [tab]: 0 } };
}

/** 홈 메뉴 배지: 귓속말(dm) 탭의 읽지 않은 수만 합친다. 전체 채팅은 센다 해도 배지로 보이지 않는다. */
export const dmUnread = (s: ChatState): number =>
  Object.entries(s.unread).reduce((a, [tab, n]) => (tab === GLOBAL_TAB ? a : a + n), 0);

/** 탭 이름표에 보일 읽지 않음 배지 수 (전체 탭은 항상 0). */
export const tabBadge = (s: ChatState, tab: TabKey): number => (tab === GLOBAL_TAB ? 0 : (s.unread[tab] ?? 0));

/** 화면에 그릴 줄: 날짜 구분선 또는 글 하나(time 은 보일 때만 "HH:MM"). */
export type ChatRow =
  | { kind: "day"; key: string; label: string }
  | { kind: "msg"; m: ChatMessage; time: string | null };

const pad2 = (n: number): string => String(n).padStart(2, "0");
const dayKeyOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
const minuteKeyOf = (ms: number): string => `${dayKeyOf(ms)} ${new Date(ms).getHours()}:${new Date(ms).getMinutes()}`;

/** 기기 시간대 기준 24시간제 "HH:MM". */
export const formatChatTime = (ms: number): string => {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

/** 날짜 구분선 글자: 오늘이면 "오늘", 올해면 "11월 23일", 다른 해면 "2025년 11월 23일". */
export const formatChatDay = (ms: number, nowMs: number): string => {
  if (dayKeyOf(ms) === dayKeyOf(nowMs)) return "오늘";
  const d = new Date(ms);
  const md = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return d.getFullYear() === new Date(nowMs).getFullYear() ? md : `${d.getFullYear()}년 ${md}`;
};

/**
 * 채팅 줄 만들기. 날짜가 바뀌는 곳(그리고 오늘이 아닌 날의 첫 글 앞)에 날짜 구분선을 넣는다.
 * 귓속말(dm)은 모든 글에 시간을 보이고, 전체 채팅은 같은 사람이 같은 분에 이어 쓴 글들 중 마지막에만 보인다.
 */
export function buildChatRows(messages: ChatMessage[], dm: boolean, nowMs: number): ChatRow[] {
  const rows: ChatRow[] = [];
  const today = dayKeyOf(nowMs);
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    const day = dayKeyOf(m.createdAtMs);
    if (prev ? dayKeyOf(prev.createdAtMs) !== day : day !== today) {
      rows.push({ kind: "day", key: `day-${m.id}`, label: formatChatDay(m.createdAtMs, nowMs) });
    }
    const next = messages[i + 1];
    const sameRun = !dm && !!next && next.senderLoginId === m.senderLoginId && minuteKeyOf(next.createdAtMs) === minuteKeyOf(m.createdAtMs);
    rows.push({ kind: "msg", m, time: sameRun ? null : formatChatTime(m.createdAtMs) });
  });
  return rows;
}

/** 채팅 화면에서 내 글인지(오른쪽에 그린다). */
export const isMine = (m: ChatMessage, me: string): boolean => m.senderLoginId === me;

/**
 * Enter 로 빠른 전체 채팅 입력칸을 열 수 있는지.
 * joined: 게임 화면(스타팅까지 끝낸 뒤)이 떠 있음, typing: 글자 입력칸에 이미 포커스가 있음, open: 이미 열려 있음.
 */
export function canOpenQuickChat(c: { joined: boolean; typing: boolean; open: boolean }): boolean {
  return c.joined && !c.typing && !c.open;
}

/** 탭 순서: 전체, 그 뒤 1:1 상대(마지막 글이 최근인 순). extra 는 글이 아직 없어도 보여 줄 상대(방금 고른 사람). */
export function tabOrder(s: ChatState, extra: string[] = []): TabKey[] {
  const last = (t: TabKey) => {
    const l = s.messages[t];
    return l && l.length ? l[l.length - 1]!.id : Number.MAX_SAFE_INTEGER;
  };
  const dms = new Set<TabKey>(extra.map(dmTab));
  for (const t of Object.keys(s.messages)) if (t !== GLOBAL_TAB) dms.add(t);
  return [GLOBAL_TAB, ...[...dms].sort((a, b) => last(b) - last(a))];
}

/** 서버(normalizeChatBody)와 같은 규칙: 줄바꿈은 공백, 앞뒤 공백 제거, 1~200자(글자 수). 보낼 수 없으면 null. */
export function prepareBody(raw: string): string | null {
  const s = raw.replace(/\s*[\r\n]+\s*/g, " ").trim();
  const len = [...s].length;
  return len >= 1 && len <= CHAT_MAX_LENGTH ? s : null;
}

/** 입력칸에 넣을 수 있는 글자 수까지만 자른다. */
export function clampBody(raw: string): string {
  const chars = [...raw];
  return chars.length > CHAT_MAX_LENGTH ? chars.slice(0, CHAT_MAX_LENGTH).join("") : raw;
}

/** 입력칸에서 Enter 로 보낼지: IME 조합 중이거나 Shift 가 눌렸으면 보내지 않는다. */
export function shouldSendOnEnter(e: { key: string; isComposing: boolean; keyCode?: number; shiftKey: boolean }): boolean {
  return e.key === "Enter" && !e.isComposing && e.keyCode !== 229 && !e.shiftKey;
}

/** Esc 로 돌아가기: 입력칸이 비어 있을 때만. */
export const escapeGoesBack = (draft: string): boolean => draft.length === 0;

const ERROR_TEXT: Record<string, string> = {
  too_many_messages: "너무 빨리 보내고 있습니다. 잠시 뒤에 다시 보내세요",
  invalid_message: "1~200자로 써 주세요",
  unknown_player: "그 플레이어를 찾을 수 없습니다",
  cannot_message_self: "자신에게는 보낼 수 없습니다",
  network: "서버에 연결할 수 없습니다",
  session_invalid: "다시 로그인해 주세요",
};

export function chatErrorText(code: unknown): string {
  return ERROR_TEXT[String(code)] ?? "보내지 못했습니다";
}
