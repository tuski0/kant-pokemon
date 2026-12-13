import { beforeEach, describe, expect, it } from "vitest";
import type { MoveInfo } from "@kant/gamedata";
import type { LoadedGameData, LoadedMoveData, SpeciesData } from "@kant/gamedata";
import type { WildResponse } from "@kant/shared";
import { INTERIORS } from "@kant/shared";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { TRAINER_DEFS, teamFor } from "../src/trainers.js";
import { WildError, actWild, getTrainers, getWild, startTrainer, type WildCtx } from "../src/wild.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

// 금빛시티 체육관(휘트니, 노말 타입)의 도전 순서·보상·중복 지급 방지. 장치는 gym-trainer.test.ts 와 같고 종이 241번까지 있다.
const species: SpeciesData[] = Array.from({ length: 260 }, (_, i) => ({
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
  moveById: new Map([[1, tackle]]),
} as unknown as LoadedMoveData;

let db: ReturnType<typeof openDb>;
let ctx: WildCtx;
let acc: string;
const rng = (v: number) => ({ int: (n: number) => Math.min(v, n - 1) });
const addCreature = (level: number, slot: number) => {
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
     VALUES (?, ?, 1, ?, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, ?)`,
  ).run(`c${slot}`, acc, level, FAKE_EXPERIENCE["medium-fast"][level - 1], slot);
};
const balance = () => (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(acc) as { b: number }).b;
const bag = (item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty ?? 0;
const badges = () => (db.prepare(`SELECT COUNT(*) AS n FROM badges WHERE account_id = ?`).get(acc) as { n: number }).n;
const beat = (...ids: string[]) => ids.forEach((id) => db.prepare(`INSERT OR IGNORE INTO trainer_defeats (account_id, trainer_id, defeated_at_ms) VALUES (?, ?, 0)`).run(acc, id));
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as WildError;
  }
  return null;
};
function play(maxTurns = 200) {
  const events: { type: string; [k: string]: unknown }[] = [];
  let last: WildResponse | null = null;
  for (let i = 0; i < maxTurns; i++) {
    const b = getWild(db, ctx, acc).battle;
    if (!b) break;
    const action = b.pending ? { kind: "switch", to: b.player.findIndex((m) => m.hp > 0), turn: b.turn } : { kind: "move", slot: 0, turn: b.turn };
    last = actWild(db, ctx, acc, action);
    events.push(...(last.events as typeof events));
    if (last.battle?.result) break;
  }
  return { events, last: last! };
}

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 100, 0)`).run(acc);
  ctx = { data, moves, rng: rng(0), now: () => 1_000_000 };
});

describe("금빛 체육관 표", () => {
  it("체육관 방의 트레이너 id·순서가 서버 표와 같고, 종은 모두 2세대 안(≤251)이며 팀은 비어 있지 않다", () => {
    const npcs = INTERIORS.gymGoldenrod.npcs.filter((n) => n.trainerId);
    expect(npcs.map((n) => n.trainerId).sort()).toEqual(["gold-gym-1", "gold-gym-2", "gold-gym-leader"]);
    for (const n of npcs) expect(TRAINER_DEFS.find((d) => d.id === n.trainerId)?.requires, n.trainerId).toBe(n.requires);
    const defs = TRAINER_DEFS.filter((d) => d.gymId === "gold");
    expect(defs.map((d) => d.id)).toEqual(["gold-gym-1", "gold-gym-2", "gold-gym-leader"]);
    for (const d of defs) {
      expect(d.teams).toHaveLength(5); // 뱃지 0~4개 이상
      for (const team of d.teams) {
        expect(team.length).toBeGreaterThan(0);
        for (const [sp, lv] of team) {
          expect(sp).toBeGreaterThanOrEqual(1);
          expect(sp).toBeLessThanOrEqual(251);
          expect(lv).toBeGreaterThanOrEqual(1);
        }
      }
    }
    const leader = defs[2]!;
    expect(leader.leader).toEqual({ badge: "plain", input: 3000, items: [{ item: "tm-213", qty: 1 }] });
    expect(teamFor(leader, 1)).toEqual([[35, 18], [241, 20]]);
    expect(teamFor(leader, 0, 60)).toEqual([[35, 58], [241, 60], [36, 60]]);
  });
});

describe("금빛 체육관 도전", () => {
  it("소녀 → 미녀 → 휘트니 순서를 서버가 강제한다(순서를 어기면 409, 시작하지 않는다)", () => {
    addCreature(60, 0);
    const e2 = err(() => startTrainer(db, ctx, acc, "gold-gym-2"));
    expect([e2?.status, e2?.code, e2?.extra]).toEqual([409, "order_required", { needs: "gold-gym-1" }]);
    const el = err(() => startTrainer(db, ctx, acc, "gold-gym-leader"));
    expect([el?.status, el?.code, el?.extra]).toEqual([409, "order_required", { needs: "gold-gym-2" }]);
    expect(getWild(db, ctx, acc).battle).toBeNull();
    beat("gold-gym-1");
    expect(err(() => startTrainer(db, ctx, acc, "gold-gym-leader"))?.extra).toEqual({ needs: "gold-gym-2" });
  });

  it("휘트니를 이기면 플레인배지·입력 +3000·헌신 CD, 다시 도전할 수 없고 보상은 한 번만", () => {
    addCreature(60, 0);
    addCreature(60, 1);
    addCreature(60, 2);
    beat("gold-gym-1", "gold-gym-2");
    startTrainer(db, ctx, acc, "gold-gym-leader");
    const before = balance();
    const { events, last } = play();
    expect(last.battle!.result).toBe("win");
    expect(events.find((e) => e.type === "reward")).toEqual({ type: "reward", badge: "plain", input: 3000, items: [{ item: "tm-213", qty: 1 }] });
    expect(balance()).toBe(before + 3000);
    expect(bag("tm-213")).toBe(1);
    expect(badges()).toBe(1);
    expect(getTrainers(db, acc).badges).toEqual(["plain"]);
    expect(getTrainers(db, acc).defeated).toEqual(["gold-gym-1", "gold-gym-2", "gold-gym-leader"]);
    // 다시 시작할 수 없고, 그대로 보상이 늘지 않는다
    const e = err(() => startTrainer(db, ctx, acc, "gold-gym-leader"));
    expect([e?.status, e?.code]).toEqual([409, "already_defeated"]);
    expect(balance()).toBe(before + 3000);
    expect(bag("tm-213")).toBe(1);
    expect(badges()).toBe(1);
    // 전투가 끝난 뒤 같은 행동을 다시 보내도 처리할 전투가 없다
    expect(err(() => actWild(db, ctx, acc, { kind: "move", slot: 0, turn: 1 }))?.code).toBe("no_battle");
  });

  it("이긴 기록이 이미 있는 상태에서 승리가 처리돼도(재처리) 보상이 두 번 나가지 않는다", () => {
    addCreature(60, 0);
    addCreature(60, 1);
    addCreature(60, 2);
    beat("gold-gym-1", "gold-gym-2");
    startTrainer(db, ctx, acc, "gold-gym-leader");
    db.prepare(`INSERT INTO trainer_defeats (account_id, trainer_id, defeated_at_ms) VALUES (?, 'gold-gym-leader', 0)`).run(acc);
    const before = balance();
    const { events } = play();
    expect(events.find((e) => e.type === "reward")).toBeUndefined();
    expect(balance()).toBe(before);
    expect(badges()).toBe(0);
    expect(bag("tm-213")).toBe(0);
  });
});
