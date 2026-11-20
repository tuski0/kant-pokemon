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
  it("처음엔 null 이고 선택지는 9명", async () => {
    const r = await app.inject({ method: "GET", url: "/trainer", headers: auth() });
    expect(r.statusCode).toBe(200);
    const b = r.json() as TrainerResponse;
    expect(b.trainer).toBeNull();
    expect(b.options).toHaveLength(9);
    expect(b.options.map((o) => o.id)).toEqual(TRAINERS.map((t) => t.id));
  });
  it("저장하면 GET 이 값을 돌려주고, 두 번째 저장은 409", async () => {
    const put = await app.inject({ method: "PUT", url: "/trainer", headers: auth(), payload: { trainer: "bw-girl" } });
    expect(put.statusCode).toBe(200);
    expect(((await app.inject({ method: "GET", url: "/trainer", headers: auth() })).json() as TrainerResponse).trainer).toBe("bw-girl");
    const again = await app.inject({ method: "PUT", url: "/trainer", headers: auth(), payload: { trainer: "red" } });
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
