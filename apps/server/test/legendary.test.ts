import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, LoadedMoveData, MoveInfo, SpeciesData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { LEGENDARY_RANGE, caughtLegendaries, startLegendary, type LegendarySpot } from "../src/legendary.js";
import { WildError, actWild, getWild, type WildCtx } from "../src/wild.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const species: SpeciesData[] = Array.from({ length: 151 }, (_, i) => ({
  id: i + 1, nameKo: `종${i + 1}`, nameEn: `s${i + 1}`, generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const,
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
  captureRate: { "144": 3 },
  moveById: new Map([[1, tackle]]),
} as unknown as LoadedMoveData;
const SPOT: LegendarySpot = { id: "articuno", species: 144, level: 50, x: 100, y: 200 };

let db: ReturnType<typeof openDb>;
let acc: string;
let ctx: WildCtx;
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as WildError;
  }
  return null;
};
const start = (pos: { x: number; y: number } | null = { x: 100, y: 201 }, id: unknown = "articuno") => startLegendary(db, ctx, [SPOT], acc, id, pos);

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  ctx = { data, moves, rng: { int: () => 0 }, now: () => 1_000_000 };
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
     VALUES ('c0', ?, 7, 60, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, 0)`,
  ).run(acc, FAKE_EXPERIENCE["medium-fast"][59]);
});

describe("전설 포켓몬 전투", () => {
  it("가까이서 걸면 고정된 종·레벨 상대와 싸운다", () => {
    const r = start();
    expect(r.battle!.enemy).toMatchObject({ speciesId: 144, level: 50 });
    expect(getWild(db, ctx, acc).battle).not.toBeNull();
  });
  it("모르는 id 404, 멀거나 위치를 모르면 400 too_far", () => {
    expect(err(() => start(undefined, "mewtwo"))?.code).toBe("not_found");
    expect(err(() => start({ x: 100, y: 200 + LEGENDARY_RANGE + 1 }))?.code).toBe("too_far");
    expect(err(() => start(null))?.code).toBe("too_far");
  });
  it("진행 중이면 409", () => {
    start();
    expect(err(() => start())?.code).toBe("battle_active");
  });
  it("잡으면 기록되고 같은 계정은 다시 못 건다(409 already_caught), 놓치거나 도망치면 기록이 없다", () => {
    start();
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'poke-ball', 5)`).run(acc);
    const turn = getWild(db, ctx, acc).battle!.turn;
    // 도망
    const fled = actWild(db, ctx, acc, { kind: "run", turn });
    expect(fled.battle!.result).toBe("fled");
    expect(caughtLegendaries(db, acc).caught).toEqual([]);
    ctx.now = () => 2_000_000; // 재도전 간격
    start();
    const caught = actWild(db, ctx, acc, { kind: "ball", item: "poke-ball", turn: getWild(db, ctx, acc).battle!.turn });
    expect(caught.battle!.result).toBe("caught");
    expect(caughtLegendaries(db, acc).caught).toEqual(["articuno"]);
    ctx.now = () => 3_000_000;
    expect(err(() => start())?.code).toBe("already_caught");
  });
});
