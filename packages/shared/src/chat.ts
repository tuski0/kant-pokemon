// ---- 채팅: 전체 채팅 + 1:1 귓속말 ----
export const CHAT_GLOBAL_PATH = "/chat/global";
export const CHAT_GLOBAL_READ_PATH = "/chat/global/read";
export const CHAT_DMS_PATH = "/chat/dms";
export const CHAT_PLAYERS_PATH = "/chat/players";
/** `/chat/dm/:loginId`(글 목록 GET, 보내기 POST), `/chat/dm/:loginId/read`(읽음 PUT). */
export const CHAT_DM_PATH = "/chat/dm";

export const CHAT_MAX_LENGTH = 200;
export const CHAT_PAGE_DEFAULT = 50;
export const CHAT_PAGE_MAX = 100;
/** 보내기 제한: 계정당 이 시간(ms) 동안 이 개수까지. */
export const CHAT_RATE_WINDOW_MS = 10_000;
export const CHAT_RATE_LIMIT = 8;
/** 보관: 전체는 24시간·최근 100개, 1:1은 7일·대화마다 최근 200개. */
export const CHAT_GLOBAL_KEEP_MS = 24 * 60 * 60 * 1000;
export const CHAT_GLOBAL_KEEP_COUNT = 100;
export const CHAT_DM_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
export const CHAT_DM_KEEP_COUNT = 200;

export interface ChatMessage {
  /** 서버가 매긴 번호. 클수록 나중 글이다. */
  id: number;
  senderId: string;
  senderLoginId: string;
  /** 보낸 사람 트레이너 이름. 아직 없으면 로그인 ID. */
  senderName: string;
  /** 1:1 글일 때만. */
  recipientLoginId?: string;
  /** 1:1 글일 때만. 받는 사람 트레이너 이름(없으면 로그인 ID). */
  recipientName?: string;
  body: string;
  /** 서버 시각(ms). */
  createdAtMs: number;
  clientMessageId: string;
}

export interface ChatSendRequest {
  /** 클라이언트가 만든 1~64자 고유 값. 같은 값 재전송은 한 번만 저장된다. */
  clientMessageId: string;
  body: string;
}
/** duplicate: 이미 저장된 글을 다시 보냈다(처음 저장된 글을 그대로 돌려준다). */
export interface ChatSendResponse {
  message: ChatMessage;
  duplicate: boolean;
}

/** 목록은 오래된 글부터. before 보다 이전 글을 더 받으려면 messages[0].id 를 before 로 보낸다. */
export interface ChatListResponse {
  messages: ChatMessage[];
  hasMore: boolean;
}

export interface ChatReadRequest {
  lastReadId: number;
}
export interface ChatReadResponse {
  unread: number;
}

export interface ChatDmConversation {
  peerLoginId: string;
  /** 상대 트레이너 이름(없으면 로그인 ID). */
  peerName: string;
  last: ChatMessage;
  unread: number;
}
export interface ChatDmsResponse {
  /** 마지막 글 시각이 최근인 순. */
  conversations: ChatDmConversation[];
  globalUnread: number;
}

export interface ChatPlayerItem {
  loginId: string;
  /** 트레이너 이름(없으면 로그인 ID). */
  name: string;
  online: boolean;
}
export interface ChatPlayersResponse {
  players: ChatPlayerItem[];
}

/** WebSocket 으로 서버가 보내는 채팅 이벤트. */
export type ChatWsMessage = { type: "chat_global"; message: ChatMessage } | { type: "chat_dm"; message: ChatMessage };
