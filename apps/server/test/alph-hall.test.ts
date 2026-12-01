import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, LoadedMoveData, MoveInfo, SpeciesData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { AlphError, pickHallUnown, solvePuzzle } from "../src/alph.js";
import { actWild, getWild, startWild, type WildCtx } from "../src/wild.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

// legendary.test.ts 와 같은 가짜 데이터(종 251개)
const species: SpeciesData[] = Array.from({ length: 251 }, (_, i) => ({
  id: i + 1, nameKo: `종${i + 1}`, nameEn: `s${i + 1}`, generation: i < 151 ? 1 : 2, isLegendary: false, isMythical: false, growth: "medium-fast" as const,
  evolvesFromId: null, evolutionChainId: i + 1, types: [1], baseStats: { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 }, abilities: { normal: [1], hidden: null },
}));
const natures = [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }];
const data = {
  source: { repo: "f", ref: "f", generatedAt: "t" }, species, experience: FAKE_EXPERIENCE, types: [{ id: 1, identifier: "t", nameKo: "노말" }],
  abilities: [{ id: 1, identifier: "a", nameKo: "특성" }], natures, starters: [], towns: [], townCandidates: {}, eggCandidates: [], review: [],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), natureById: new Map(natures.map((n) => [n.id, n])),
} as unknown as LoadedGameData;
const tackle: MoveInfo = {
  id: 1, identifier: "tackle", nameKo: "몸통박치기", typeId: 1, power: 40, pp: 35, accuracy: 100, priority: 0, damageClass: "physical", target: 10, metaCategory: 0,
  ailment: 0, ailmentChance: 0, flinchChance: 0, statChance: 0, drain: 0, healing: 0, critRate: 0, minHits: null, maxHits: null, statChanges: [],
};
const moves = {
  moves: [tackle],
  learnsets: Object.fromEntries(species.map((s) => [String(s.id), [[1, 1]]])),
  typeChart: {},
  baseExp: Object.fromEntries(species.map((s) => [String(s.id), 64])),
  captureRate: { "201": 225 },
  moveById: new Map([[1, tackle]]),
} as unknown as LoadedMoveData;

let db: ReturnType<typeof openDb>;
let acc: string;
let ctx: WildCtx;
beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  ctx = { data, moves, rng: { int: () => 0 }, now: () => 1_000_000 };
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
     VALUES ('c0', ?, 7, 30, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, 0)`,
  ).run(acc, FAKE_EXPERIENCE["medium-fast"][29]);
});

describe("알프 지하 홀 안농", () => {
  it("퍼즐을 안 풀었으면 나오지 않는다", () => {
    expect(() => pickHallUnown(db, acc, () => 0)).toThrow(AlphError);
  });
  it("투구 퍼즐을 풀면 A~J 중 하나, Lv.5", () => {
    solvePuzzle(db, acc, "kabuto", 1);
    expect(pickHallUnown(db, acc, () => 0)).toEqual({ id: 201, level: 5, form: "a" });
    expect(pickHallUnown(db, acc, (n) => n - 1).form).toBe("j");
  });
  it("프테라 퍼즐만 풀면 R~V 중 하나, 둘 다 풀면 A~J 와 R~V 를 합친 글자에서 고른다", () => {
    solvePuzzle(db, acc, "aerodactyl", 1);
    expect(pickHallUnown(db, acc, () => 0)).toEqual({ id: 201, level: 5, form: "r" });
    expect(pickHallUnown(db, acc, (n) => n - 1).form).toBe("v");
    solvePuzzle(db, acc, "kabuto", 2);
    expect(pickHallUnown(db, acc, () => 0).form).toBe("a");
    expect(pickHallUnown(db, acc, (n) => n - 1).form).toBe("v");
    expect(pickHallUnown(db, acc, () => 10).form).toBe("r"); // 15글자 중 11번째(0부터 10)
  });
  it("전투 상대에 글자가 실리고, 잡으면 그 글자로 저장된다", () => {
    solvePuzzle(db, acc, "kabuto", 1);
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'poke-ball', 5)`).run(acc);
    const r = startWild(db, ctx, acc, 9, false, pickHallUnown(db, acc, () => 3));
    expect(r.battle!.enemy).toMatchObject({ speciesId: 201, level: 5, form: "d" });
    const caught = actWild(db, ctx, acc, { kind: "ball", item: "poke-ball", turn: getWild(db, ctx, acc).battle!.turn });
    expect(caught.battle!.result).toBe("caught");
    const row = db.prepare(`SELECT form FROM creatures WHERE account_id = ? AND species_id = 201`).get(acc) as { form: string };
    expect(row.form).toBe("d");
  });
});
