import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { openDb, runMigrations } from "../src/db/index.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-follow-"));
for (const sub of ["walk", "walk-shiny"]) fs.mkdirSync(path.join(dir, sub));
fs.writeFileSync(path.join(dir, "1.png"), "front");
fs.writeFileSync(path.join(dir, "walk", "25.png"), "walk25");
fs.writeFileSync(path.join(dir, "walk-shiny", "25.png"), "shiny25");
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const db = openDb(":memory:");
runMigrations(db);
const app = buildApp(db, { followDir: dir });

it("정면 그림 /sprites/follow/<번호>.png 는 그대로 나온다(대표·친구 창)", async () => {
  const r = await app.inject({ method: "GET", url: "/sprites/follow/1.png" });
  expect(r.statusCode).toBe(200);
  expect(r.body).toBe("front");
});

it("걷기 시트: walk·walk-shiny 가 나오고 CORS 가 열려 있다", async () => {
  const a = await app.inject({ method: "GET", url: "/sprites/follow/walk/25.png" });
  expect(a.statusCode).toBe(200);
  expect(a.body).toBe("walk25");
  expect(a.headers["access-control-allow-origin"]).toBe("*");
  const b = await app.inject({ method: "GET", url: "/sprites/follow/walk-shiny/25.png" });
  expect(b.body).toBe("shiny25");
});

it("범위 밖·없는 번호는 404(1~493 만)", async () => {
  for (const u of ["/sprites/follow/walk/494.png", "/sprites/follow/walk/0.png", "/sprites/follow/walk/26.png", "/sprites/follow/walk-shiny/494.png", "/sprites/follow/walk/x.png"]) {
    expect((await app.inject({ method: "GET", url: u })).statusCode, u).toBe(404);
  }
});
