import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { BagError, useItemOn } from "../src/bag.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const species = [{ id: 1, nameKo: "종", nameEn: "s", generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const, evolvesFromId: null, evolutionChainId: 1, types: [1], baseStats: { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 }, abilities: { normal: [1], hidden: null } }];
const data = {
  species, experience: FAKE_EXPERIENCE, types: [{ id: 1, identifier: "t", nameKo: "노말" }], abilities: [{ id: 1, identifier: "a", nameKo: "특성" }],
  natures: [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), natureById: new Map([[1, { id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }]]),
} as unknown as LoadedGameData;

let db: ReturnType<typeof openDb>;
let acc: string;
let slot = 0;
const addCreature = (id: string, hp: number | null, status: string | null) =>
  db.prepare(`INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, cur_hp, status) VALUES (?, ?, 1, 50, 0, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, ?, ?, ?)`).run(id, acc, slot++, hp, status);
const give = (item: string, n: number) => db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?)`).run(acc, item, n);
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as BagError;
  }
  return null;
};
const qty = (item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty;

beforeEach(async () => {
  slot = 0;
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});

describe("가방에서 회복 물건 쓰기", () => {
  it("체력을 회복하고 물건이 하나 줄어든다", () => {
    addCreature("c", 10, null);
    give("potion", 2);
    const r = useItemOn(db, data, acc, "potion", "c");
    expect(r).toMatchObject({ hp: 30, healed: 20, left: 1 });
    expect(qty("potion")).toBe(1);
    expect((db.prepare(`SELECT cur_hp FROM creatures WHERE id = 'c'`).get() as { cur_hp: number }).cur_hp).toBe(30);
  });
  it("상태 회복과 되살리기", () => {
    addCreature("a", 40, "psn");
    addCreature("b", 0, "par");
    give("antidote", 1);
    give("revive", 1);
    expect(useItemOn(db, data, acc, "antidote", "a")).toMatchObject({ cured: true, status: null });
    expect(useItemOn(db, data, acc, "revive", "b")).toMatchObject({ revived: true });
  });
  it("쓸 수 없거나 물건이 없으면 거부하고 소모하지 않는다", () => {
    addCreature("full", null, null);
    give("potion", 1);
    expect(err(() => useItemOn(db, data, acc, "potion", "full"))?.code).toBe("full");
    expect(qty("potion")).toBe(1);
    addCreature("hurt", 5, null);
    expect(err(() => useItemOn(db, data, acc, "super-potion", "hurt"))?.code).toBe("no_item");
    expect(err(() => useItemOn(db, data, acc, "potion", "nobody"))?.code).toBe("creature_not_found");
    expect(err(() => useItemOn(db, data, acc, "poke-ball", "hurt"))?.code).toBe("not_usable");
  });
  it("전투 중에는 쓸 수 없다", () => {
    addCreature("c", 5, null);
    give("potion", 1);
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(err(() => useItemOn(db, data, acc, "potion", "c"))?.code).toBe("battle_active");
  });
});

describe("이상한사탕", () => {
  const row = () => db.prepare(`SELECT level, exp, cur_hp FROM creatures WHERE id = 'c'`).get() as { level: number; exp: number; cur_hp: number | null };
  it("레벨이 1 오르고 경험치는 새 레벨 시작값, 체력은 늘어난 만큼 오르며 사탕이 하나 줄어든다", () => {
    addCreature("c", 20, null);
    give("rare-candy", 2);
    const r = useItemOn(db, data, acc, "rare-candy", "c");
    expect(r).toMatchObject({ level: 51, left: 1, healed: 0 });
    expect(r.hp).toBeGreaterThan(20);
    expect(r.maxHp).toBeGreaterThanOrEqual(r.hp);
    expect(row()).toMatchObject({ level: 51, exp: FAKE_EXPERIENCE["medium-fast"][50], cur_hp: r.hp });
    expect(qty("rare-candy")).toBe(1);
  });
  it("쓰러진 포켓몬도 레벨은 오르지만 체력은 0 그대로", () => {
    addCreature("c", 0, null);
    give("rare-candy", 1);
    expect(useItemOn(db, data, acc, "rare-candy", "c")).toMatchObject({ level: 51, hp: 0 });
  });
  it("최고 레벨이면 거절하고 소모하지 않는다, 없으면 no_item", () => {
    addCreature("c", 10, null);
    db.prepare(`UPDATE creatures SET level = 99 WHERE id = 'c'`).run();
    give("rare-candy", 1);
    expect(err(() => useItemOn(db, data, acc, "rare-candy", "c"))?.code).toBe("max_level");
    expect(qty("rare-candy")).toBe(1);
    db.prepare(`UPDATE creatures SET level = 10 WHERE id = 'c'`).run();
    db.prepare(`UPDATE player_bag SET qty = 0`).run();
    expect(err(() => useItemOn(db, data, acc, "rare-candy", "c"))?.code).toBe("no_item");
  });
  it("새 레벨에 배우는 기술이 있으면 learnable 개수를 돌려준다(전투 레벨업 뒤와 같은 기준), 없으면 0", () => {
    addCreature("c", 20, null);
    give("rare-candy", 2);
    const moves = { learnsets: { "1": [[51, 33], [51, 45], [60, 99], [50, 1]] } } as unknown as LoadedMoveData;
    expect(useItemOn(db, data, acc, "rare-candy", "c", moves)).toMatchObject({ level: 51, learnable: 2 });
    expect(useItemOn(db, data, acc, "rare-candy", "c", moves)).toMatchObject({ level: 52, learnable: 0 });
    // 기술 자료가 없으면(옛 서버·시험) 0
    addCreature("d", 20, null);
    db.prepare(`UPDATE player_bag SET qty = 1 WHERE account_id = ?`).run(acc);
    expect(useItemOn(db, data, acc, "rare-candy", "d")).toMatchObject({ learnable: 0 });
  });
});
