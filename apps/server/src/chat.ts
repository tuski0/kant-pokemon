import type Database from "better-sqlite3";
import {
  CHAT_DM_KEEP_COUNT,
  CHAT_DM_KEEP_MS,
  CHAT_GLOBAL_KEEP_COUNT,
  CHAT_GLOBAL_KEEP_MS,
  CHAT_MAX_LENGTH,
  CHAT_PAGE_DEFAULT,
  CHAT_PAGE_MAX,
  CHAT_RATE_LIMIT,
  CHAT_RATE_WINDOW_MS,
  type ChatDmsResponse,
  type ChatListResponse,
  type ChatMessage,
  type ChatPlayersResponse,
  type ChatReadResponse,
  type ChatSendResponse,
} from "@kant/shared";

export class ChatError extends Error {
  constructor(
    readonly status: number,
    readonly code: "invalid_request" | "invalid_message" | "unknown_player" | "cannot_message_self" | "too_many_messages",
    readonly retryAfterSec?: number,
  ) {
    super(code);
  }
}

/** 앞뒤 공백을 지우고 줄바꿈은 공백 하나로 줄인다. 1~200자(글자 수)가 아니면 null. */
export function normalizeChatBody(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/\s*[\r\n]+\s*/g, " ").trim();
  const len = [...s].length;
  return len >= 1 && len <= CHAT_MAX_LENGTH ? s : null;
}

const validClientId = (v: unknown): v is string => typeof v === "string" && v.length >= 1 && v.length <= 64;

interface GlobalRow {
  id: number;
  sender_id: string;
  sender_login: string;
  sender_name: string;
  client_message_id: string;
  body: string;
  created_at_ms: number;
}
interface DmRow extends GlobalRow {
  recipient_id: string;
  recipient_login: string;
  recipient_name: string;
}

const toGlobal = (r: GlobalRow): ChatMessage => ({
  id: r.id,
  senderId: r.sender_id,
  senderLoginId: r.sender_login,
  senderName: r.sender_name,
  body: r.body,
  createdAtMs: r.created_at_ms,
  clientMessageId: r.client_message_id,
});
const toDm = (r: DmRow): ChatMessage => ({ ...toGlobal(r), recipientLoginId: r.recipient_login, recipientName: r.recipient_name });

// 이름은 players 와 조인해서 채운다(없으면 로그인 ID).
const GLOBAL_SELECT = `SELECT m.id, m.sender_id, a.login_id AS sender_login, COALESCE(sp.trainer_name, a.login_id) AS sender_name, m.client_message_id, m.body, m.created_at_ms
  FROM chat_global m JOIN accounts a ON a.id = m.sender_id LEFT JOIN players sp ON sp.id = m.sender_id`;
const DM_SELECT = `SELECT m.id, m.sender_id, m.recipient_id, a.login_id AS sender_login, COALESCE(sp.trainer_name, a.login_id) AS sender_name,
  r.login_id AS recipient_login, COALESCE(rp.trainer_name, r.login_id) AS recipient_name, m.client_message_id, m.body, m.created_at_ms
  FROM chat_dm m JOIN accounts a ON a.id = m.sender_id JOIN accounts r ON r.id = m.recipient_id
  LEFT JOIN players sp ON sp.id = m.sender_id LEFT JOIN players rp ON rp.id = m.recipient_id`;

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function parseLimit(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  if (!Number.isInteger(n) || n < 1) return CHAT_PAGE_DEFAULT;
  return Math.min(n, CHAT_PAGE_MAX);
}
function parseBefore(v: unknown): number | null {
  if (v === undefined) return null;
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  if (!Number.isInteger(n) || n < 1) throw new ChatError(400, "invalid_request");
  return n;
}

/** 계정 하나가 짧은 시간에 너무 많이 보냈으면 429. */
function checkRate(db: Database.Database, accountId: string, nowMs: number) {
  const since = nowMs - CHAT_RATE_WINDOW_MS;
  const rows = db
    .prepare(
      `SELECT t FROM (
         SELECT created_at_ms AS t FROM chat_global WHERE sender_id = ? AND created_at_ms > ?
         UNION ALL SELECT created_at_ms AS t FROM chat_dm WHERE sender_id = ? AND created_at_ms > ?
       ) ORDER BY t ASC`,
    )
    .all(accountId, since, accountId, since) as { t: number }[];
  if (rows.length < CHAT_RATE_LIMIT) return;
  const oldest = rows[rows.length - CHAT_RATE_LIMIT]!.t;
  throw new ChatError(429, "too_many_messages", Math.max(1, Math.ceil((oldest + CHAT_RATE_WINDOW_MS - nowMs) / 1000)));
}

/** 보관 기간·개수를 넘은 글을 지운다. */
export function cleanupChat(db: Database.Database, nowMs: number): void {
  db.prepare(`DELETE FROM chat_global WHERE created_at_ms <= ?`).run(nowMs - CHAT_GLOBAL_KEEP_MS);
  db.prepare(`DELETE FROM chat_global WHERE id NOT IN (SELECT id FROM chat_global ORDER BY id DESC LIMIT ?)`).run(CHAT_GLOBAL_KEEP_COUNT);
  db.prepare(`DELETE FROM chat_dm WHERE created_at_ms <= ?`).run(nowMs - CHAT_DM_KEEP_MS);
  db.prepare(
    `DELETE FROM chat_dm WHERE id IN (
       SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY pair_key ORDER BY id DESC) AS rn FROM chat_dm) WHERE rn > ?
     )`,
  ).run(CHAT_DM_KEEP_COUNT);
}

export function findPlayerByLoginId(db: Database.Database, loginId: string): { id: string; loginId: string } | null {
  const r = db.prepare(`SELECT id, login_id AS loginId FROM accounts WHERE login_id = ? AND role = 'player'`).get(loginId) as
    | { id: string; loginId: string }
    | undefined;
  return r ?? null;
}

export interface SentChat {
  response: ChatSendResponse;
  /** 새로 저장됐을 때만 true(실시간 전달 여부 판단용). */
  created: boolean;
}

export function sendGlobal(db: Database.Database, senderId: string, clientMessageId: unknown, rawBody: unknown, nowMs: number): SentChat {
  const body = normalizeChatBody(rawBody);
  if (!validClientId(clientMessageId)) throw new ChatError(400, "invalid_request");
  if (body === null) throw new ChatError(400, "invalid_message");
  const run = db.transaction((): SentChat => {
    const dup = db.prepare(`${GLOBAL_SELECT} WHERE m.sender_id = ? AND m.client_message_id = ?`).get(senderId, clientMessageId) as GlobalRow | undefined;
    if (dup) return { response: { message: toGlobal(dup), duplicate: true }, created: false };
    checkRate(db, senderId, nowMs);
    const info = db
      .prepare(`INSERT INTO chat_global (sender_id, client_message_id, body, created_at_ms) VALUES (?, ?, ?, ?)`)
      .run(senderId, clientMessageId, body, nowMs);
    cleanupChat(db, nowMs);
    const row = db.prepare(`${GLOBAL_SELECT} WHERE m.id = ?`).get(info.lastInsertRowid) as GlobalRow;
    return { response: { message: toGlobal(row), duplicate: false }, created: true };
  });
  return run();
}

export function sendDm(
  db: Database.Database,
  senderId: string,
  peerLoginId: string,
  clientMessageId: unknown,
  rawBody: unknown,
  nowMs: number,
): SentChat & { recipientId: string } {
  const peer = findPlayerByLoginId(db, peerLoginId);
  if (!peer) throw new ChatError(404, "unknown_player");
  if (peer.id === senderId) throw new ChatError(400, "cannot_message_self");
  const body = normalizeChatBody(rawBody);
  if (!validClientId(clientMessageId)) throw new ChatError(400, "invalid_request");
  if (body === null) throw new ChatError(400, "invalid_message");
  const run = db.transaction((): SentChat => {
    const dup = db.prepare(`${DM_SELECT} WHERE m.sender_id = ? AND m.client_message_id = ?`).get(senderId, clientMessageId) as DmRow | undefined;
    if (dup) return { response: { message: toDm(dup), duplicate: true }, created: false };
    checkRate(db, senderId, nowMs);
    const info = db
      .prepare(`INSERT INTO chat_dm (sender_id, recipient_id, pair_key, client_message_id, body, created_at_ms) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(senderId, peer.id, pairKey(senderId, peer.id), clientMessageId, body, nowMs);
    cleanupChat(db, nowMs);
    const row = db.prepare(`${DM_SELECT} WHERE m.id = ?`).get(info.lastInsertRowid) as DmRow;
    return { response: { message: toDm(row), duplicate: false }, created: true };
  });
  return { ...run(), recipientId: peer.id };
}

/** 전체 채팅은 가입한 뒤에 올라온 글만 보인다(가입 전 대화는 읽을 수 없다). */
const JOINED_SQL = `m.created_at_ms >= (SELECT created_at_ms FROM accounts WHERE id = ?)`;

export function listGlobal(db: Database.Database, me: string, query: { before?: unknown; limit?: unknown }): ChatListResponse {
  const before = parseBefore(query.before);
  const limit = parseLimit(query.limit);
  const rows = db
    .prepare(`${GLOBAL_SELECT} WHERE ${JOINED_SQL} AND (? IS NULL OR m.id < ?) ORDER BY m.id DESC LIMIT ?`)
    .all(me, before, before, limit + 1) as GlobalRow[];
  const hasMore = rows.length > limit;
  return { messages: rows.slice(0, limit).reverse().map(toGlobal), hasMore };
}

export function listDm(db: Database.Database, me: string, peerLoginId: string, query: { before?: unknown; limit?: unknown }): ChatListResponse {
  const peer = findPlayerByLoginId(db, peerLoginId);
  if (!peer || peer.id === me) throw new ChatError(404, "unknown_player");
  const before = parseBefore(query.before);
  const limit = parseLimit(query.limit);
  // 대화 키(pair_key)로 거르므로 두 사람 말고는 이 글을 읽을 수 없다.
  const rows = db
    .prepare(`${DM_SELECT} WHERE m.pair_key = ? AND (? IS NULL OR m.id < ?) ORDER BY m.id DESC LIMIT ?`)
    .all(pairKey(me, peer.id), before, before, limit + 1) as DmRow[];
  const hasMore = rows.length > limit;
  return { messages: rows.slice(0, limit).reverse().map(toDm), hasMore };
}

const lastRead = (db: Database.Database, accountId: string, conversation: string): number =>
  (db.prepare(`SELECT last_read_id AS n FROM chat_reads WHERE account_id = ? AND conversation = ?`).get(accountId, conversation) as { n: number } | undefined)
    ?.n ?? 0;

const globalUnread = (db: Database.Database, me: string): number =>
  (
    db
      .prepare(`SELECT COUNT(*) AS n FROM chat_global m WHERE m.sender_id != ? AND m.id > ? AND ${JOINED_SQL}`)
      .get(me, lastRead(db, me, "global"), me) as { n: number }
  ).n;

const dmUnread = (db: Database.Database, me: string, peerId: string): number =>
  (
    db.prepare(`SELECT COUNT(*) AS n FROM chat_dm WHERE recipient_id = ? AND sender_id = ? AND id > ?`).get(me, peerId, lastRead(db, me, peerId)) as {
      n: number;
    }
  ).n;

export function listDmConversations(db: Database.Database, me: string): ChatDmsResponse {
  // 대화(상대)마다 가장 최근 글 하나.
  const rows = db
    .prepare(`${DM_SELECT} WHERE m.id IN (SELECT MAX(id) FROM chat_dm WHERE sender_id = ? OR recipient_id = ? GROUP BY pair_key) ORDER BY m.id DESC`)
    .all(me, me) as DmRow[];
  const conversations = rows.map((r) => {
    const mine = r.sender_id === me;
    return {
      peerLoginId: mine ? r.recipient_login : r.sender_login,
      peerName: mine ? r.recipient_name : r.sender_name,
      last: toDm(r),
      unread: dmUnread(db, me, mine ? r.recipient_id : r.sender_id),
    };
  });
  return { conversations, globalUnread: globalUnread(db, me) };
}

function setRead(db: Database.Database, me: string, conversation: string, wanted: number, maxSql: string, maxArgs: string[]) {
  const max = (db.prepare(maxSql).get(...maxArgs) as { n: number }).n;
  const next = Math.max(lastRead(db, me, conversation), Math.min(wanted, max));
  db.prepare(
    `INSERT INTO chat_reads (account_id, conversation, last_read_id) VALUES (?, ?, ?)
     ON CONFLICT(account_id, conversation) DO UPDATE SET last_read_id = excluded.last_read_id`,
  ).run(me, conversation, next);
}

const validReadId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** 읽은 위치는 앞으로만 간다. 보낸 번호가 현재 가장 큰 글 번호보다 크면 그 번호까지로 자른다. */
export function markGlobalRead(db: Database.Database, me: string, lastReadId: unknown): ChatReadResponse {
  if (!validReadId(lastReadId)) throw new ChatError(400, "invalid_request");
  setRead(db, me, "global", lastReadId, `SELECT COALESCE(MAX(id), 0) AS n FROM chat_global`, []);
  return { unread: globalUnread(db, me) };
}

export function markDmRead(db: Database.Database, me: string, peerLoginId: string, lastReadId: unknown): ChatReadResponse {
  const peer = findPlayerByLoginId(db, peerLoginId);
  if (!peer || peer.id === me) throw new ChatError(404, "unknown_player");
  if (!validReadId(lastReadId)) throw new ChatError(400, "invalid_request");
  setRead(db, me, peer.id, lastReadId, `SELECT COALESCE(MAX(id), 0) AS n FROM chat_dm WHERE pair_key = ?`, [pairKey(me, peer.id)]);
  return { unread: dmUnread(db, me, peer.id) };
}

export function listChatPlayers(db: Database.Database, me: string, onlineIds: string[]): ChatPlayersResponse {
  const online = new Set(onlineIds);
  const rows = db
    .prepare(
      `SELECT a.id, a.login_id, COALESCE(p.trainer_name, a.login_id) AS name FROM accounts a LEFT JOIN players p ON p.id = a.id
       WHERE a.role = 'player' AND a.id != ? ORDER BY a.login_id`,
    )
    .all(me) as {
    id: string;
    login_id: string;
    name: string;
  }[];
  return { players: rows.map((r) => ({ loginId: r.login_id, name: r.name, online: online.has(r.id) })) };
}

/** 지금 접속 중인 참가자(역할 player) 계정 id. */
export function onlinePlayerIds(db: Database.Database, onlineIds: string[]): string[] {
  const q = db.prepare(`SELECT 1 FROM accounts WHERE id = ? AND role = 'player'`);
  return onlineIds.filter((id) => q.get(id) !== undefined);
}
