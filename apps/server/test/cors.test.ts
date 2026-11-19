import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { resolveCorsOrigin } from "../src/config.js";
import { openDb, runMigrations } from "../src/db/index.js";

function make(corsOrigin?: string | null) {
  const db = openDb(":memory:");
  runMigrations(db);
  return buildApp(db, corsOrigin === undefined ? {} : { corsOrigin });
}

describe("resolveCorsOrigin", () => {
  it("개발 기본은 *", () => expect(resolveCorsOrigin({})).toBe("*"));
  it("CORS_ORIGIN 이 있으면 그 값", () => expect(resolveCorsOrigin({ NODE_ENV: "production", CORS_ORIGIN: "https://a.example" })).toBe("https://a.example"));
  it("production 이고 CORS_ORIGIN 이 없으면 null", () => expect(resolveCorsOrigin({ NODE_ENV: "production" })).toBeNull());
  it("빈 CORS_ORIGIN 은 없는 것으로 본다", () => expect(resolveCorsOrigin({ NODE_ENV: "production", CORS_ORIGIN: " " })).toBeNull());
});

describe("CORS 헤더", () => {
  it("기본은 *", async () => {
    const res = await make().inject({ method: "GET", url: "/health" });
    expect(res.headers["access-control-allow-origin"]).toBe("*");
  });
  it("지정한 출처만 허용", async () => {
    const res = await make("https://a.example").inject({ method: "GET", url: "/health" });
    expect(res.headers["access-control-allow-origin"]).toBe("https://a.example");
  });
  it("null 이면 헤더를 보내지 않는다", async () => {
    const res = await make(null).inject({ method: "GET", url: "/health" });
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
