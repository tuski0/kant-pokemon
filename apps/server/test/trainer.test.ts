import { beforeEach, describe, expect, it } from "vitest";
import type { LoginResponse, TrainerResponse } from "@kant/shared";
import { TRAINERS } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";

let app: ReturnType<typeof buildApp>;
let token: string;
const auth = () => ({ authorization: `Bearer ${token}` });

beforeEach(async () => {
  const db = openDb(":memory:");
  runMigrations(db);
  app = buildApp(db, {});
  await createAccount(db, "alice", "password123", "player");
  token = ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse).token;
});

describe("/trainer", () => {
  it("처음엔 null 이고 선택지는 8명", async () => {
    const r = await app.inject({ method: "GET", url: "/trainer", headers: auth() });
    expect(r.statusCode).toBe(200);
    const b = r.json() as TrainerResponse;
    expect(b.trainer).toBeNull();
    expect(b.options).toHaveLength(8);
    expect(b.options.map((o) => o.id)).toEqual(TRAINERS.map((t) => t.id));
  });
  it("저장하면 GET 이 값을 돌려주고, 두 번째 저장은 409", async () => {
    const put = await app.inject({ method: "PUT", url: "/trainer", headers: auth(), payload: { trainer: "bw-girl" } });
    expect(put.statusCode).toBe(200);
    expect(((await app.inject({ method: "GET", url: "/trainer", headers: auth() })).json() as TrainerResponse).trainer).toBe("bw-girl");
    const again = await app.inject({ method: "PUT", url: "/trainer", headers: auth(), payload: { trainer: "ethan" } });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toEqual({ error: "trainer_already_set" });
    expect(((await app.inject({ method: "GET", url: "/trainer", headers: auth() })).json() as TrainerResponse).trainer).toBe("bw-girl");
  });
  it("목록에 없는 id 는 400", async () => {
    for (const trainer of ["nobody", "", 5, null]) {
      expect((await app.inject({ method: "PUT", url: "/trainer", headers: auth(), payload: { trainer } })).statusCode).toBe(400);
    }
  });
  it("인증이 없으면 401", async () => {
    expect((await app.inject({ method: "GET", url: "/trainer" })).statusCode).toBe(401);
  });
});

describe("/trainer/name", () => {
  const put = (t: string, name: unknown) => app.inject({ method: "PUT", url: "/trainer/name", headers: { authorization: `Bearer ${t}` }, payload: { name } });
  const getName = async (t: string) =>
    (await app.inject({ method: "GET", url: "/trainer/name", headers: { authorization: `Bearer ${t}` } })).json() as { name: string | null };
  const check = async (name: string, t = token) =>
    (await app.inject({ method: "GET", url: `/trainer/name/check?name=${encodeURIComponent(name)}`, headers: { authorization: `Bearer ${t}` } })).json();
  let dbRef: ReturnType<typeof openDb>;
  let token2: string;
  beforeEach(async () => {
    // beforeEach(바깥)에서 만든 app 의 DB 에 두 번째 계정을 더한다.
    const db = openDb(":memory:");
    runMigrations(db);
    app = buildApp(db, {});
    dbRef = db;
    await createAccount(db, "alice", "password123", "player");
    await createAccount(db, "bob", "password123", "player");
    const login = async (id: string) =>
      ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: id, password: "password123" } })).json() as LoginResponse).token;
    token = await login("alice");
    token2 = await login("bob");
  });

  it("처음엔 null, 저장하면 GET 이 돌려주고, 두 번째 PUT 은 409 name_already_set", async () => {
    expect(await getName(token)).toEqual({ name: null });
    const r = await put(token, "  레드7  ");
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ name: "레드7" });
    expect(await getName(token)).toEqual({ name: "레드7" });
    const again = await put(token, "다른이름");
    expect(again.statusCode).toBe(409);
    expect(again.json()).toEqual({ error: "name_already_set" });
    expect(await getName(token)).toEqual({ name: "레드7" });
  });

  it("규칙 위반은 400 invalid_name", async () => {
    for (const n of ["", "가나다라마바", "abcdefgh", "ㄱㄴ", "a b", "a!", 5, null]) {
      const r = await put(token, n);
      expect(r.statusCode).toBe(400);
      expect(r.json()).toEqual({ error: "invalid_name" });
    }
    expect(await getName(token)).toEqual({ name: null });
  });

  it("다른 계정이 쓰는 이름(대소문자만 달라도)은 409 name_taken", async () => {
    expect((await put(token, "Ash")).statusCode).toBe(200);
    for (const n of ["Ash", "ash", "ASH"]) {
      const r = await put(token2, n);
      expect(r.statusCode).toBe(409);
      expect(r.json()).toEqual({ error: "name_taken" });
    }
    expect(await getName(token2)).toEqual({ name: null });
    expect((await put(token2, "Ash2")).statusCode).toBe(200);
  });

  it("같은 이름을 동시에 보내면 하나만 성공한다", async () => {
    const [a, b] = await Promise.all([put(token, "Gary"), put(token2, "gary")]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
  });

  it("check API", async () => {
    expect(await check("Ash")).toEqual({ ok: true });
    expect(await check("a b")).toEqual({ ok: false, reason: "invalid_name" });
    expect(await check("")).toEqual({ ok: false, reason: "invalid_name" });
    await put(token2, "Ash");
    expect(await check("ash")).toEqual({ ok: false, reason: "name_taken" });
    expect(await check("ash", token2)).toEqual({ ok: true }); // 내 이름
  });

  it("인증이 없으면 401", async () => {
    expect((await app.inject({ method: "GET", url: "/trainer/name" })).statusCode).toBe(401);
    expect((await app.inject({ method: "PUT", url: "/trainer/name", payload: { name: "a" } })).statusCode).toBe(401);
    expect(dbRef).toBeDefined();
  });
});
