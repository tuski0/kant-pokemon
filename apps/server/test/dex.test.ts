import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import type { DexResponse, LoginResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { migrations } from "../src/db/migrations.js";
import { getDex, markCaught, markSeen } from "../src/dex.js";
import { evolveCreature } from "../src/evolution.js";
import { insertCreature } from "../src/starter.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const base = { generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const, evolutionChainId: 1, types: [1], abilities: { normal: [1], hidden: null } };
const stats = { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 };
const species = [
  { ...base, id: 1, nameKo: "하나", nameEn: "a", evolvesFromId: null, baseStats: stats, dex: { genus: "씨앗포켓몬", heightDm: 7, weightHg: 69, flavor: "하나의 설명" } },
  { ...base, id: 2, nameKo: "둘", nameEn: "b", evolvesFromId: 1, baseStats: stats, dex: { genus: "둘포켓몬", heightDm: 10, weightHg: 130, flavor: "둘의 설명" } },
  { ...base, id: 3, nameKo: "셋", nameEn: "c", evolvesFromId: null, baseStats: stats }, // 도감 정보가 없는 오래된 데이터
  { ...base, id: 4, nameKo: "넷", nameEn: "d", generation: 6, evolvesFromId: null, baseStats: stats }, // 아직 열리지 않은 세대(6세대 이후)
];
const data = {
  species, experience: FAKE_EXPERIENCE, types: [{ id: 1, identifier: "t", nameKo: "노말" }], abilities: [{ id: 1, identifier: "a", nameKo: "특성" }],
  natures: [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), natureById: new Map([[1, { id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }]]),
} as unknown as LoadedGameData;
const moves = { evolutions: { "1": [{ to: 2, kind: "level", minLevel: 16, item: null }] } } as unknown as LoadedMoveData;

let db: ReturnType<typeof openDb>;
let alice: string;
let bob: string;
const idOf = (login: string) => (db.prepare(`SELECT id FROM accounts WHERE login_id = ?`).get(login) as { id: string }).id;
const status = (acc: string, id: number) => getDex(db, data, acc).entries.find((e) => e.id === id)!.status;
const rng = () => 0;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  await createAccount(db, "bob", "password123", "player", 0);
  alice = idOf("alice");
  bob = idOf("bob");
});

describe("도감 기록 규칙", () => {
  it("처음에는 모두 못 본 것이고, 열린 세대(5세대까지) 종만 목록에 있다", () => {
    const d = getDex(db, data, alice);
    expect(d).toMatchObject({ total: 3, seen: 0, caught: 0 });
    expect(d.entries.map((e) => [e.id, e.status])).toEqual([[1, "unseen"], [2, "unseen"], [3, "unseen"]]);
    expect(d.entries[0]).toEqual({ id: 1, status: "unseen" }); // 못 본 종은 이름·정보를 보내지 않는다
  });

  it("본 것은 이름·타입만, 잡은 것은 분류·키·몸무게·설명까지 보낸다", () => {
    markSeen(db, alice, 1, 10);
    const seen = getDex(db, data, alice).entries[0]!;
    expect(seen).toEqual({ id: 1, status: "seen", nameKo: "하나", types: [{ id: 1, nameKo: "노말" }] });
    markCaught(db, alice, 1, 20);
    expect(getDex(db, data, alice).entries[0]).toMatchObject({ status: "caught", genus: "씨앗포켓몬", heightDm: 7, weightHg: 69, flavor: "하나의 설명" });
    expect(getDex(db, data, alice)).toMatchObject({ seen: 1, caught: 1 });
  });

  it("잡음은 봄도 기록하고, 이미 잡은 종을 다시 봐도 잡음이 내려가지 않는다. 시각도 처음 값을 유지한다", () => {
    markCaught(db, alice, 2, 100);
    markSeen(db, alice, 2, 200);
    markCaught(db, alice, 2, 300);
    expect(status(alice, 2)).toBe("caught");
    expect(db.prepare(`SELECT seen_at_ms, caught_at_ms FROM pokedex WHERE account_id = ? AND species_id = 2`).get(alice)).toEqual({ seen_at_ms: 100, caught_at_ms: 100 });
  });

  it("본 뒤에 잡으면 잡음으로 오르고, 본 시각은 유지된다", () => {
    markSeen(db, alice, 1, 100);
    markCaught(db, alice, 1, 300);
    expect(db.prepare(`SELECT seen_at_ms, caught_at_ms FROM pokedex WHERE account_id = ? AND species_id = 1`).get(alice)).toEqual({ seen_at_ms: 100, caught_at_ms: 300 });
  });

  it("다른 계정의 기록과 섞이지 않는다", () => {
    markCaught(db, alice, 1);
    markSeen(db, bob, 3);
    expect(status(alice, 1)).toBe("caught");
    expect(status(alice, 3)).toBe("unseen");
    expect(status(bob, 1)).toBe("unseen");
    expect(status(bob, 3)).toBe("seen");
  });

  it("스타팅·상자·포획(insertCreature)으로 얻으면 잡은 것이다", () => {
    for (const via of ["starter", "box", "wild"] as const) {
      const sp = via === "starter" ? 1 : via === "box" ? 2 : 3;
      insertCreature(db, data, alice, sp, via, rng, 1000, 5);
      expect(status(alice, sp)).toBe("caught");
    }
  });

  it("진화하면 진화한 뒤의 종이 잡은 것이 된다(이전 종 기록은 그대로)", () => {
    insertCreature(db, data, alice, 1, "starter", rng, 1000, 20);
    const cid = (db.prepare(`SELECT id FROM creatures WHERE account_id = ?`).get(alice) as { id: string }).id;
    expect(status(alice, 2)).toBe("unseen");
    evolveCreature(db, data, moves, alice, cid, 2);
    expect(status(alice, 1)).toBe("caught");
    expect(status(alice, 2)).toBe("caught");
  });

  it("오래된 데이터(도감 정보 없음)여도 잡은 종은 빈 값으로 나온다", () => {
    markCaught(db, alice, 3);
    expect(getDex(db, data, alice).entries[2]).toMatchObject({ status: "caught", genus: "", flavor: "", heightDm: 0 });
  });
});

describe("마이그레이션 27: 기존 계정 채우기", () => {
  it("가진 포켓몬의 종을 본 것이자 잡은 것으로 한 번 채우고, 다시 실행해도 안전하다", () => {
    const old = openDb(":memory:");
    runMigrations(old, migrations.filter((m) => m.version <= 26));
    const ins = old.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES (?, ?, 'x', 'player', 0)`);
    ins.run("a1", "a1");
    ins.run("a2", "a2");
    const cr = old.prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms)
       VALUES (?, ?, ?, 5, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', ?)`,
    );
    cr.run("c1", "a1", 7, 500);
    cr.run("c2", "a1", 7, 300); // 같은 종 두 마리는 한 칸, 가장 이른 시각
    cr.run("c3", "a1", 9, 400);
    cr.run("c4", "a2", 7, 800);
    expect(runMigrations(old)).toEqual([27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]);
    const rows = old.prepare(`SELECT account_id, species_id, seen_at_ms, caught_at_ms FROM pokedex ORDER BY account_id, species_id`).all();
    expect(rows).toEqual([
      { account_id: "a1", species_id: 7, seen_at_ms: 300, caught_at_ms: 300 },
      { account_id: "a1", species_id: 9, seen_at_ms: 400, caught_at_ms: 400 },
      { account_id: "a2", species_id: 7, seen_at_ms: 800, caught_at_ms: 800 },
    ]);
    expect(runMigrations(old)).toEqual([]);
  });
});

describe("GET /pokedex 라우트", () => {
  const moveData = { moves: [], learnsets: {}, typeChart: {}, baseExp: {}, moveById: new Map() } as unknown as LoadedMoveData;
  it("로그인 없이는 거부하고, 로그인하면 내 도감만 돌려준다", async () => {
    const app = buildApp(db, { gameData: data, moveData });
    expect([401, 403]).toContain((await app.inject({ method: "GET", url: "/pokedex" })).statusCode);
    const login = async (id: string) => ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: id, password: "password123" } })).json() as LoginResponse).token;
    markCaught(db, alice, 1);
    markSeen(db, bob, 2);
    const get = async (id: string) => (await app.inject({ method: "GET", url: "/pokedex", headers: { authorization: `Bearer ${await login(id)}` } })).json() as DexResponse;
    const a = await get("alice");
    expect(a).toMatchObject({ total: 3, seen: 1, caught: 1 });
    expect(a.entries[0]).toMatchObject({ id: 1, status: "caught", flavor: "하나의 설명" });
    const b = await get("bob");
    expect(b).toMatchObject({ seen: 1, caught: 0 });
    expect(b.entries[1]).toEqual({ id: 2, status: "seen", nameKo: "둘", types: [{ id: 1, nameKo: "노말" }] });
    await app.close();
  });
});
