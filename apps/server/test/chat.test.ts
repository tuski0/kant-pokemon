import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { WebSocket } from "@fastify/websocket";
import type {
  ChatDmsResponse,
  ChatListResponse,
  ChatPlayersResponse,
  ChatReadResponse,
  ChatSendResponse,
  ChatWsMessage,
  LoginResponse,
} from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import type { Clock } from "../src/box.js";
import { cleanupChat, normalizeChatBody } from "../src/chat.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** 시각만 손으로 옮기는 시계. 타이머는 쓰지 않는다. */
class TestClock implements Clock {
  t = 10_000_000_000;
  now() {
    return this.t;
  }
  setTimeout() {
    return 0;
  }
  clearTimeout() {}
  setInterval() {
    return 0;
  }
  clearInterval() {}
}

let db: ReturnType<typeof openDb>;
let app: BuiltApp;
let clock: TestClock;
let seq = 0;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  clock = new TestClock();
  app = buildApp(db, { clock, wsAuthTimeoutMs: 1000, wsPingIntervalMs: 60_000 });
  // 가입 시각을 아주 옛날로 둔다(전체 채팅은 가입 뒤 글만 보이므로 시계를 옮겨 쓰는 시험에서 모두 보이게).
  for (const id of ["alice", "bob", "carol"]) await createAccount(db, id, "password123", "player", 0);
  await createAccount(db, "boss", "password123", "admin", 0);
  seq = 0;
});
afterEach(async () => {
  await app.close();
});

const tokens: Record<string, string> = {};
const tokenOf = async (loginId: string) => {
  if (!tokens[loginId]) {
    const r = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId, password: "password123" } })).json() as LoginResponse;
    tokens[loginId] = r.token;
  }
  return tokens[loginId]!;
};
beforeEach(() => {
  for (const k of Object.keys(tokens)) delete tokens[k];
});

const call = async (who: string, method: "GET" | "POST" | "PUT", url: string, payload?: unknown) =>
  app.inject({ method, url, payload: payload as object | undefined, headers: { authorization: `Bearer ${await tokenOf(who)}` } });
const say = (who: string, body: string, clientMessageId = `c${++seq}`) => call(who, "POST", "/chat/global", { clientMessageId, body });
const whisper = (who: string, to: string, body: string, clientMessageId = `c${++seq}`) =>
  call(who, "POST", `/chat/dm/${to}`, { clientMessageId, body });

describe("normalizeChatBody", () => {
  it("trims, collapses newlines, enforces 1-200 characters", () => {
    expect(normalizeChatBody("  hi  ")).toBe("hi");
    expect(normalizeChatBody("a\n\n b\r\nc")).toBe("a b c");
    expect(normalizeChatBody("   ")).toBeNull();
    expect(normalizeChatBody("")).toBeNull();
    expect(normalizeChatBody(5)).toBeNull();
    expect(normalizeChatBody("가".repeat(200))).not.toBeNull();
    expect(normalizeChatBody("가".repeat(201))).toBeNull();
  });
});

describe("global chat", () => {
  it("rejects without a player token", async () => {
    expect((await app.inject({ method: "GET", url: "/chat/global" })).statusCode).toBe(401);
    expect((await call("boss", "GET", "/chat/global")).statusCode).toBe(403);
  });

  it("sends and lists oldest first with sender and server time", async () => {
    clock.t = 5_000_000_000_000;
    expect((await say("alice", "  안녕  ")).statusCode).toBe(200);
    clock.t += 1000;
    await say("bob", "반가워");
    const list = (await call("carol", "GET", "/chat/global")).json() as ChatListResponse;
    expect(list.hasMore).toBe(false);
    expect(list.messages.map((m) => [m.senderLoginId, m.body])).toEqual([
      ["alice", "안녕"],
      ["bob", "반가워"],
    ]);
    expect(list.messages[0]!.createdAtMs).toBe(5_000_000_000_000);
    expect(list.messages[0]!.id).toBeLessThan(list.messages[1]!.id);
    expect(list.messages[0]!.recipientLoginId).toBeUndefined();
  });

  it("shows a new account only messages from after it joined, and no unread for earlier ones", async () => {
    clock.t = 5_000_000_000_000;
    await say("alice", "가입 전 글 1");
    await say("bob", "가입 전 글 2");
    await createAccount(db, "newbie", "password123", "player", clock.t + 1000);
    clock.t += 2000;
    await say("alice", "가입 뒤 글");
    const list = (await call("newbie", "GET", "/chat/global")).json() as ChatListResponse;
    expect(list.messages.map((m) => m.body)).toEqual(["가입 뒤 글"]);
    const dms = (await call("newbie", "GET", "/chat/dms")).json() as ChatDmsResponse;
    expect(dms.globalUnread).toBe(1);
    const old = (await call("alice", "GET", "/chat/global")).json() as ChatListResponse;
    expect(old.messages.length).toBe(3);
  });

  it("pages with before/limit", async () => {
    for (let i = 0; i < 5; i++) {
      clock.t += 1000;
      await say("alice", `m${i}`);
    }
    const p1 = (await call("bob", "GET", "/chat/global?limit=2")).json() as ChatListResponse;
    expect(p1.messages.map((m) => m.body)).toEqual(["m3", "m4"]);
    expect(p1.hasMore).toBe(true);
    const p2 = (await call("bob", "GET", `/chat/global?limit=2&before=${p1.messages[0]!.id}`)).json() as ChatListResponse;
    expect(p2.messages.map((m) => m.body)).toEqual(["m1", "m2"]);
    expect((await call("bob", "GET", "/chat/global?before=abc")).statusCode).toBe(400);
  });

  it("rejects empty, too long, and missing clientMessageId", async () => {
    expect((await say("alice", "   ")).statusCode).toBe(400);
    expect((await say("alice", "x".repeat(201))).statusCode).toBe(400);
    const r = await call("alice", "POST", "/chat/global", { body: "hi" });
    expect(r.statusCode).toBe(400);
  });

  it("stores a resent message once", async () => {
    const a = (await say("alice", "한 번만", "same")).json() as ChatSendResponse;
    expect(a.duplicate).toBe(false);
    clock.t += 5000;
    const b = (await say("alice", "한 번만", "same")).json() as ChatSendResponse;
    expect(b.duplicate).toBe(true);
    expect(b.message.id).toBe(a.message.id);
    expect(b.message.createdAtMs).toBe(a.message.createdAtMs);
    const list = (await call("bob", "GET", "/chat/global")).json() as ChatListResponse;
    expect(list.messages).toHaveLength(1);
  });

  it("limits to 8 per 10 seconds per account with 429 and retry-after", async () => {
    for (let i = 0; i < 8; i++) expect((await say("alice", `m${i}`)).statusCode).toBe(200);
    const r = await say("alice", "too many");
    expect(r.statusCode).toBe(429);
    expect(r.json().error).toBe("too_many_messages");
    expect(Number(r.headers["retry-after"])).toBeGreaterThanOrEqual(1);
    // 다른 계정은 영향이 없다.
    expect((await say("bob", "ok")).statusCode).toBe(200);
    // 재전송은 제한에 걸리지 않고 기존 글을 돌려준다.
    expect((await say("alice", "m0", "c1")).json().duplicate).toBe(true);
    clock.t += 10_001;
    expect((await say("alice", "again")).statusCode).toBe(200);
  });

  it("counts whispers toward the same rate limit", async () => {
    for (let i = 0; i < 4; i++) await say("alice", `g${i}`);
    for (let i = 0; i < 4; i++) await whisper("alice", "bob", `d${i}`);
    expect((await say("alice", "x")).statusCode).toBe(429);
    expect((await whisper("alice", "bob", "x")).statusCode).toBe(429);
  });

  it("keeps only the latest 100 and drops those older than 24h", async () => {
    for (let i = 0; i < 105; i++) {
      clock.t += 2000; // 제한(10초 8개)에 걸리지 않게 간격을 둔다.
      await say(["alice", "bob", "carol"][i % 3]!, `m${i}`);
    }
    const all = (await call("alice", "GET", "/chat/global?limit=100")).json() as ChatListResponse;
    expect(all.messages).toHaveLength(100);
    expect(all.hasMore).toBe(false);
    expect(all.messages[0]!.body).toBe("m5");
    clock.t += DAY - 2000 * 3; // 최근 3개만 24시간 안에 남는다.
    cleanupChat(db, clock.t);
    const left = (await call("alice", "GET", "/chat/global")).json() as ChatListResponse;
    expect(left.messages.map((m) => m.body)).toEqual(["m102", "m103", "m104"]);
  });
});

describe("whispers", () => {
  it("lists players with online flag, players only, not self", async () => {
    const r1 = (await call("alice", "GET", "/chat/players")).json() as ChatPlayersResponse;
    expect(r1.players).toEqual([
      { loginId: "bob", name: "bob", online: false },
      { loginId: "carol", name: "carol", online: false },
    ]);
    await app.ready();
    const ws = (await app.injectWS("/ws")) as WebSocket;
    ws.send(JSON.stringify({ type: "auth", token: await tokenOf("bob") }));
    await new Promise((r) => setTimeout(r, 50));
    const r2 = (await call("alice", "GET", "/chat/players")).json() as ChatPlayersResponse;
    expect(r2.players.find((p) => p.loginId === "bob")!.online).toBe(true);
    ws.close();
  });

  it("sends, lists both directions, and a third party cannot read", async () => {
    await whisper("alice", "bob", "비밀");
    clock.t += 1000;
    await whisper("bob", "alice", "응");
    const a = (await call("alice", "GET", "/chat/dm/bob")).json() as ChatListResponse;
    const b = (await call("bob", "GET", "/chat/dm/alice")).json() as ChatListResponse;
    expect(a.messages.map((m) => [m.senderLoginId, m.recipientLoginId, m.body])).toEqual([
      ["alice", "bob", "비밀"],
      ["bob", "alice", "응"],
    ]);
    expect(b.messages).toEqual(a.messages);
    // carol 이 어떤 경로로 봐도 두 사람의 글은 없다.
    expect(((await call("carol", "GET", "/chat/dm/alice")).json() as ChatListResponse).messages).toEqual([]);
    expect(((await call("carol", "GET", "/chat/dm/bob")).json() as ChatListResponse).messages).toEqual([]);
    const convos = (await call("carol", "GET", "/chat/dms")).json() as ChatDmsResponse;
    expect(convos.conversations).toEqual([]);
    // 전체 채팅에도 섞이지 않는다.
    expect(((await call("carol", "GET", "/chat/global")).json() as ChatListResponse).messages).toEqual([]);
  });

  it("rejects self, unknown, and admin targets; resend is stored once", async () => {
    expect((await whisper("alice", "alice", "x")).statusCode).toBe(400);
    expect((await whisper("alice", "nobody", "x")).statusCode).toBe(404);
    expect((await whisper("alice", "boss", "x")).statusCode).toBe(404);
    expect((await whisper("alice", "bob", " ")).statusCode).toBe(400);
    await whisper("alice", "bob", "한 번", "same");
    expect(((await whisper("alice", "bob", "한 번", "same")).json() as ChatSendResponse).duplicate).toBe(true);
    expect(((await call("bob", "GET", "/chat/dm/alice")).json() as ChatListResponse).messages).toHaveLength(1);
  });

  it("keeps the latest 200 per conversation and drops those older than 7 days", async () => {
    for (let i = 0; i < 205; i++) {
      clock.t += 2000;
      await whisper(i % 2 ? "alice" : "bob", i % 2 ? "bob" : "alice", `m${i}`);
    }
    await whisper("alice", "carol", "다른 대화");
    const all = (await call("alice", "GET", "/chat/dm/bob?limit=100")).json() as ChatListResponse;
    expect(all.messages.at(-1)!.body).toBe("m204");
    const count = (db.prepare(`SELECT COUNT(*) AS n FROM chat_dm`).get() as { n: number }).n;
    expect(count).toBe(201); // bob 대화 200 + carol 대화 1
    clock.t += 7 * DAY - 2000 * 3;
    cleanupChat(db, clock.t);
    expect((db.prepare(`SELECT COUNT(*) AS n FROM chat_dm`).get() as { n: number }).n).toBe(4); // m202~m204 + carol
  });

  it("shows conversations newest first with unread counts, and read marks clear them", async () => {
    await whisper("bob", "alice", "b1");
    clock.t += 1000;
    await whisper("bob", "alice", "b2");
    clock.t += 1000;
    await whisper("carol", "alice", "c1");
    clock.t += 1000;
    await whisper("alice", "bob", "a1"); // 내가 보낸 글은 읽지 않음에 세지 않는다.
    await say("bob", "전체");
    let d = (await call("alice", "GET", "/chat/dms")).json() as ChatDmsResponse;
    expect(d.conversations.map((c) => [c.peerLoginId, c.last.body, c.unread])).toEqual([
      ["bob", "a1", 2],
      ["carol", "c1", 1],
    ]);
    expect(d.globalUnread).toBe(1);
    const list = (await call("alice", "GET", "/chat/dm/bob")).json() as ChatListResponse;
    const lastId = list.messages.at(-1)!.id;
    const r = (await call("alice", "PUT", "/chat/dm/bob/read", { lastReadId: lastId })).json() as ChatReadResponse;
    expect(r.unread).toBe(0);
    // 읽은 위치는 뒤로 가지 않는다.
    await call("alice", "PUT", "/chat/dm/bob/read", { lastReadId: 0 });
    d = (await call("alice", "GET", "/chat/dms")).json() as ChatDmsResponse;
    expect(d.conversations.find((c) => c.peerLoginId === "bob")!.unread).toBe(0);
    expect(d.conversations.find((c) => c.peerLoginId === "carol")!.unread).toBe(1);
    const g = (await call("alice", "GET", "/chat/global")).json() as ChatListResponse;
    expect(((await call("alice", "PUT", "/chat/global/read", { lastReadId: g.messages.at(-1)!.id })).json() as ChatReadResponse).unread).toBe(0);
    expect((await call("alice", "PUT", "/chat/global/read", { lastReadId: "x" })).statusCode).toBe(400);
    expect((await call("alice", "PUT", "/chat/dm/nobody/read", { lastReadId: 1 })).statusCode).toBe(404);
  });
});

describe("realtime events", () => {
  async function open(who: string) {
    await app.ready();
    const ws = (await app.injectWS("/ws")) as WebSocket;
    const events: ChatWsMessage[] = [];
    ws.on("message", (d: Buffer) => {
      const m = JSON.parse(d.toString());
      if (m.type === "chat_global" || m.type === "chat_dm") events.push(m);
    });
    ws.send(JSON.stringify({ type: "auth", token: await tokenOf(who) }));
    return { ws, events };
  }
  const settle = () => new Promise((r) => setTimeout(r, 60));

  it("pushes global messages to all connected players and whispers to the two people only", async () => {
    const a = await open("alice");
    const b = await open("bob");
    const c = await open("carol");
    await settle();
    await say("alice", "모두에게");
    await whisper("alice", "bob", "너에게만");
    await settle();
    expect(a.events.map((e) => [e.type, e.message.body])).toEqual([
      ["chat_global", "모두에게"],
      ["chat_dm", "너에게만"],
    ]);
    expect(b.events.map((e) => [e.type, e.message.body])).toEqual([
      ["chat_global", "모두에게"],
      ["chat_dm", "너에게만"],
    ]);
    expect(c.events.map((e) => [e.type, e.message.body])).toEqual([["chat_global", "모두에게"]]);
    // 재전송(중복)은 다시 보내지 않는다.
    await say("alice", "모두에게", "c1");
    await settle();
    expect(c.events).toHaveLength(1);
    a.ws.close();
    b.ws.close();
    c.ws.close();
  });
});

describe("trainer names in chat", () => {
  const setName = async (who: string, name: string) => {
    const r = await call(who, "PUT", "/trainer/name", { name });
    expect(r.statusCode).toBe(200);
  };

  it("messages, players and dms carry names, falling back to the login id", async () => {
    await setName("alice", "앨리스");
    await setName("bob", "Bob7");
    const sent = (await say("alice", "안녕")).json() as ChatSendResponse;
    expect(sent.message.senderName).toBe("앨리스");
    expect(sent.message.senderLoginId).toBe("alice");
    const list = (await call("carol", "GET", "/chat/global")).json() as ChatListResponse;
    expect(list.messages[0]!.senderName).toBe("앨리스");
    // 이름 없는 계정은 로그인 ID.
    expect(((await say("carol", "hi")).json() as ChatSendResponse).message.senderName).toBe("carol");

    const dm = (await whisper("alice", "bob", "비밀")).json() as ChatSendResponse;
    expect(dm.message.senderName).toBe("앨리스");
    expect(dm.message.recipientName).toBe("Bob7");
    expect(dm.message.recipientLoginId).toBe("bob");
    await whisper("alice", "carol", "너도");
    const dms = (await call("alice", "GET", "/chat/dms")).json() as ChatDmsResponse;
    expect(dms.conversations.map((c) => [c.peerLoginId, c.peerName])).toEqual([
      ["carol", "carol"],
      ["bob", "Bob7"],
    ]);
    const dmList = (await call("bob", "GET", "/chat/dm/alice")).json() as ChatListResponse;
    expect(dmList.messages[0]!.senderName).toBe("앨리스");
    const players = (await call("carol", "GET", "/chat/players")).json() as ChatPlayersResponse;
    expect(players.players.map((p) => [p.loginId, p.name])).toEqual([
      ["alice", "앨리스"],
      ["bob", "Bob7"],
    ]);
  });

  it("websocket events carry names", async () => {
    await setName("alice", "앨리스");
    await app.ready();
    const ws = (await app.injectWS("/ws")) as WebSocket;
    const events: ChatWsMessage[] = [];
    ws.on("message", (d: Buffer) => {
      const m = JSON.parse(d.toString());
      if (m.type === "chat_global") events.push(m);
    });
    ws.send(JSON.stringify({ type: "auth", token: await tokenOf("bob") }));
    await new Promise((r) => setTimeout(r, 60));
    await say("alice", "모두에게");
    await new Promise((r) => setTimeout(r, 60));
    expect(events.map((e) => e.message.senderName)).toEqual(["앨리스"]);
    ws.close();
  });
});
