import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LoginResponse, WsServerMessage } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import type { WebSocket } from "@fastify/websocket";

let db: ReturnType<typeof openDb>;
let app: BuiltApp;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  app = buildApp(db, { wsAuthTimeoutMs: 100, wsPingIntervalMs: 60_000 });
  await createAccount(db, "alice", "password123", "player");
  await createAccount(db, "bob", "password123", "player");
});
afterEach(async () => {
  await app.close();
});

const login = async () =>
  (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse;

interface Conn {
  ws: WebSocket;
  msgs: WsServerMessage[];
  closed: Promise<number>;
}
async function connect(): Promise<Conn> {
  await app.ready();
  const ws = (await app.injectWS("/ws")) as WebSocket;
  const msgs: WsServerMessage[] = [];
  ws.on("message", (d: Buffer) => msgs.push(JSON.parse(d.toString())));
  const closed = new Promise<number>((res) => ws.on("close", (code: number) => res(code)));
  return { ws, msgs, closed };
}
const nextMsg = (c: Conn) =>
  new Promise<WsServerMessage>((res) => {
    const t = setInterval(() => {
      // 인증 직후의 box 메시지는 상자 시간 시험(box.test.ts)에서 다루므로 여기서는 건너뛴다.
      while (c.msgs[0]?.type === "box") c.msgs.shift();
      const m = c.msgs.shift();
      if (m) {
        clearInterval(t);
        res(m);
      }
    }, 5);
  });
const authWs = async (token: string) => {
  const c = await connect();
  c.ws.send(JSON.stringify({ type: "auth", token }));
  return c;
};

describe("websocket", () => {
  it("auth success -> ready, and the account counts as connected", async () => {
    const { token, account } = await login();
    const c = await authWs(token);
    expect(await nextMsg(c)).toEqual({ type: "ready", account });
    expect(app.wsRegistry.connectedAccountIds()).toEqual([account.id]);
    c.ws.terminate();
    await c.closed;
    for (let i = 0; i < 100 && app.wsRegistry.connectedAccountIds().length > 0; i++) {
      await new Promise((r) => setTimeout(r, 10)); // 서버 쪽 close 처리 대기
    }
    expect(app.wsRegistry.connectedAccountIds()).toEqual([]);
  });

  it("wrong token -> session_invalid + 4002", async () => {
    const c = await authWs("bad");
    expect(await nextMsg(c)).toEqual({ type: "session_invalid" });
    expect(await c.closed).toBe(4002);
  });

  it("no auth within the timeout -> 4002", async () => {
    const c = await connect();
    expect(await nextMsg(c)).toEqual({ type: "session_invalid" });
    expect(await c.closed).toBe(4002);
  });

  it("re-login of the same account -> old ws gets session_replaced + 4001", async () => {
    const { token } = await login();
    const c = await authWs(token);
    await nextMsg(c); // ready
    await login();
    expect(await nextMsg(c)).toEqual({ type: "session_replaced" });
    expect(await c.closed).toBe(4001);
  });

  it("a new ws for the same account replaces the old one (4001)", async () => {
    const { token } = await login();
    const a = await authWs(token);
    await nextMsg(a);
    const b = await authWs(token);
    expect((await nextMsg(b)).type).toBe("ready");
    expect(await nextMsg(a)).toEqual({ type: "session_replaced" });
    expect(await a.closed).toBe(4001);
    expect(app.wsRegistry.connectedAccountIds()).toHaveLength(1);
  });

  it("logout -> session_invalid + 4002", async () => {
    const { token } = await login();
    const c = await authWs(token);
    await nextMsg(c);
    await app.inject({ method: "POST", url: "/auth/logout", headers: { authorization: `Bearer ${token}` } });
    expect(await nextMsg(c)).toEqual({ type: "session_invalid" });
    expect(await c.closed).toBe(4002);
  });

  it("ping -> pong", async () => {
    const { token } = await login();
    const c = await authWs(token);
    await nextMsg(c);
    c.ws.send(JSON.stringify({ type: "ping" }));
    expect(await nextMsg(c)).toEqual({ type: "pong" });
    c.ws.close();
  });

  it("relays pos between two nearby sockets and announces leaving on close", async () => {
    const tok = async (n: string) =>
      ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: n, password: "password123" } })).json() as LoginResponse).token;
    const a = await authWs(await tok("alice"));
    const b = await authWs(await tok("bob"));
    await nextMsg(a); // ready
    await nextMsg(b);
    b.ws.send(JSON.stringify({ type: "pos", x: 30, y: 30, dir: "down", mode: "walk", ms: 0 }));
    await new Promise((r) => setTimeout(r, 40));
    a.ws.send(JSON.stringify({ type: "pos", x: 31, y: 30, dir: "left", mode: "walk", ms: 270 }));
    const seenByB = (await nextMsg(b)) as unknown as { type: string; name: string; x: number };
    expect([seenByB.type, seenByB.name, seenByB.x]).toEqual(["presence", "alice", 31]);
    const seenByA = (await nextMsg(a)) as unknown as { type: string; name: string };
    expect([seenByA.type, seenByA.name]).toEqual(["presence", "bob"]);
    a.ws.terminate();
    await a.closed;
    const left = (await nextMsg(b)) as unknown as { type: string };
    expect(left.type).toBe("presence_leave");
    b.ws.terminate();
  });
});
