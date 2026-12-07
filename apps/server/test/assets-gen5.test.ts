import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadGameData, loadMoveData, type LoadedGameData } from "@kant/gamedata";
import { SHOP_ITEMS } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { getDex } from "../src/dex.js";
import { cryptoRandomInt, getStarter } from "../src/starter.js";

// 5세대(#001~649) 열기 뒤: 도감·박스·가방·전투가 쓰는 그림 경로와 한국어 이름이 649번까지 모두 있는지 실제 data/generated 로 확인한다. 없으면 건너뜀.
const gen = fileURLToPath(new URL("../../../data/generated/", import.meta.url));
const has = existsSync(path.join(gen, "gamedata.json")) && existsSync(path.join(gen, "sprites-bw/649.png"));

describe.skipIf(!has)("5세대 649번까지 그림·이름·울음소리(실제 데이터)", () => {
  let data: LoadedGameData;
  let app: BuiltApp;
  beforeAll(async () => {
    data = loadGameData(path.join(gen, "gamedata.json"));
    app = buildApp(openDb(":memory:"), {
      gameData: data,
      moveData: loadMoveData(path.join(gen, "movedata.json")),
      spritesDir: path.join(gen, "sprites-bw"),
      iconsDir: path.join(gen, "icons"),
      audioDir: path.join(gen, "audio"),
    });
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it("종 649종 모두 한국어 이름(한글 포함)·타입·도감 설명이 있다", () => {
    for (let id = 1; id <= 649; id++) {
      const s = data.speciesById.get(id)!;
      expect(/[가-힣]/.test(s.nameKo), `#${id} ${s.nameEn}`).toBe(true);
      expect(s.types.length, `#${id}`).toBeGreaterThan(0);
      expect(s.dex?.flavor, `#${id} ${s.nameKo} 도감 설명`).toBeTruthy();
    }
  });

  it("도감은 #001~649 만(6세대 이후 없음), 맨 끝 칸은 649", () => {
    const db = openDb(":memory:");
    runMigrations(db);
    const d = getDex(db, data, "none");
    expect(d.total).toBe(649);
    expect(d.entries[0]!.id).toBe(1);
    expect(d.entries.at(-1)!.id).toBe(649);
  });

  it("그림·뒷모습·움직이는 그림·이로치·메뉴 아이콘·울음소리가 1~649 모두 200 으로 온다", async () => {
    const paths = (id: number) => [
      `/sprites/${id}.png`, `/sprites/back/${id}.png`, `/sprites/animated/${id}.gif`, `/sprites/animated/back/${id}.gif`,
      `/sprites/shiny/${id}.png`, `/sprites/icons/${id}.png`, `/audio/cries/${id}.ogg`,
    ];
    const bad: string[] = [];
    for (let id = 1; id <= 649; id++) {
      for (const p of paths(id)) {
        const r = await app.inject({ method: "GET", url: p });
        if (r.statusCode !== 200 || r.rawPayload.length === 0) bad.push(`${p} ${r.statusCode}`);
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  }, 120_000);

  it("상점 진화 물건 그림이 모두 있다", async () => {
    for (const it of SHOP_ITEMS) {
      if (it.cat !== "evo") continue;
      const r = await app.inject({ method: "GET", url: `/sprites/items/${it.id}.png` });
      expect(r.statusCode, it.id).toBe(200);
    }
  });

  it("스타팅은 1~5세대 15마리 중 서로 다른 3마리(후보 모두 649 이하)", async () => {
    const db = openDb(":memory:");
    runMigrations(db);
    await createAccount(db, "alice", "password123", "player", 0);
    const id = (db.prepare(`SELECT id FROM accounts WHERE login_id='alice'`).get() as { id: string }).id;
    const pool = new Set(data.starters.flat());
    expect(pool.size).toBe(15);
    const seen = new Set<number>();
    for (let i = 0; i < 30; i++) {
      db.prepare(`DELETE FROM starter_offers`).run();
      const o = getStarter(db, data, id, cryptoRandomInt);
      if (o.status !== "choosing") throw new Error("no offer");
      const ids = o.candidates.map((c) => c.speciesId);
      expect(new Set(ids).size).toBe(3);
      for (const s of ids) {
        expect(pool.has(s)).toBe(true);
        expect(data.speciesById.get(s)!.nameKo).toBeTruthy();
        seen.add(s);
      }
    }
    expect([...seen].some((s) => s > 251)).toBe(true); // 3~5세대 스타팅도 나온다
  });
});
