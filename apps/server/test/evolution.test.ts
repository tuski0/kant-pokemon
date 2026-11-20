import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { EvolveError, evolveCreature, listEvolutions } from "../src/evolution.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const base = { generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const, evolutionChainId: 1, types: [1], abilities: { normal: [1], hidden: null } };
const species = [
  { ...base, id: 1, nameKo: "하나", nameEn: "a", evolvesFromId: null, baseStats: { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 } },
  { ...base, id: 2, nameKo: "둘", nameEn: "b", evolvesFromId: 1, baseStats: { hp: 60, atk: 60, def: 60, spa: 60, spd: 60, spe: 60 }, abilities: { normal: [2], hidden: null } },
  { ...base, id: 3, nameKo: "셋", nameEn: "c", evolvesFromId: 1, baseStats: { hp: 70, atk: 70, def: 70, spa: 70, spd: 70, spe: 70 } },
];
const data = {
  species, experience: FAKE_EXPERIENCE, types: [{ id: 1, identifier: "t", nameKo: "노말" }], abilities: [{ id: 1, identifier: "a", nameKo: "특성" }, { id: 2, identifier: "b", nameKo: "특성2" }],
  natures: [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }], [2, { id: 2, identifier: "b", nameKo: "특성2" }]]), natureById: new Map([[1, { id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }]]),
} as unknown as LoadedGameData;
// 1 → 2 는 Lv.16, 1 → 3 은 불꽃의돌
const moves = { evolutions: { "1": [{ to: 2, kind: "level", minLevel: 16, item: null }, { to: 3, kind: "item", minLevel: null, item: "fire-stone" }] } } as unknown as LoadedMoveData;

let db: ReturnType<typeof openDb>;
let acc: string;
const add = (id: string, level: number, hp: number | null = null) =>
  db.prepare(`INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, cur_hp) VALUES (?, ?, 1, ?, 0, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, ?)`).run(id, acc, level, hp);
const give = (item: string, n: number) => db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?)`).run(acc, item, n);
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as EvolveError;
  }
  return null;
};

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});

describe("진화", () => {
  it("경로 목록: 레벨이 모자라거나 물건이 없으면 ready 가 아니다", () => {
    add("a", 10);
    const o = listEvolutions(db, data, moves, acc).creatures.a!;
    expect(o.map((x) => [x.to, x.ready])).toEqual([[2, false], [3, false]]);
    expect(o[1]).toMatchObject({ item: "fire-stone", itemNameKo: "불꽃의돌" });
  });
  it("레벨 진화: 레벨·경험치 유지, 특성 바뀜, 체력이 늘어난 만큼 오른다", () => {
    add("a", 20, 30);
    const before = (db.prepare(`SELECT level FROM creatures WHERE id='a'`).get() as { level: number }).level;
    const r = evolveCreature(db, data, moves, acc, "a", 2);
    expect(r.fromNameKo).toBe("하나");
    expect(r.creature).toMatchObject({ speciesId: 2, level: before, ability: { id: 2 } });
    expect(r.creature.hp).toBeGreaterThan(30);
  });
  it("물건 진화: 돌이 하나 줄고, 없으면 거부", () => {
    add("a", 5);
    expect(err(() => evolveCreature(db, data, moves, acc, "a", 3))?.code).toBe("no_item");
    give("fire-stone", 2);
    expect(evolveCreature(db, data, moves, acc, "a", 3).creature.speciesId).toBe(3);
    expect((db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = 'fire-stone'`).get(acc) as { qty: number }).qty).toBe(1);
  });
  it("조건이 안 되면 거부하고 아무것도 바꾸지 않는다", () => {
    add("a", 10);
    expect(err(() => evolveCreature(db, data, moves, acc, "a", 2))?.code).toBe("not_ready");
    expect(err(() => evolveCreature(db, data, moves, acc, "a", 99))?.code).toBe("not_ready");
    expect(err(() => evolveCreature(db, data, moves, acc, "nobody", 2))?.code).toBe("creature_not_found");
    expect((db.prepare(`SELECT species_id FROM creatures WHERE id='a'`).get() as { species_id: number }).species_id).toBe(1);
  });
  it("전투 중에는 진화할 수 없다", () => {
    add("a", 20);
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(err(() => evolveCreature(db, data, moves, acc, "a", 2))?.code).toBe("battle_active");
  });
});
