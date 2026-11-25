import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LoginResponse } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";

let app: BuiltApp;
let dir: string;
afterEach(async () => {
  await app.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("필드 아이템볼 폐지(2026-11-24)", () => {
  it("후보 칸 파일이 있어도 볼을 놓지 않고, 설치된 앱이 묻는 목록은 항상 비어 있으며, 줍기 길은 없다", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-balls-"));
    fs.writeFileSync(path.join(dir, "world.json"), JSON.stringify({ collision: ["...."], maps: [], doors: [] }));
    // 예전 지도 내보내기가 만든 후보 칸 파일: 이제 서버가 읽지 않는다
    fs.writeFileSync(path.join(dir, "itemball-spots.json"), JSON.stringify([[0, 0], [1, 0], [2, 0]]));
    const db = openDb(":memory:");
    runMigrations(db);
    app = buildApp(db, { wsAuthTimeoutMs: 1000, wsPingIntervalMs: 60_000, fieldDir: dir });
    await createAccount(db, "alice", "password123", "player", 0);
    await app.ready();
    const lr = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse;
    const auth = { authorization: `Bearer ${lr.token}` };

    const list = await app.inject({ method: "GET", url: "/itemballs", headers: auth });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual({ balls: [] });

    const pick = await app.inject({ method: "POST", url: "/itemballs/pickup", headers: auth, payload: { id: "x" } });
    expect(pick.statusCode).toBe(404);
  });
});
