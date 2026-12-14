import { beforeEach, describe, expect, it } from "vitest";
import type { MoveInfo } from "@kant/gamedata";
import type { LoadedGameData, LoadedMoveData, SpeciesData } from "@kant/gamedata";
import type { GymTrainersResponse, LoginResponse, WildResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { INTERIORS } from "@kant/shared";
import { TRAINER_DEFS, teamFor } from "../src/trainers.js";
import { WildError, actWild, expGain, getTrainers, getWild, startTrainer, startWild, type WildCtx } from "../src/wild.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const species: SpeciesData[] = Array.from({ length: 200 }, (_, i) => ({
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
let now: number;
let ctx: WildCtx;
let acc: string;
const rng = (v: number) => ({ int: (n: number) => Math.min(v, n - 1) });

const addCreature = (level: number, slot: number, speciesId = 1) => {
  const id = `c${slot}`;
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
     VALUES (?, ?, ?, ?, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, ?)`,
  ).run(id, acc, speciesId, level, FAKE_EXPERIENCE["medium-fast"][level - 1], slot);
  return id;
};
const row = (id: string) => db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as { cur_hp: number | null; exp: number; level: number };
const balance = () => (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(acc) as { b: number }).b;
const bag = (item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty ?? 0;
const count = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE account_id = ?`).get(acc) as { n: number }).n;
/** 앞 단계 트레이너를 이긴 기록을 직접 넣는다(도전 순서 확인용). */
const beat = (...ids: string[]) => ids.forEach((id) => db.prepare(`INSERT OR IGNORE INTO trainer_defeats (account_id, trainer_id, defeated_at_ms) VALUES (?, ?, 0)`).run(acc, id));
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as WildError;
  }
  return null;
};

/** 끝날 때까지 첫 번째 기술만 쓴다(기절하면 다음 마리로 교체). 모든 응답의 사건을 모아 돌려준다. */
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
  now = 1_000_000;
  ctx = { data, moves, rng: rng(0), now: () => now };
});

describe("도감", () => {
  it("트레이너의 내보낸 포켓몬만 본 것으로 기록되고, 다음 마리를 내보내면 이어서 기록된다", () => {
    addCreature(50, 0);
    beat("tc-gym-1", "tc-gym-2");
    const r = startTrainer(db, ctx, acc, "tc-gym-leader");
    const seen = () => (db.prepare(`SELECT species_id AS s FROM pokedex WHERE account_id = ?`).all(acc) as { s: number }[]).map((x) => x.s);
    expect(seen()).toEqual([r.battle!.enemy.speciesId]);
    play(); // 끝까지 싸우면 상대가 다음 마리를 차례로 내보낸다
    const team = teamFor(TRAINER_DEFS.find((d) => d.id === "tc-gym-leader")!, 0, 50).map(([sp]) => sp);
    expect(seen().every((sp) => team.includes(sp))).toBe(true); // 상대 팀 밖의 종은 없다
    expect(seen().length).toBeGreaterThan(1);
    expect((db.prepare(`SELECT COUNT(*) AS n FROM pokedex WHERE account_id = ? AND caught_at_ms IS NOT NULL`).get(acc) as { n: number }).n).toBe(0);
  });
});

describe("트레이너 전투 시작", () => {
  it("모르는 id 400, 파티 없음 400, 전멸 상태 400, 전투 중 409", () => {
    expect(err(() => startTrainer(db, ctx, acc, "nope"))?.code).toBe("invalid_trainer");
    expect(err(() => startTrainer(db, ctx, acc, 5))?.code).toBe("invalid_trainer");
    expect(err(() => startTrainer(db, ctx, acc, "tc-gym-1"))?.code).toBe("no_party");
    const id = addCreature(50, 0);
    db.prepare(`UPDATE creatures SET cur_hp = 0 WHERE id = ?`).run(id);
    expect(err(() => startTrainer(db, ctx, acc, "tc-gym-1"))?.code).toBe("party_fainted");
    db.prepare(`UPDATE creatures SET cur_hp = NULL WHERE id = ?`).run(id);
    startTrainer(db, ctx, acc, "tc-gym-1");
    const e = err(() => startTrainer(db, ctx, acc, "tc-gym-2"));
    expect(e?.status).toBe(409);
    expect(e?.code).toBe("battle_active");
    expect(err(() => startWild(db, ctx, acc, 1))?.code).toBe("battle_active");
  });

  it("도전 순서: 1번 → 2번 → 관장, 순서를 어기면 409 order_required(전투는 만들어지지 않는다)", () => {
    addCreature(50, 0);
    const e2 = err(() => startTrainer(db, ctx, acc, "tc-gym-2"));
    expect([e2?.status, e2?.code, e2?.extra]).toEqual([409, "order_required", { needs: "tc-gym-1" }]);
    const eL = err(() => startTrainer(db, ctx, acc, "tc-gym-leader"));
    expect([eL?.status, eL?.code, eL?.extra]).toEqual([409, "order_required", { needs: "tc-gym-2" }]);
    beat("tc-gym-1");
    expect(err(() => startTrainer(db, ctx, acc, "tc-gym-leader"))?.code).toBe("order_required"); // 1번만 이겨서는 관장 불가
    expect(getWild(db, ctx, acc).battle).toBeNull();
    expect(startTrainer(db, ctx, acc, "tc-gym-2").battle!.trainer?.id).toBe("tc-gym-2");
    db.prepare(`DELETE FROM wild_battles WHERE account_id = ?`).run(acc);
    beat("tc-gym-2");
    expect(startTrainer(db, ctx, acc, "tc-gym-leader").battle!.trainer?.id).toBe("tc-gym-leader");
  });

  it("관장 첫 도전: 꼬마돌 Lv.12, 롱스톤 Lv.14 두 마리, 뷰에 trainer 가 보이고 볼은 없다", () => {
    addCreature(14, 0); // 파티가 낮으면 표 레벨 그대로
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'poke-ball', 5)`).run(acc);
    beat("tc-gym-1", "tc-gym-2");
    const r = startTrainer(db, ctx, acc, "tc-gym-leader");
    expect(r.battle!.trainer).toEqual({ id: "tc-gym-leader", nameKo: "웅", remaining: 2, total: 2 });
    expect(r.battle!.enemy).toMatchObject({ speciesId: 74, level: 12 });
    expect(r.battle!.balls).toEqual([]);
    expect(getWild(db, ctx, acc).battle!.trainer?.id).toBe("tc-gym-leader");
  });

  it("관장은 도전자 최고 레벨까지, 트레이너는 −2 까지 팀 전체를 같은 만큼 올린다(낮으면 표 그대로, 최대 99)", () => {
    expect(teamFor(TRAINER_DEFS[2]!, 0, 10)).toEqual([[74, 12], [95, 14]]);
    expect(teamFor(TRAINER_DEFS[2]!, 0, 14)).toEqual([[74, 12], [95, 14]]);
    expect(teamFor(TRAINER_DEFS[2]!, 0, 20)).toEqual([[74, 18], [95, 20]]);
    // 도전자가 표 최고(14)보다 15 이상 높으면 같은 진화 계열 한 마리를 더 데려온다(최대 3마리)
    expect(teamFor(TRAINER_DEFS[2]!, 0, 28)).toEqual([[74, 26], [95, 28]]);
    expect(teamFor(TRAINER_DEFS[2]!, 0, 29)).toEqual([[74, 27], [95, 29], [75, 29]]);
    expect(teamFor(TRAINER_DEFS[2]!, 0, 99)).toEqual([[74, 97], [95, 99], [75, 99]]);
    // 팔콘(연두 관장): 구구+피죤 표, 15레벨 이상 차이면 피죤투가 합류
    const falkner = TRAINER_DEFS.find((t) => t.id === "jh-gym-leader")!;
    expect(teamFor(falkner, 0, 23)).toEqual([[16, 21], [17, 23]]);
    expect(teamFor(falkner, 0, 24)).toEqual([[16, 22], [17, 24], [18, 24]]);
    // 표에 이미 3마리 이상이면 더하지 않는다
    expect(teamFor(TRAINER_DEFS[2]!, 2, 60)).toHaveLength(3);
    // 일반 트레이너는 −2, 마릿수 변화 없음
    expect(teamFor(TRAINER_DEFS[0]!, 0, 30)).toEqual([[27, 28]]);
  });

  it("뱃지 수에 따라 팀이 달라진다(관장은 1개 Lv.18/20, 5마리 Lv.40 안팎)", () => {
    expect(teamFor(TRAINER_DEFS[2]!, 0)).toEqual([[74, 12], [95, 14]]);
    expect(teamFor(TRAINER_DEFS[2]!, 1)).toEqual([[74, 18], [95, 20]]);
    expect(teamFor(TRAINER_DEFS[2]!, 2)).toHaveLength(3);
    expect(teamFor(TRAINER_DEFS[2]!, 3)).toHaveLength(4);
    expect(teamFor(TRAINER_DEFS[2]!, 4)).toHaveLength(5);
    expect(teamFor(TRAINER_DEFS[2]!, 9)).toHaveLength(5);
    addCreature(14, 0);
    db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'other', 0)`).run(acc);
    beat("tc-gym-1");
    const r = startTrainer(db, ctx, acc, "tc-gym-2");
    expect(r.battle!.enemy).toMatchObject({ speciesId: 74, level: 15 });
  });

  it("도망·볼은 거부되고 전투는 그대로", () => {
    addCreature(50, 0);
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'poke-ball', 5)`).run(acc);
    const b = startTrainer(db, ctx, acc, "tc-gym-1").battle!;
    expect(err(() => actWild(db, ctx, acc, { kind: "run", turn: b.turn }))?.code).toBe("trainer_battle");
    expect(err(() => actWild(db, ctx, acc, { kind: "ball", item: "poke-ball", turn: b.turn }))?.code).toBe("trainer_battle");
    expect(bag("poke-ball")).toBe(5);
    expect(getWild(db, ctx, acc).battle!.turn).toBe(b.turn);
  });
});

describe("여러 마리 진행과 경험치", () => {
  it("쓰러지면 다음 마리가 자동으로 나오고(switch side 1), 경험치는 두 마리 몫을 합산한다", () => {
    const id = addCreature(60, 0);
    addCreature(60, 1);
    addCreature(60, 2); // 관장은 도전자 최고 레벨까지 올라 3마리(표 2마리 + 알통몬)가 되므로 도전자도 3마리로 맞선다
    beat("tc-gym-1", "tc-gym-2");
    startTrainer(db, ctx, acc, "tc-gym-leader");
    const exp0 = row(id).exp;
    const { events, last } = play();
    expect(last.battle!.result).toBe("win");
    expect(events.filter((e) => e.type === "faint" && e.side === 1)).toHaveLength(3);
    const sends = events.filter((e) => e.type === "switch" && e.side === 1);
    expect(sends).toEqual([{ type: "switch", side: 1, to: 1 }, { type: "switch", side: 1, to: 2 }]);
    const exp = events.find((e) => e.type === "exp" && e.creatureId === id)!;
    // 도전자 Lv.60 이라 관장 팀(Lv.12/14)이 Lv.58/60 으로 오르고, 15 레벨 이상 차이라 알통몬 Lv.60 이 더해진다.
    expect(exp.amount).toBe(expGain(64, 58, 60) + expGain(64, 60, 60) + expGain(64, 60, 60));
    expect(row(id).exp).toBe(exp0 + (exp.amount as number));
    expect(getWild(db, ctx, acc).battle).toBeNull();
  });
});

describe("승리 보상", () => {
  it("관장 승리: 뱃지 1개·입력 +3000·풀베기·공중날기·파도타기 1개씩·기록, 응답에 reward 와 balance", () => {
    addCreature(60, 0);
    addCreature(60, 1);
    addCreature(60, 2);
    beat("tc-gym-1", "tc-gym-2");
    startTrainer(db, ctx, acc, "tc-gym-leader");
    const before = balance();
    const { events, last } = play();
    expect(last.battle!.result).toBe("win");
    expect(events.find((e) => e.type === "reward")).toEqual({ type: "reward", badge: "boulder", input: 3000, items: [{ item: "hm-cut", qty: 1 }, { item: "hm-fly", qty: 1 }, { item: "hm-surf", qty: 1 }, { item: "tm-157", qty: 1 }] });
    expect(last.balance).toBe(before + 3000);
    expect(balance()).toBe(before + 3000);
    expect(count("badges")).toBe(1);
    expect(bag("hm-cut")).toBe(1);
    expect(bag("hm-fly")).toBe(1);
    expect(bag("hm-surf")).toBe(1);
    expect(bag("tm-157")).toBe(1); // 바위 기술머신 CD(스톤샤워)
    expect(getTrainers(db, acc)).toEqual({ championRoadBadges: 3, badges: ["boulder"], defeated: ["tc-gym-1", "tc-gym-2", "tc-gym-leader"], redOpen: false });
  });

  it("도라지 도장(연두): 새잡이 소년 → 새잡이 청년 → 팔콘 순서, 승리하면 제퍼배지·입력 +3000·괴력·진흙뿌리기 CD", () => {
    addCreature(60, 0);
    addCreature(60, 1);
    addCreature(60, 2); // 팔콘도 도전자 최고 레벨까지 올라 피죤투가 합류해 3마리가 되므로 도전자도 3마리로 맞선다
    const e2 = err(() => startTrainer(db, ctx, acc, "jh-gym-2"));
    expect([e2?.status, e2?.code, e2?.extra]).toEqual([409, "order_required", { needs: "jh-gym-1" }]);
    expect(err(() => startTrainer(db, ctx, acc, "jh-gym-leader"))?.extra).toEqual({ needs: "jh-gym-2" });
    beat("jh-gym-1", "jh-gym-2");
    startTrainer(db, ctx, acc, "jh-gym-leader");
    const before = balance();
    const { events, last } = play();
    expect(last.battle!.result).toBe("win");
    expect(events.find((e) => e.type === "reward")).toEqual({ type: "reward", badge: "zephyr", input: 3000, items: [{ item: "hm-strength", qty: 1 }, { item: "hm-rock-smash", qty: 1 }, { item: "hm-waterfall", qty: 1 }, { item: "hm-rock-climb", qty: 1 }, { item: "tm-189", qty: 1 }, { item: "tm-148", qty: 1 }] });
    expect(balance()).toBe(before + 3000);
    expect(bag("hm-strength")).toBe(1);
    expect(bag("hm-rock-smash")).toBe(1);
    expect(bag("hm-waterfall")).toBe(1);
    expect(bag("hm-rock-climb")).toBe(1);
    expect(bag("tm-189")).toBe(1);
    expect(getTrainers(db, acc).badges).toEqual(["zephyr"]);
  });

  it("새싹탑: 수행자 순서(3층 a → b → c → 장로 리), 장로를 이기면 뱃지 없이 입력 +2000·맹독 CD, 한 번만", () => {
    addCreature(60, 0);
    addCreature(60, 1);
    // 방(shared INTERIORS)의 트레이너 id·requires 가 서버 표와 같다
    const npcs = ["sprout1", "sprout2", "sprout3"].flatMap((k) => INTERIORS[k as "sprout1"].npcs.filter((n) => n.trainerId));
    for (const n of npcs) expect(TRAINER_DEFS.find((d) => d.id === n.trainerId)?.requires, n.trainerId).toBe(n.requires);
    expect(TRAINER_DEFS.filter((d) => d.gymId === "jh-tower").map((d) => d.id).sort()).toEqual(npcs.map((n) => n.trainerId!).sort());
    expect(err(() => startTrainer(db, ctx, acc, "tower-elder"))?.extra).toEqual({ needs: "tower-3c" });
    expect(err(() => startTrainer(db, ctx, acc, "tower-3b"))?.extra).toEqual({ needs: "tower-3a" });
    beat("tower-3c");
    startTrainer(db, ctx, acc, "tower-elder");
    const before = balance();
    const { events, last } = play();
    expect(last.battle!.result).toBe("win");
    expect(events.find((e) => e.type === "reward")).toEqual({ type: "reward", input: 2000, items: [{ item: "tm-92", qty: 1 }] });
    expect(balance()).toBe(before + 2000);
    expect(bag("tm-92")).toBe(1);
    expect(getTrainers(db, acc).badges).toEqual([]); // 뱃지는 주지 않는다
    expect(err(() => startTrainer(db, ctx, acc, "tower-elder"))?.code).toBe("already_defeated");
  });

  it("새싹탑 수행자: 보상 없이 기록만 남고, 팀은 뱃지 수·도전자 레벨에 따라 올라간다", () => {
    const d = TRAINER_DEFS.find((t) => t.id === "tower-1a")!;
    expect(teamFor(d, 0, 0)).toEqual([[69, 6], [69, 6]]);
    expect(teamFor(d, 1, 30).every(([, lv]) => lv >= 28)).toBe(true); // 도전자 최고 레벨 −2 까지
    addCreature(20, 0);
    startTrainer(db, ctx, acc, "tower-1a");
    const before = balance();
    const { events, last } = play();
    expect(last.battle!.result).toBe("win");
    expect(events.find((e) => e.type === "reward")).toBeUndefined();
    expect(balance()).toBe(before);
    expect(getTrainers(db, acc).defeated).toContain("tower-1a");
  });

  it("이미 이긴 관장은 다시 시작할 수 없고(409), 보상은 한 번만", () => {
    addCreature(60, 0);
    addCreature(60, 1);
    addCreature(60, 2);
    beat("tc-gym-1", "tc-gym-2");
    startTrainer(db, ctx, acc, "tc-gym-leader");
    play();
    const before = balance();
    const e = err(() => startTrainer(db, ctx, acc, "tc-gym-leader"));
    expect(e?.status).toBe(409);
    expect(e?.code).toBe("already_defeated");
    expect(balance()).toBe(before);
    expect(count("badges")).toBe(1);
    expect(bag("hm-cut")).toBe(1);
    // 전투가 끝난 뒤 같은 행동을 다시 보내도 처리할 전투가 없다
    expect(err(() => actWild(db, ctx, acc, { kind: "move", slot: 0, turn: 1 }))?.code).toBe("no_battle");
  });

  it("승리 기록이 이미 있는 상태에서 승리가 처리돼도(재처리) 두 번 지급되지 않는다", () => {
    addCreature(60, 0);
    beat("tc-gym-1", "tc-gym-2");
    startTrainer(db, ctx, acc, "tc-gym-leader");
    db.prepare(`INSERT INTO trainer_defeats (account_id, trainer_id, defeated_at_ms) VALUES (?, 'tc-gym-leader', 0)`).run(acc);
    const before = balance();
    const { events } = play();
    expect(events.some((e) => e.type === "reward")).toBe(false);
    expect(balance()).toBe(before);
    expect(count("badges")).toBe(0);
    expect(bag("hm-cut")).toBe(0);
    expect(() => db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'x', 0)`).run(acc)).not.toThrow();
    expect(() => db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'x', 0)`).run(acc)).toThrow();
  });

  it("풀베기를 이미 가지고 있어도 1개로 유지된다", () => {
    addCreature(60, 0);
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'hm-cut', 1)`).run(acc);
    beat("tc-gym-1", "tc-gym-2");
    startTrainer(db, ctx, acc, "tc-gym-leader");
    play();
    expect(bag("hm-cut")).toBe(1);
  });

  it("일반 트레이너 승리: 기록만 남고 보상은 없고, 다시 싸울 수 없다", () => {
    addCreature(60, 0);
    startTrainer(db, ctx, acc, "tc-gym-1");
    const before = balance();
    const { events, last } = play();
    expect(last.battle!.result).toBe("win");
    expect(events.some((e) => e.type === "reward")).toBe(false);
    expect(last.balance).toBeUndefined();
    expect(balance()).toBe(before);
    expect(count("badges")).toBe(0);
    expect(getTrainers(db, acc)).toEqual({ championRoadBadges: 3, badges: [], defeated: ["tc-gym-1"], redOpen: false });
    expect(err(() => startTrainer(db, ctx, acc, "tc-gym-1"))?.code).toBe("already_defeated");
  });

  it("패배하면 보상·기록이 없고 전멸 처리(wiped)되며 다시 도전할 수 있다", () => {
    addCreature(1, 0);
    beat("tc-gym-1", "tc-gym-2");
    startTrainer(db, ctx, acc, "tc-gym-leader");
    const before = balance();
    const { events, last } = play();
    expect(last.battle!.result).toBe("lose");
    expect(events.some((e) => e.type === "wiped")).toBe(true);
    expect(events.some((e) => e.type === "reward")).toBe(false);
    expect(balance()).toBe(before);
    expect(count("badges")).toBe(0);
    expect(count("trainer_defeats")).toBe(2); // 앞 단계 두 건만
    expect(getTrainers(db, acc)).toEqual({ championRoadBadges: 3, badges: [], defeated: ["tc-gym-1", "tc-gym-2"], redOpen: false });
    expect(startTrainer(db, ctx, acc, "tc-gym-leader").battle!.trainer?.remaining).toBe(2);
  });
});

describe("HTTP 라우트", () => {
  it("GET /trainers, POST /trainer/start (invalid_trainer 400, 시작, battle_active 409)", async () => {
    const app = buildApp(db, { gameData: data, moveData: moves });
    const token = ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse).token;
    const h = { authorization: `Bearer ${token}` };
    expect((await app.inject({ method: "GET", url: "/trainers" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/trainers", headers: h })).json() as GymTrainersResponse).toEqual({ championRoadBadges: 3, badges: [], defeated: [], redOpen: false });
    addCreature(60, 0);
    const bad = await app.inject({ method: "POST", url: "/trainer/start", headers: h, payload: { trainerId: "zzz" } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toEqual({ error: "invalid_trainer" });
    const order = await app.inject({ method: "POST", url: "/trainer/start", headers: h, payload: { trainerId: "tc-gym-2" } });
    expect(order.statusCode).toBe(409);
    expect(order.json()).toEqual({ error: "order_required", needs: "tc-gym-1" });
    const ok = await app.inject({ method: "POST", url: "/trainer/start", headers: h, payload: { trainerId: "tc-gym-1" } });
    expect(ok.statusCode).toBe(200);
    expect((ok.json() as WildResponse).battle!.trainer?.id).toBe("tc-gym-1");
    const again = await app.inject({ method: "POST", url: "/trainer/start", headers: h, payload: { trainerId: "tc-gym-2" } });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toEqual({ error: "battle_active" });
    await app.close();
  });
});
