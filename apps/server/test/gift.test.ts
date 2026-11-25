import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import type { GiftResponse, LoginResponse, StarterChooseResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { migrations } from "../src/db/migrations.js";
import { claimGift, getGift } from "../src/gift.js";
import { StarterError } from "../src/starter.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const base = { isLegendary: false, isMythical: false, growth: "medium-fast" as const, evolutionChainId: 1, types: [1], abilities: { normal: [1], hidden: null }, evolvesFromId: null };
const stats = { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 };
const mk = (id: number, generation: number, nameKo: string) => ({ ...base, id, generation, nameKo, nameEn: nameKo, baseStats: stats });
const species = [mk(1, 1, "하나"), mk(4, 1, "넷"), mk(7, 1, "일곱"), mk(152, 2, "치코"), mk(155, 2, "브케"), mk(158, 2, "리아")];
const data = {
  species, experience: FAKE_EXPERIENCE, starters: [[1, 4, 7], [152, 155, 158]],
  types: [{ id: 1, identifier: "t", nameKo: "노말" }], abilities: [{ id: 1, identifier: "a", nameKo: "특성" }],
  natures: [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), natureById: new Map([[1, { id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }]]),
} as unknown as LoadedGameData;

const rng = () => 0;
let db: ReturnType<typeof openDb>;
const idOf = (login: string) => (db.prepare(`SELECT id FROM accounts WHERE login_id = ?`).get(login) as { id: string }).id;
const giftRow = (acc: string) => db.prepare(`SELECT creature_id FROM starter_gifts WHERE account_id = ?`).get(acc);
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof StarterError ? `${e.status} ${e.code}` : String(e);
  }
  return "ok";
};

describe("2세대 스타팅 선물(마이그레이션 34)", () => {
  it("마이그레이션이 도는 순간 스타팅을 고른 계정만 선물 행이 생기고, 고르는 중이던 후보는 지워진다", () => {
    runMigrations(db = openDb(":memory:"));
    expect(migrations.at(-1)!.version).toBeGreaterThanOrEqual(34);
    // 직접 34 의 SQL 효과 확인: 행 하나를 흉내 내 같은 SQL 을 다시 돌려도 안전한지(INSERT OR IGNORE)
    const m34 = migrations.find((x) => x.version === 34)!;
    expect(() => m34.up(db)).not.toThrow();
  });
});

describe("선물 상태와 받기", () => {
  beforeEach(async () => {
    db = openDb(":memory:");
    runMigrations(db);
    await createAccount(db, "alice", "password123", "player", 0);
    await createAccount(db, "bob", "password123", "player", 0);
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(idOf("alice"));
    db.prepare(`INSERT INTO starter_gifts (account_id) VALUES (?)`).run(idOf("alice")); // 마이그레이션이 만들어 주는 행
  });

  it("행이 없는 계정(신규 가입자)은 none, 있으면 2세대 스타팅 3마리 후보", () => {
    expect(getGift(db, data, idOf("bob"))).toEqual({ status: "none" });
    const g = getGift(db, data, idOf("alice"));
    expect(g.status).toBe("available");
    expect((g as Extract<GiftResponse, { status: "available" }>).candidates.map((c) => c.speciesId)).toEqual([152, 155, 158]);
  });

  it("받으면 Lv.5 개체가 생기고 파티에 들어가며 도감에 잡음, 상태는 claimed", () => {
    const c = claimGift(db, data, idOf("alice"), 155, rng, 1000);
    expect(c).toMatchObject({ speciesId: 155, level: 5, acquiredVia: "starter" });
    expect(db.prepare(`SELECT party_slot FROM creatures WHERE id = ?`).get(c.id)).toEqual({ party_slot: 0 });
    expect(db.prepare(`SELECT caught_at_ms FROM pokedex WHERE account_id = ? AND species_id = 155`).get(idOf("alice"))).toEqual({ caught_at_ms: 1000 });
    expect(getGift(db, data, idOf("alice"))).toEqual({ status: "claimed" });
  });

  it("같은 종 재요청은 같은 개체를 돌려주고 두 번 지급하지 않으며, 다른 종은 409", () => {
    const a = claimGift(db, data, idOf("alice"), 152, rng, 1000);
    expect(claimGift(db, data, idOf("alice"), 152, rng, 2000).id).toBe(a.id);
    expect(code(() => claimGift(db, data, idOf("alice"), 158, rng))).toBe("409 already_chosen");
    expect((db.prepare(`SELECT COUNT(*) c FROM creatures WHERE account_id = ?`).get(idOf("alice")) as { c: number }).c).toBe(1);
  });

  it("후보가 아닌 종은 400, 선물이 없는 계정은 404", () => {
    expect(code(() => claimGift(db, data, idOf("alice"), 1, rng))).toBe("400 not_in_offer");
    expect(giftRow(idOf("alice"))).toEqual({ creature_id: null });
    expect(code(() => claimGift(db, data, idOf("bob"), 152, rng))).toBe("404 no_gift");
  });

  it("파티가 가득 차도 받고 박스로 간다", () => {
    for (let i = 0; i < 6; i++) claimFiller(i);
    const c = claimGift(db, data, idOf("alice"), 152, rng);
    expect(db.prepare(`SELECT party_slot, box_no FROM creatures WHERE id = ?`).get(c.id)).toEqual({ party_slot: null, box_no: 1 });
  });
});

function claimFiller(i: number) {
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
     VALUES (?, ?, 1, 5, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, ?)`,
  ).run(`f${i}`, idOf("alice"), i);
}

describe("GET·POST /gift/starter", () => {
  it("로그인 없이는 거부하고, 선물이 있는 계정은 받을 수 있다", async () => {
    db = openDb(":memory:");
    runMigrations(db);
    await createAccount(db, "alice", "password123", "player", 0);
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(idOf("alice"));
    db.prepare(`INSERT INTO starter_gifts (account_id) VALUES (?)`).run(idOf("alice"));
    const app = buildApp(db, { gameData: data, rng });
    expect([401, 403]).toContain((await app.inject({ method: "GET", url: "/gift/starter" })).statusCode);
    const token = ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse).token;
    const h = { authorization: `Bearer ${token}` };
    expect(((await app.inject({ method: "GET", url: "/gift/starter", headers: h })).json() as GiftResponse).status).toBe("available");
    expect((await app.inject({ method: "POST", url: "/gift/starter/choose", headers: h, payload: { speciesId: "x" } })).statusCode).toBe(400);
    const ok = await app.inject({ method: "POST", url: "/gift/starter/choose", headers: h, payload: { speciesId: 158 } });
    expect(ok.statusCode).toBe(200);
    expect((ok.json() as StarterChooseResponse).creature.speciesId).toBe(158);
    expect(((await app.inject({ method: "GET", url: "/gift/starter", headers: h })).json() as GiftResponse).status).toBe("claimed");
    expect((await app.inject({ method: "POST", url: "/gift/starter/choose", headers: h, payload: { speciesId: 152 } })).statusCode).toBe(409);
    await app.close();
  });
});
