import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { openDb, runMigrations } from "../src/db/index.js";

const mk = (fieldDir: string | null) => {
  const db = openDb(":memory:");
  runMigrations(db);
  return buildApp(db, { fieldDir });
};

describe("/field", () => {
  it("허용한 파일을 인증 없이 내려준다", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-field-"));
    fs.writeFileSync(path.join(dir, "world.json"), '{"w":1}');
    fs.writeFileSync(path.join(dir, "hero-lucas-walk.png"), Buffer.from([1, 2, 3]));
    const app = mk(dir);
    const j = await app.inject({ method: "GET", url: "/field/world.json" });
    expect(j.statusCode).toBe(200);
    expect(j.headers["content-type"]).toBe("application/json");
    expect(j.headers["access-control-allow-origin"]).toBe("*"); // 운영은 전체 CORS 가 꺼져 있어도 필드 파일은 웹뷰가 받아야 한다
    expect(j.json()).toEqual({ w: 1 });
    const p = await app.inject({ method: "GET", url: "/field/hero-lucas-walk.png" });
    expect(p.statusCode).toBe(200);
    expect(p.headers["content-type"]).toBe("image/png");
    expect(p.rawPayload.length).toBe(3);
  });
  it("35번도로 전용 트레이너 시트를 서빙하고 등록되지 않은 NPC 파일은 차단한다", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-field-r35-"));
    for (const id of ["fisherman", "bugcatcher", "unknown"]) fs.writeFileSync(path.join(dir, `npc-${id}.png`), Buffer.from([1, 2, 3]));
    const app = mk(dir);
    try {
      for (const id of ["fisherman", "bugcatcher"]) {
        const r = await app.inject({ method: "GET", url: `/field/npc-${id}.png` });
        expect(r.statusCode).toBe(200);
        expect(r.headers["content-type"]).toBe("image/png");
        expect(r.rawPayload).toEqual(Buffer.from([1, 2, 3]));
      }
      expect((await app.inject({ method: "GET", url: "/field/npc-unknown.png" })).statusCode).toBe(404);
    } finally {
      await app.close();
      fs.rmSync(dir, { recursive: true });
    }
  });

  it("ETag 를 붙이고, 같은 ETag 로 다시 물으면 본문 없이 304, 파일이 바뀌면 새로 내려준다", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-field-"));
    const f = path.join(dir, "world-base-0-0.png");
    fs.writeFileSync(f, Buffer.from([1, 2, 3]));
    const app = mk(dir);
    const a = await app.inject({ method: "GET", url: "/field/world-base-0-0.png" });
    expect(a.statusCode).toBe(200);
    const etag = a.headers["etag"] as string;
    expect(etag).toMatch(/^W\/"/);
    const b = await app.inject({ method: "GET", url: "/field/world-base-0-0.png", headers: { "if-none-match": etag } });
    expect(b.statusCode).toBe(304);
    expect(b.rawPayload.length).toBe(0);
    expect(b.headers["access-control-allow-origin"]).toBe("*");
    fs.writeFileSync(f, Buffer.from([1, 2, 3, 4]));
    const c = await app.inject({ method: "GET", url: "/field/world-base-0-0.png", headers: { "if-none-match": etag } });
    expect(c.statusCode).toBe(200);
    expect(c.rawPayload.length).toBe(4);
  });
  it("타운맵용 축소 지도(world-mini.png)도 내려준다", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-field-"));
    fs.writeFileSync(path.join(dir, "world-mini.png"), Buffer.from([9, 8]));
    const r = await mk(dir).inject({ method: "GET", url: "/field/world-mini.png" });
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
  });
  it("타운맵 구간 그림(map-<지도 id>.png)을 내려주고 이상한 이름은 막는다", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-field-"));
    fs.writeFileSync(path.join(dir, "map-jh-3.png"), Buffer.from([1, 2]));
    fs.writeFileSync(path.join(dir, "map-.png"), "x");
    fs.writeFileSync(path.join(dir, "map-A.png"), "x");
    const app = mk(dir);
    const r = await app.inject({ method: "GET", url: "/field/map-jh-3.png" });
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
    for (const u of ["/field/map-.png", "/field/map-A.png", "/field/map-jh-4.png", "/field/map-jh-3.png.bak", "/field/map-..%2Fworld.png"]) {
      expect((await app.inject({ method: "GET", url: u })).statusCode, u).toBe(404);
    }
  });
  it("타운맵 지역 지도 그림(region-<지역>.png)을 내려주고 이상한 이름은 막는다", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-field-"));
    fs.writeFileSync(path.join(dir, "region-yd.png"), Buffer.from([1, 2]));
    const app = mk(dir);
    const r = await app.inject({ method: "GET", url: "/field/region-yd.png" });
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
    for (const u of ["/field/region-.png", "/field/region-YD.png", "/field/region-yd.png.bak", "/field/region-tc.png"]) {
      expect((await app.inject({ method: "GET", url: u })).statusCode, u).toBe(404);
    }
  });
  it("풀베기 나무 그림(tree-cut.png)도 내려준다", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-field-"));
    fs.writeFileSync(path.join(dir, "tree-cut.png"), Buffer.from([7]));
    const r = await mk(dir).inject({ method: "GET", url: "/field/tree-cut.png" });
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
  });
  it("이동 판정과 상호작용에 필요한 필드 장애물 그림을 모두 내려준다", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-field-"));
    const names = ["tree-cut.png", "rock-smash.png", "boulder.png", "berry-tree.png", "pickup.png", "bridge-deck.png"];
    const app = mk(dir);
    try {
      for (const name of names) fs.writeFileSync(path.join(dir, name), Buffer.from([7]));
      for (const name of names) {
        const response = await app.inject({ method: "GET", url: `/field/${name}` });
        expect(response.statusCode, name).toBe(200);
        expect(response.headers["content-type"], name).toBe("image/png");
      }
    } finally {
      await app.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it("목록에 없는 이름·경로 탈출·없는 파일은 404", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kant-field-"));
    fs.writeFileSync(path.join(dir, "world.json"), "{}");
    fs.writeFileSync(path.join(dir, "secret.txt"), "x");
    const app = mk(dir);
    for (const u of ["/field/secret.txt", "/field/..%2Fworld.json", "/field/hero-lucas-run.png", "/field/hero-nobody-walk.png", "/field/hero-walk.png", "/field/world.json.bak", "/field/%2e%2e%2fsecret.txt"]) {
      expect((await app.inject({ method: "GET", url: u })).statusCode, u).toBe(404);
    }
  });
  it("폴더가 설정되지 않으면 404", async () => {
    expect((await mk(null).inject({ method: "GET", url: "/field/world.json" })).statusCode).toBe(404);
  });
});
