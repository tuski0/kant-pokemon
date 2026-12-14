import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import type { LoginResponse, ShopResponse } from "@kant/shared";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { claimDevroomCertificate, dexComplete } from "../src/devroom.js";
import { markCaught } from "../src/dex.js";
import { getShop } from "../src/shop.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

// 세대마다 종 둘(1~5세대) + 1세대 환상 하나 + 아직 안 열린 6세대 하나
const base = { isLegendary: false, growth: "medium-fast" as const, types: [1], abilities: { normal: [1], hidden: null }, baseStats: { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 } };
const species = [
  ...[1, 2, 3, 4, 5].flatMap((g) => [0, 1].map((k) => ({ ...base, id: g * 10 + k, nameKo: `종${g}${k}`, nameEn: `s${g}${k}`, generation: g, isMythical: false, evolvesFromId: null, evolutionChainId: g * 10 + k }))),
  { ...base, id: 99, nameKo: "환상", nameEn: "myth", generation: 1, isMythical: true, evolvesFromId: null, evolutionChainId: 99 },
  { ...base, id: 100, nameKo: "육세대", nameEn: "g6", generation: 6, isMythical: false, evolvesFromId: null, evolutionChainId: 100 },
];
const data = { species, experience: FAKE_EXPERIENCE, speciesById: new Map(species.map((s) => [s.id, s])) } as unknown as LoadedGameData;
const dexIds = [10, 11, 20, 21, 30, 31, 40, 41, 50, 51];

let db: ReturnType<typeof openDb>;
let alice: string;
beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  alice = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});
const caughtAll = (skip?: number) => dexIds.filter((i) => i !== skip).forEach((i) => markCaught(db, alice, i, 5));
const hasCert = () => !!db.prepare(`SELECT 1 FROM player_items WHERE account_id = ? AND item = 'dex-certificate'`).get(alice);

describe("이스터에그 ③ 도감 완성 증서", () => {
  it("한 마리라도 빠지면 거절(not_complete)하고 아무것도 기록·지급하지 않는다. 환상 종·아직 안 열린 세대는 안 잡아도 된다", () => {
    caughtAll(51);
    expect(dexComplete(db, data, alice)).toBe(false);
    expect(() => claimDevroomCertificate(db, data, alice, 10)).toThrowError(expect.objectContaining({ status: 409, message: "not_complete" }));
    expect(hasCert()).toBe(false);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM devroom_certificates`).get()).toEqual({ n: 0 });
    markCaught(db, alice, 51, 6); // 환상(99)·6세대(100)는 못 잡았지만 완성이다
    expect(dexComplete(db, data, alice)).toBe(true);
  });

  it("완성하면 증서를 한 번 주고, 다시 요청해도 두 번 주지 않는다(already)", () => {
    caughtAll();
    expect(claimDevroomCertificate(db, data, alice, 100)).toEqual({ ok: true, already: false });
    expect(hasCert()).toBe(true);
    expect(claimDevroomCertificate(db, data, alice, 200)).toEqual({ ok: true, already: true });
    expect(db.prepare(`SELECT COUNT(*) AS n FROM player_items WHERE item = 'dex-certificate'`).get()).toEqual({ n: 1 });
    expect(db.prepare(`SELECT claimed_at_ms FROM devroom_certificates WHERE account_id = ?`).get(alice)).toEqual({ claimed_at_ms: 100 });
  });

  it("야생 전투 중에는 받을 수 없고(기록도 안 남음), 받은 뒤 상점 응답 bonusKeys 에 증서가 실린다(상점 목록에는 안 보인다)", () => {
    caughtAll();
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(alice);
    expect(() => claimDevroomCertificate(db, data, alice, 1)).toThrowError(expect.objectContaining({ status: 409, message: "battle_active" }));
    expect(hasCert()).toBe(false);
    db.prepare(`DELETE FROM wild_battles WHERE account_id = ?`).run(alice);
    expect(getShop(db, alice).bonusKeys).toEqual([]);
    claimDevroomCertificate(db, data, alice, 2);
    const shop = getShop(db, alice);
    expect(shop.bonusKeys).toEqual(["dex-certificate"]);
    expect(shop.items.some((i) => (i.id as string) === "dex-certificate")).toBe(false);
  });
});

describe("POST /devroom/certificate", () => {
  let app: BuiltApp;
  afterEach(async () => {
    await app.close();
  });
  it("로그인 필요(401), 미완성 409, 완성 뒤 지급·재요청 already", async () => {
    app = buildApp(db, { wsAuthTimeoutMs: 1000, wsPingIntervalMs: 60_000, gameData: data, moveData: { moves: [], learnsets: {}, typeChart: {}, baseExp: {}, moveById: new Map() } as never });
    await app.ready();
    expect((await app.inject({ method: "POST", url: "/devroom/certificate" })).statusCode).toBe(401);
    const t = (await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse;
    const post = () => app.inject({ method: "POST", url: "/devroom/certificate", headers: { authorization: `Bearer ${t.token}` }, payload: {} });
    const no = await post();
    expect(no.statusCode).toBe(409);
    expect(no.json()).toEqual({ error: "not_complete" });
    caughtAll();
    expect((await post()).json()).toEqual({ ok: true, already: false });
    expect((await post()).json()).toEqual({ ok: true, already: true });
    const shop = (await app.inject({ method: "GET", url: "/shop", headers: { authorization: `Bearer ${t.token}` } })).json() as ShopResponse;
    expect(shop.bonusKeys).toEqual(["dex-certificate"]);
  });
});
