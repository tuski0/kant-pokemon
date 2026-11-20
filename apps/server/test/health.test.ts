import { expect, it } from "vitest";
import type { HealthResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { openDb, runMigrations } from "../src/db/index.js";

const db = openDb(":memory:");
runMigrations(db);
const app = buildApp(db);


it("GET /health reports ok with DB reachable", async () => {
  const res = await app.inject({ method: "GET", url: "/health" });
  expect(res.statusCode).toBe(200);
  const body = res.json() as HealthResponse;
  expect(body.status).toBe("ok");
  expect(body.db).toEqual({ ok: true, schemaVersion: 14 });
});

it("runMigrations is idempotent", () => {
  expect(runMigrations(db)).toEqual([]);
});
