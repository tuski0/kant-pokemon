import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { compareVersions } from "../src/updates.js";
import { openDb, runMigrations } from "../src/db/index.js";

const mk = (dir: string | null, base: string | null = null) => {
  const db = openDb(":memory:");
  runMigrations(db);
  return buildApp(db, { updatesDir: dir, updatesBaseUrl: base });
};
const setup = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-upd-"));
  fs.writeFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify({
      version: "0.1.10",
      notes: "새 기능",
      pub_date: "2026-11-20T00:00:00Z",
      platforms: { "windows-x86_64": { file: "kant-0.1.10-setup.exe", signature: "SIG" } },
    }),
  );
  fs.writeFileSync(path.join(dir, "kant-0.1.10-setup.exe"), Buffer.from([7, 8, 9]));
  fs.writeFileSync(path.join(dir, "secret.txt"), "x");
  return dir;
};

describe("버전 비교", () => {
  it("semver 숫자로 비교한다", () => {
    expect(compareVersions("0.1.10", "0.1.9")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "0.99.99")).toBeGreaterThan(0);
    expect(compareVersions("0.1.0", "0.1.0")).toBe(0);
    expect(compareVersions("0.1.0", "0.1.1")).toBeLessThan(0);
    expect(compareVersions("abc", "0.1.0")).toBeNull();
  });
});

describe("/updates", () => {
  it("새 버전이 있으면 200 과 필드를 준다", async () => {
    const app = mk(setup(), "https://example.test/");
    const r = await app.inject({ method: "GET", url: "/updates/windows/x86_64/0.1.9" });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({
      version: "0.1.10",
      notes: "새 기능",
      pub_date: "2026-11-20T00:00:00Z",
      url: "https://example.test/updates/files/kant-0.1.10-setup.exe",
      signature: "SIG",
    });
  });
  it("기준 주소가 없으면 요청 호스트로 만든다", async () => {
    const app = mk(setup());
    const r = await app.inject({ method: "GET", url: "/updates/windows/x86_64/0.1.0", headers: { host: "h.test:3001" } });
    expect(r.json().url).toBe("http://h.test:3001/updates/files/kant-0.1.10-setup.exe");
  });
  it("같거나 높은 버전·모르는 플랫폼·잘못된 버전·폴더 없음은 204", async () => {
    const app = mk(setup());
    for (const u of ["/updates/windows/x86_64/0.1.10", "/updates/windows/x86_64/0.2.0", "/updates/darwin/aarch64/0.1.0", "/updates/windows/x86_64/abc"]) {
      expect((await app.inject({ method: "GET", url: u })).statusCode, u).toBe(204);
    }
    expect((await mk(null).inject({ method: "GET", url: "/updates/windows/x86_64/0.1.0" })).statusCode).toBe(204);
  });
  it("파일을 내려준다", async () => {
    const app = mk(setup());
    const r = await app.inject({ method: "GET", url: "/updates/files/kant-0.1.10-setup.exe" });
    expect(r.statusCode).toBe(200);
    expect([...r.rawPayload]).toEqual([7, 8, 9]);
  });
  it("경로 조작·허용 안 된 파일·없는 파일은 404", async () => {
    const app = mk(setup());
    for (const u of [
      "/updates/files/..%2Fmanifest.json",
      "/updates/files/%2e%2e%2fsecret.txt",
      "/updates/files/..%5Csecret.txt",
      "/updates/files/secret.txt",
      "/updates/files/manifest.json",
      "/updates/files/nothing.exe",
      "/updates/files/..exe",
    ]) {
      expect((await app.inject({ method: "GET", url: u })).statusCode, u).toBe(404);
    }
  });
});
