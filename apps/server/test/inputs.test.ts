import { beforeEach, describe, expect, it } from "vitest";
import { MAX_INPUT_BALANCE, type InputSyncResponse, type LoginResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { applyInputBatch, getBalance, MAX_INPUTS_PER_SEC, SYNC_SLACK } from "../src/inputs.js";

const HOUR = 60 * 60 * 1000;
let db: ReturnType<typeof openDb>;

beforeEach(() => {
  db = openDb(":memory:");
  runMigrations(db);
});

describe("applyInputBatch", () => {
  it("adds the delta and reports the new balance", () => {
    const r = applyInputBatch(db, "p1", "b1", 1250, 1_000_000_000_000);
    expect(r).toEqual({ balance: 1250, accepted: 1250, rejected: 0, duplicate: false });
    expect(getBalance(db, "p1")).toBe(1250);
  });

  it("does not add the same batch twice (retry safe)", () => {
    const now = 1_000_000_000_000;
    applyInputBatch(db, "p1", "b1", 300, now);
    const again = applyInputBatch(db, "p1", "b1", 300, now + 1000);
    expect(again.duplicate).toBe(true);
    expect(again.balance).toBe(300);
    expect(getBalance(db, "p1")).toBe(300);
  });

  it("accumulates different batches", () => {
    const now = 1_000_000_000_000;
    applyInputBatch(db, "p1", "b1", 100, now);
    const r = applyInputBatch(db, "p1", "b2", 50, now + 60_000);
    expect(r.balance).toBe(150);
  });

  it("clamps the balance at 60,000 and reports the rejected part", () => {
    let now = 1_000_000_000_000;
    // 시간을 충분히 흘려 속도 제한에 걸리지 않게 한다.
    applyInputBatch(db, "p1", "b1", 59_000, now);
    now += HOUR * 24;
    const r = applyInputBatch(db, "p1", "b2", 5_000, now);
    expect(r.balance).toBe(MAX_INPUT_BALANCE);
    expect(r.accepted).toBe(1_000);
    expect(r.rejected).toBe(4_000);
  });

  it("limits the delta by elapsed time since the last sync", () => {
    const now = 1_000_000_000_000;
    applyInputBatch(db, "p1", "b1", 10, now);
    // 10초 사이에 5,000회는 불가능하다.
    const r = applyInputBatch(db, "p1", "b2", 5_000, now + 10_000);
    expect(r.accepted).toBe(10 * MAX_INPUTS_PER_SEC + SYNC_SLACK);
    expect(r.rejected).toBe(5_000 - r.accepted);
  });

  it("keeps players separate", () => {
    const now = 1_000_000_000_000;
    applyInputBatch(db, "p1", "b1", 100, now);
    expect(getBalance(db, "p2")).toBe(0);
  });
});

describe("input sync HTTP API", () => {
  const login = async (app: ReturnType<typeof buildApp>, loginId: string) => {
    await createAccount(db, loginId, "password123", "player");
    return ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId, password: "password123" } })).json() as LoginResponse).token;
  };
  const auth = (t: string) => ({ authorization: `Bearer ${t}` });

  it("POST /input/sync then GET /input/balance", async () => {
    const app = buildApp(db);
    const t = await login(app, "alice");
    const res = await app.inject({ method: "POST", url: "/input/sync", headers: auth(t), payload: { batchId: "x1", delta: 42 } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as InputSyncResponse).balance).toBe(42);

    const retry = await app.inject({ method: "POST", url: "/input/sync", headers: auth(t), payload: { batchId: "x1", delta: 42 } });
    expect((retry.json() as InputSyncResponse).duplicate).toBe(true);

    const bal = await app.inject({ method: "GET", url: "/input/balance", headers: auth(t) });
    expect(bal.json()).toEqual({ balance: 42 });
  });

  it("returns 401 session_invalid without a valid token", async () => {
    const app = buildApp(db);
    for (const headers of [{}, auth("nope")]) {
      const s = await app.inject({ method: "POST", url: "/input/sync", headers, payload: { batchId: "a", delta: 1 } });
      expect(s.statusCode).toBe(401);
      expect(s.json()).toEqual({ error: "session_invalid" });
      const b = await app.inject({ method: "GET", url: "/input/balance", headers });
      expect(b.statusCode).toBe(401);
      expect(b.json()).toEqual({ error: "session_invalid" });
    }
  });

  it("keeps balances of two accounts separate", async () => {
    const app = buildApp(db);
    const a = await login(app, "alice");
    const b = await login(app, "bobby");
    await app.inject({ method: "POST", url: "/input/sync", headers: auth(a), payload: { batchId: "x", delta: 10 } });
    await app.inject({ method: "POST", url: "/input/sync", headers: auth(b), payload: { batchId: "x", delta: 99 } });
    expect((await app.inject({ method: "GET", url: "/input/balance", headers: auth(a) })).json()).toEqual({ balance: 10 });
    expect((await app.inject({ method: "GET", url: "/input/balance", headers: auth(b) })).json()).toEqual({ balance: 99 });
  });

  it("rejects invalid bodies", async () => {
    const app = buildApp(db);
    const t = await login(app, "alice");
    for (const payload of [{}, { batchId: "a" }, { batchId: "a", delta: -1 }, { batchId: "a", delta: 1.5 }, { batchId: "", delta: 1 }]) {
      const res = await app.inject({ method: "POST", url: "/input/sync", headers: auth(t), payload });
      expect(res.statusCode).toBe(400);
    }
  });
});
