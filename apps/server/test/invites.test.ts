import { beforeEach, describe, expect, it } from "vitest";
import type { InviteCreateResponse, InviteListItem, LoginResponse, AdminAccountItem } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { normalizeCode } from "../src/invites.js";

let db: ReturnType<typeof openDb>;
let app: ReturnType<typeof buildApp>;

const post = (url: string, payload?: unknown, token?: string) =>
  app.inject({ method: "POST", url, payload: payload as object, headers: token ? { authorization: `Bearer ${token}` } : {} });
const get = (url: string, token?: string) =>
  app.inject({ method: "GET", url, headers: token ? { authorization: `Bearer ${token}` } : {} });
const loginAs = async (loginId: string, password: string) =>
  (await post("/auth/login", { loginId, password })).json() as LoginResponse;
const newInvite = async (admin: string) => ((await post("/admin/invites", undefined, admin)).json() as InviteCreateResponse).code;

let admin: string;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  app = buildApp(db);
  await createAccount(db, "admin", "password123", "admin");
  admin = (await loginAs("admin", "password123")).token;
});

const inviteRow = (code: string) =>
  db.prepare(`SELECT used_by FROM invite_codes WHERE code = ?`).get(normalizeCode(code)!) as { used_by: string | null };
const accountCount = () => (db.prepare(`SELECT COUNT(*) AS n FROM accounts`).get() as { n: number }).n;

describe("signup", () => {
  it("signs up with an invite and can log in afterwards", async () => {
    const code = await newInvite(admin);
    expect(code).toMatch(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
    const res = await post("/auth/signup", { inviteCode: code, loginId: "user1", password: "password123" });
    expect(res.statusCode).toBe(200);
    const body = res.json() as LoginResponse;
    expect(body.account).toMatchObject({ loginId: "user1", role: "player" });
    expect((await get("/auth/me", body.token)).statusCode).toBe(200);
    expect((await post("/auth/login", { loginId: "user1", password: "password123" })).statusCode).toBe(200);
  });

  it("rejects used and unknown codes with the same error", async () => {
    const code = await newInvite(admin);
    await post("/auth/signup", { inviteCode: code, loginId: "user1", password: "password123" });
    for (const inviteCode of [code, "AAAA-BBBB", "bad", undefined]) {
      const res = await post("/auth/signup", { inviteCode, loginId: "user2", password: "password123" });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toEqual({ error: "invite_invalid" });
    }
    expect(accountCount()).toBe(2);
  });

  it("validates login id and password", async () => {
    const code = await newInvite(admin);
    const a = await post("/auth/signup", { inviteCode: code, loginId: "Bad Id", password: "password123" });
    expect([a.statusCode, a.json().error]).toEqual([400, "invalid_login_id"]);
    const b = await post("/auth/signup", { inviteCode: code, loginId: "user1", password: "short" });
    expect([b.statusCode, b.json().error]).toEqual([400, "invalid_password"]);
    expect(inviteRow(code).used_by).toBeNull();
  });

  it("creates only one account when the same code is used concurrently", async () => {
    const code = await newInvite(admin);
    const [a, b] = await Promise.all([
      post("/auth/signup", { inviteCode: code, loginId: "user1", password: "password123" }),
      post("/auth/signup", { inviteCode: code, loginId: "user2", password: "password123" }),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 400]);
    expect(accountCount()).toBe(2); // admin + 1
  });

  it("keeps the code unused when the login id is taken", async () => {
    const code = await newInvite(admin);
    const res = await post("/auth/signup", { inviteCode: code, loginId: "admin", password: "password123" });
    expect([res.statusCode, res.json().error]).toEqual([409, "login_id_taken"]);
    expect(inviteRow(code).used_by).toBeNull();
    expect((await post("/auth/signup", { inviteCode: code, loginId: "user1", password: "password123" })).statusCode).toBe(200);
  });

  it("normalizes code input (lowercase, no hyphen)", async () => {
    const code = await newInvite(admin);
    const typed = code.replace("-", "").toLowerCase();
    expect((await post("/auth/signup", { inviteCode: typed, loginId: "user1", password: "password123" })).statusCode).toBe(200);
  });

  it("lists invites newest first with used info", async () => {
    const c1 = await newInvite(admin);
    const c2 = await newInvite(admin);
    await post("/auth/signup", { inviteCode: c1, loginId: "user1", password: "password123" });
    const list = (await get("/admin/invites", admin)).json() as InviteListItem[];
    expect(list.map((i) => i.code)).toEqual([c2, c1]);
    expect(list[0]).toMatchObject({ usedAt: null, usedByLoginId: null });
    expect(list[1]!.usedByLoginId).toBe("user1");
    expect(typeof list[1]!.usedAt).toBe("number");
  });
});

describe("password reset", () => {
  let userId: string;
  const reset = (resetCode: string, newPassword = "newpassword1", loginId = "user1") =>
    post("/auth/reset-password", { loginId, resetCode, newPassword });
  const issue = async () => ((await post(`/admin/accounts/${userId}/reset-code`, undefined, admin)).json() as { code: string }).code;

  beforeEach(async () => {
    const code = await newInvite(admin);
    const r = (await post("/auth/signup", { inviteCode: code, loginId: "user1", password: "password123" })).json() as LoginResponse;
    userId = r.account.id;
  });

  it("resets the password; old fails, new works; code cannot be reused", async () => {
    const code = await issue();
    const res = await reset(code);
    expect(res.statusCode).toBe(204);
    expect((await post("/auth/login", { loginId: "user1", password: "newpassword1" })).statusCode).toBe(200);
    expect((await post("/auth/login", { loginId: "user1", password: "password123" })).statusCode).toBe(401);
    const again = await reset(code, "another-pass1");
    expect([again.statusCode, again.json().error]).toEqual([400, "reset_invalid"]);
  });

  it("stores only a hash of the reset code", async () => {
    const code = await issue();
    const row = db.prepare(`SELECT code_hash FROM password_reset_codes`).get() as { code_hash: string };
    expect(row.code_hash).not.toContain(code.replace("-", ""));
    expect(row.code_hash).toHaveLength(64);
  });

  it("invalidates the previous code when a new one is issued", async () => {
    const first = await issue();
    const second = await issue();
    expect((await reset(first)).statusCode).toBe(400);
    expect((await reset(second.toLowerCase().replace("-", ""))).statusCode).toBe(204);
  });

  it("invalidates existing sessions", async () => {
    const before = await loginAs("user1", "password123");
    expect((await get("/auth/me", before.token)).statusCode).toBe(200);
    expect((await reset(await issue())).statusCode).toBe(204);
    expect((await get("/auth/me", before.token)).statusCode).toBe(401);
  });

  it("gives the same error for unknown id, wrong code, and bad password is separate", async () => {
    const code = await issue();
    for (const res of [await reset(code, "newpassword1", "nobody"), await reset("AAAA-BBBB"), await reset("zz")]) {
      expect([res.statusCode, res.json().error]).toEqual([400, "reset_invalid"]);
    }
    const bad = await reset(code, "short");
    expect([bad.statusCode, bad.json().error]).toEqual([400, "invalid_password"]);
    // 실패한 시도는 코드를 소모하지 않는다.
    expect((await reset(code)).statusCode).toBe(204);
  });

  it("cannot use another account's code", async () => {
    const c2 = await newInvite(admin);
    await post("/auth/signup", { inviteCode: c2, loginId: "user2", password: "password123" });
    const code = await issue(); // user1 의 코드
    expect((await reset(code, "newpassword1", "user2")).statusCode).toBe(400);
  });
});

describe("admin API access", () => {
  it("401 without session, 403 for players, 404 for unknown account", async () => {
    const code = await newInvite(admin);
    const player = (await post("/auth/signup", { inviteCode: code, loginId: "user1", password: "password123" })).json() as LoginResponse;
    const calls: [string, string][] = [
      ["POST", "/admin/invites"],
      ["GET", "/admin/invites"],
      ["GET", "/admin/accounts"],
      ["POST", `/admin/accounts/${player.account.id}/reset-code`],
    ];
    for (const [method, url] of calls) {
      expect((await app.inject({ method: method as "GET", url })).statusCode).toBe(401);
      const r = await app.inject({ method: method as "GET", url, headers: { authorization: `Bearer ${player.token}` } });
      expect(r.statusCode).toBe(403);
    }
    const nf = await post("/admin/accounts/nope/reset-code", undefined, admin);
    expect([nf.statusCode, nf.json().error]).toEqual([404, "not_found"]);
    const accounts = (await get("/admin/accounts", admin)).json() as AdminAccountItem[];
    expect(accounts.map((a) => a.loginId)).toEqual(["admin", "user1"]);
  });
});

describe("attempt limits", () => {
  const H = 3600_000;
  let t = 1_000_000_000_000;
  const clock = {
    now: () => t,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
  };
  let a2: ReturnType<typeof buildApp>;
  const badSignup = (ip?: string, loginId = "u1", app_ = a2) =>
    app_.inject({
      method: "POST",
      url: "/auth/signup",
      remoteAddress: ip,
      payload: { inviteCode: "AAAA-BBBB", loginId, password: "password123" },
    });
  const badReset = (loginId: string, ip?: string) =>
    a2.inject({
      method: "POST",
      url: "/auth/reset-password",
      remoteAddress: ip,
      payload: { loginId, resetCode: "AAAA-BBBB", newPassword: "password123" },
    });

  beforeEach(() => {
    t = 1_000_000_000_000;
    a2 = buildApp(db, { clock });
  });

  it("blocks the 6th failed signup from the same IP with retryAfterSec", async () => {
    for (let i = 0; i < 5; i++) expect((await badSignup("10.0.0.1", "u1", a2)).statusCode).toBe(400);
    const res = await badSignup("10.0.0.1", "u1", a2);
    expect(res.statusCode).toBe(429);
    expect(res.json()).toEqual({ error: "too_many_attempts", retryAfterSec: 24 * 3600 });
    expect(res.headers["retry-after"]).toBe(String(24 * 3600));
    // 다른 IP는 영향 없음
    expect((await badSignup("10.0.0.2", "u1", a2)).statusCode).toBe(400);
    // 막힌 요청은 횟수를 늘리지 않는다: 1시간 뒤 남은 시간은 23시간
    t += H;
    expect((await badSignup("10.0.0.1", "u1", a2)).json()).toEqual({ error: "too_many_attempts", retryAfterSec: 23 * 3600 });
    // 24시간 지나면 다시 허용
    t += 23 * H;
    expect((await badSignup("10.0.0.1", "u1", a2)).statusCode).toBe(400);
  });

  it("does not count successes", async () => {
    for (let i = 0; i < 4; i++) await badSignup("10.0.0.1", "u1", a2);
    const code = await newInvite(admin);
    const ok = await a2.inject({
      method: "POST",
      url: "/auth/signup",
      remoteAddress: "10.0.0.1",
      payload: { inviteCode: code, loginId: "good", password: "password123" },
    });
    expect(ok.statusCode).toBe(200);
    expect((await badSignup("10.0.0.1", "u1", a2)).statusCode).toBe(400);
    expect((await badSignup("10.0.0.1", "u1", a2)).statusCode).toBe(429);
  });

  it("limits reset by login id regardless of IP", async () => {
    for (let i = 0; i < 5; i++) expect((await badReset("victim", `10.0.0.${i + 1}`)).statusCode).toBe(400);
    const res = await badReset("victim", "10.9.9.9");
    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ error: "too_many_attempts" });
    expect((await badReset("other", "10.9.9.9")).statusCode).toBe(400);
  });

  it("stores only hashes", async () => {
    await badSignup("10.1.2.3", "u1", a2);
    await badReset("secretname", "10.1.2.3");
    const rows = db.prepare(`SELECT kind, key_hash FROM auth_attempts`).all() as { kind: string; key_hash: string }[];
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r.key_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain("10.1.2.3");
    expect(JSON.stringify(rows)).not.toContain("secretname");
  });

  it("uses X-Forwarded-For when trustProxy is on", async () => {
    const a3 = buildApp(db, { clock, trustProxy: true });
    const send = (xff: string) =>
      a3.inject({
        method: "POST",
        url: "/auth/signup",
        headers: { "x-forwarded-for": xff },
        payload: { inviteCode: "AAAA-BBBB", loginId: "u1", password: "password123" },
      });
    for (let i = 0; i < 5; i++) await send("203.0.113.7");
    expect((await send("203.0.113.7")).statusCode).toBe(429);
    expect((await send("203.0.113.8")).statusCode).toBe(400);
    // 프록시를 믿지 않으면 헤더는 무시된다
    const a4 = buildApp(db, { clock });
    const r = await a4.inject({
      method: "POST",
      url: "/auth/signup",
      headers: { "x-forwarded-for": "198.51.100.1" },
      payload: { inviteCode: "AAAA-BBBB", loginId: "u1", password: "password123" },
    });
    expect(r.statusCode).toBe(400);
  });
});
