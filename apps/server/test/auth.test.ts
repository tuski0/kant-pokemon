import { beforeEach, describe, expect, it } from "vitest";
import type { LoginResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { hashPassword, verifyPassword } from "../src/password.js";
import { validateLoginId, validatePassword } from "../src/validation.js";

let db: ReturnType<typeof openDb>;
let app: ReturnType<typeof buildApp>;

const post = (url: string, payload: unknown) => app.inject({ method: "POST", url, payload: payload as object });
const me = (token: string) => app.inject({ method: "GET", url: "/auth/me", headers: { authorization: `Bearer ${token}` } });
const loginAdmin = async () =>
  (await post("/auth/login", { loginId: "admin", password: "password123" })).json() as LoginResponse;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  app = buildApp(db);
  await createAccount(db, "admin", "password123", "admin");
});

describe("password", () => {
  it("round-trips and rejects wrong password", async () => {
    const h = await hashPassword("secret-pass");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("secret-pass", h)).toBe(true);
    expect(await verifyPassword("other-pass", h)).toBe(false);
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });
});

describe("validation", () => {
  it("login id rules", () => {
    expect(validateLoginId("ab")).not.toBeNull();
    expect(validateLoginId("a".repeat(21))).not.toBeNull();
    expect(validateLoginId("Admin")).not.toBeNull();
    expect(validateLoginId("a-b")).not.toBeNull();
    expect(validateLoginId("a_b9")).toBeNull();
  });
  it("password rules", () => {
    expect(validatePassword("short")).not.toBeNull();
    expect(validatePassword("a".repeat(73))).not.toBeNull();
    expect(validatePassword("a".repeat(8))).toBeNull();
  });
});

describe("createAccount", () => {
  it("rejects duplicate login id and rule violations", async () => {
    expect(await createAccount(db, "admin", "password123", "admin")).toEqual({ ok: false, error: "login_id_taken" });
    expect(await createAccount(db, "Bad Id", "password123", "admin")).toEqual({ ok: false, error: "invalid_login_id" });
    expect(await createAccount(db, "okid", "short", "admin")).toEqual({ ok: false, error: "invalid_password" });
  });
  it("stores only a hash", async () => {
    const row = db.prepare(`SELECT password_hash FROM accounts WHERE login_id='admin'`).get() as { password_hash: string };
    expect(row.password_hash).not.toContain("password123");
  });
});

describe("auth API", () => {
  it("logs in and returns account via /auth/me", async () => {
    const res = await post("/auth/login", { loginId: "admin", password: "password123" });
    expect(res.statusCode).toBe(200);
    const body = res.json() as LoginResponse;
    expect(body.account).toMatchObject({ loginId: "admin", role: "admin" });
    const m = await me(body.token);
    expect(m.statusCode).toBe(200);
    expect(m.json().account.loginId).toBe("admin");
    // DB 에는 토큰 원문이 없다.
    const rows = db.prepare(`SELECT token_hash FROM sessions`).all() as { token_hash: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).not.toBe(body.token);
  });

  it("returns the same 401 for wrong password and unknown id", async () => {
    for (const payload of [
      { loginId: "admin", password: "wrongpass1" },
      { loginId: "nobody", password: "password123" },
      {},
    ]) {
      const res = await post("/auth/login", payload);
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: "invalid_credentials" });
    }
  });

  it("invalidates the first token after a second login", async () => {
    const a = await loginAdmin();
    const b = await loginAdmin();
    expect((await me(a.token)).statusCode).toBe(401);
    expect((await me(a.token)).json()).toEqual({ error: "session_invalid" });
    expect((await me(b.token)).statusCode).toBe(200);
    expect((db.prepare(`SELECT COUNT(*) AS n FROM sessions`).get() as { n: number }).n).toBe(1);
  });

  it("logout deletes the session and is 204 even when invalid", async () => {
    const a = await loginAdmin();
    const out = await app.inject({ method: "POST", url: "/auth/logout", headers: { authorization: `Bearer ${a.token}` } });
    expect(out.statusCode).toBe(204);
    expect((await me(a.token)).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/auth/logout" })).statusCode).toBe(204);
    expect((await app.inject({ method: "POST", url: "/auth/logout", headers: { authorization: "Bearer nope" } })).statusCode).toBe(204);
  });

  it("/auth/me without token is 401", async () => {
    expect((await app.inject({ method: "GET", url: "/auth/me" })).statusCode).toBe(401);
  });
});
