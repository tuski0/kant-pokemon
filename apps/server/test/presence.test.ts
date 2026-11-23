import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { Presence } from "../src/presence.js";
import type { WsRegistry } from "../src/ws-registry.js";

type Sent = [string, { type: string; id: string; name?: string; x?: number }];
let db: ReturnType<typeof openDb>;
let sent: Sent[];
let t: number;
let ids: Record<string, string>;
let presence: Presence;

const pos = (x: number, y: number, ms = 270) => ({ x, y, dir: "down", mode: "walk", ms });

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  sent = [];
  t = 1000;
  ids = {};
  for (const n of ["alice", "bob", "carol"]) {
    await createAccount(db, n, "password123", "player", 0);
    ids[n] = (db.prepare(`SELECT id FROM accounts WHERE login_id = ?`).get(n) as { id: string }).id;
  }
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer, trainer_name, trainer_name_key) VALUES (?, 0, 0, 'ethan', '앨리스', '앨리스')`).run(ids.alice);
  const reg = { sendToAccount: (id: string, m: Sent[1]) => sent.push([id, m]) } as unknown as WsRegistry;
  presence = new Presence(db, reg, () => t);
});

describe("presence", () => {
  it("rejects bad input", () => {
    expect(Presence.parse({ x: -1, y: 0, dir: "down", mode: "walk", ms: 0 })).toBeNull();
    expect(Presence.parse({ x: 1.5, y: 0, dir: "down", mode: "walk", ms: 0 })).toBeNull();
    expect(Presence.parse({ x: 1, y: 0, dir: "north", mode: "walk", ms: 0 })).toBeNull();
    expect(Presence.parse({ x: 1, y: 0, dir: "down", mode: "fly", ms: 0 })).toBeNull();
    expect(Presence.parse({ x: 1, y: 0, dir: "down", mode: "surf", ms: 0 })?.mode).toBe("surf"); // 파도타기 중
    expect(Presence.parse({ x: 1, y: 0, dir: "down", mode: "walk", ms: 99999 })).toBeNull();
    expect(Presence.parse(pos(10, 10))).not.toBeNull();
  });

  it("tells nearby players, with name and trainer, in both directions when they first meet", () => {
    presence.update(ids.bob!, pos(50, 50, 0));
    expect(sent).toEqual([]);
    presence.update(ids.alice!, pos(52, 50));
    // bob 이 앨리스를 보고, 앨리스도 bob 을 본다(bob 은 이름이 없어 로그인 ID)
    expect(sent.map(([to, m]) => [to === ids.bob ? "bob" : "alice", m.type, m.name])).toEqual([
      ["bob", "presence", "앨리스"],
      ["alice", "presence", "bob"],
    ]);
  });

  it("건물에 들어가 숨으면 근처 플레이어에게 사라졌다고 알리고, 나와서 다시 위치를 보내면 다시 보인다", () => {
    presence.update(ids.bob!, pos(10, 10, 0));
    presence.update(ids.alice!, pos(12, 10, 0));
    sent.length = 0;
    presence.leave(ids.alice!); // pos_hide
    expect(sent.map(([to, m]) => [to === ids.bob ? "bob" : "alice", m.type])).toEqual([["bob", "presence_leave"]]);
    sent.length = 0;
    t += 100;
    presence.update(ids.alice!, pos(12, 11, 0)); // 건물에서 나옴
    expect(sent.map(([to, m]) => [to === ids.bob ? "bob" : "alice", m.type])).toEqual([
      ["bob", "presence"],
      ["alice", "presence"],
    ]);
  });

  it("does not tell far players, and sends leave when moving out of range", () => {
    presence.update(ids.bob!, pos(10, 10, 0));
    presence.update(ids.alice!, pos(20, 10));
    sent.length = 0;
    t += 100;
    presence.update(ids.alice!, pos(60, 10));
    expect(sent.map(([to, m]) => [to === ids.bob ? "bob" : "alice", m.type])).toEqual([
      ["bob", "presence_leave"],
      ["alice", "presence_leave"],
    ]);
    sent.length = 0;
    t += 100;
    presence.update(ids.alice!, pos(61, 10));
    expect(sent).toEqual([]);
  });

  it("drops moves faster than the minimum gap but always accepts standing", () => {
    presence.update(ids.bob!, pos(10, 10, 0));
    presence.update(ids.alice!, pos(11, 10));
    sent.length = 0;
    presence.update(ids.alice!, pos(12, 10)); // 같은 시각 → 버림
    expect(sent).toEqual([]);
    presence.update(ids.alice!, pos(11, 10, 0)); // 서 있음은 받는다
    expect(sent.length).toBe(1);
  });

  it("announces leaving to nearby players on disconnect", () => {
    presence.update(ids.bob!, pos(10, 10, 0));
    presence.update(ids.alice!, pos(11, 10));
    sent.length = 0;
    presence.leave(ids.alice!);
    expect(sent).toEqual([[ids.bob, { type: "presence_leave", id: ids.alice }]]);
  });
});
