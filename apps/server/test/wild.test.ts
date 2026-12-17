import { beforeEach, describe, expect, it } from "vitest";
import type { MoveInfo } from "@kant/gamedata";
import type { LoadedGameData, LoadedMoveData, SpeciesData } from "@kant/gamedata";
import type { WildResponse } from "@kant/shared";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { ENCOUNTERS, SEA_ENCOUNTERS, defaultMoves, fishingTable, MIN_ENCOUNTER_GAP_MS, WildError, actWild, expGain, getTrainers, getWild, startTrainer, startWild, type WildCtx } from "../src/wild.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const species: SpeciesData[] = Array.from({ length: 649 }, (_, i) => ({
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
let cid: string;
const rng = (v: number) => ({ int: (n: number) => Math.min(v, n - 1) });

const addCreature = (level: number, slot: number, speciesId = 1) => {
  const id = `c${slot}`;
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
     VALUES (?, ?, ?, ?, ?, 1, 1, 0, 31, 31, 31, 31, 31, 31, 'starter', 0, ?)`,
  ).run(id, acc, speciesId, level, FAKE_EXPERIENCE["medium-fast"][level - 1], slot);
  return id;
};
const row = (id: string) => db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as { cur_hp: number | null; exp: number; level: number; status: string | null; moves_json: string | null };

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  now = 1_000_000;
  ctx = { data, moves, rng: rng(0), now: () => now };
});
const turnNow = () => getWild(db, ctx, acc).battle?.turn ?? 0;
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as WildError;
  }
  return null;
};

describe("야생 전투 시작", () => {
  it.each([false, true])("35번도로(26)에서 실제 야생 전투를 시작한다 (파도타기=%s)", (surf) => {
    addCreature(40, 0);
    const table = (surf ? SEA_ENCOUNTERS : ENCOUNTERS)[26]!;
    const battle = startWild(db, ctx, acc, 26, surf).battle!;
    expect(battle.section).toBe(26);
    expect(battle.enemy).toMatchObject({ speciesId: table[0]!.id, level: table[0]!.min });
    expect(fishingTable("26")).toEqual(SEA_ENCOUNTERS[26]);
  });

  it("파티가 없으면 400, 모르는 구간은 400", () => {
    expect(err(() => startWild(db, ctx, acc, 1))?.code).toBe("no_party");
    cid = addCreature(50, 0);
    expect(err(() => startWild(db, ctx, acc, 99))?.code).toBe("invalid_section");
  });

  it("시작하면 파티와 상대가 보이고, 같은 구간 표의 종·레벨이 나온다", () => {
    cid = addCreature(50, 0);
    const r = startWild(db, ctx, acc, 1);
    expect(r.battle!.player).toHaveLength(1);
    expect(r.battle!.player[0]!.moves![0]).toMatchObject({ moveId: 1, nameKo: "몸통박치기", pp: 35, power: 40, accuracy: 100 });
    const ids = ENCOUNTERS[1]!.map((e) => e.id);
    expect(ids).toContain(r.battle!.enemy.speciesId);
    expect(r.battle!.enemy.level).toBeGreaterThanOrEqual(3);
    expect(getWild(db, ctx, acc).battle!.turn).toBe(0);
  });

  it.each([["morning", 415], ["day", 183], ["night", 314]] as const)(
    "바람못들길은 %s 출현표를 사용하며 광장 입구 레벨대다", (period, expected) => {
      addCreature(15, 0);
      // 맨 끝 항목을 뽑아 시간대 전용 종이 붙는지 실제 전투 시작까지 검사한다.
      const r = startWild(db, { ...ctx, rng: rng(999), period: () => period }, acc, 27);
      expect(r.battle!.enemy.speciesId).toBe(expected);
      expect(ENCOUNTERS[27]!.every((e) => e.min >= 10 && e.max <= 14)).toBe(true);
      expect(r.battle!.enemy.level).toBe(14);
    },
  );

  it("도감: 만난 야생 종은 본 것으로만 기록된다(잡은 것이 아니다)", () => {
    cid = addCreature(50, 0);
    const r = startWild(db, ctx, acc, 1);
    const rows = (db.prepare(`SELECT species_id AS s, caught_at_ms AS c FROM pokedex WHERE account_id = ? ORDER BY species_id`).all(acc) as { s: number; c: number | null }[]);
    expect(rows).toEqual([{ s: r.battle!.enemy.speciesId, c: null }]);
  });

  it("진행 중이면 409, 끝난 뒤 바로 다시 시작하면 429", () => {
    cid = addCreature(50, 0);
    startWild(db, ctx, acc, 1);
    expect(err(() => startWild(db, ctx, acc, 1))?.code).toBe("battle_active");
    actWild(db, ctx, acc, { kind: "run", turn: turnNow() });
    expect(getWild(db, ctx, acc).battle).toBeNull();
    expect(err(() => startWild(db, ctx, acc, 1))?.code).toBe("too_soon");
    now += MIN_ENCOUNTER_GAP_MS;
    expect(startWild(db, ctx, acc, 1).battle).not.toBeNull();
  });

  it("전원 기절한 파티로는 시작할 수 없다", () => {
    cid = addCreature(50, 0);
    db.prepare(`UPDATE creatures SET cur_hp = 0 WHERE id = ?`).run(cid);
    expect(err(() => startWild(db, ctx, acc, 1))?.code).toBe("party_fainted");
  });
});

describe("야생 전투 진행", () => {
  const play = (): WildResponse => {
    let r: WildResponse = { battle: null, events: [] };
    for (let i = 0; i < 40; i++) {
      r = actWild(db, ctx, acc, { kind: "move", slot: 0, turn: turnNow() });
      if (r.battle!.result) break;
    }
    return r;
  };

  it("이기면 경험치를 받고 체력·PP 가 저장되고 전투가 끝난다", () => {
    cid = addCreature(50, 0);
    startWild(db, ctx, acc, 1);
    const r = play();
    expect(r.battle!.result).toBe("win");
    expect((r.events as { type: string }[]).some((e) => e.type === "exp")).toBe(true);
    expect(getWild(db, ctx, acc).battle).toBeNull();
    const c = row(cid);
    expect(c.exp).toBeGreaterThan(FAKE_EXPERIENCE["medium-fast"][49]!);
    expect(c.cur_hp).not.toBeNull();
    expect(JSON.parse(c.moves_json!)[0].pp).toBeLessThan(35);
  });

  it("지면 파티가 회복되고 wiped 사건이 나온다", () => {
    cid = addCreature(1, 0);
    db.prepare(`UPDATE creatures SET cur_hp = 1 WHERE id = ?`).run(cid);
    startWild(db, { ...ctx, rng: rng(0) }, acc, 3); // 구간 3: 레벨 15~ 상대
    const r = play();
    expect(r.battle!.result).toBe("lose");
    expect((r.events as { type: string }[]).some((e) => e.type === "wiped")).toBe(true);
    expect(row(cid).cur_hp).toBeNull();
  });

  it("전투가 끝나도 파티 순서는 그대로다(기절한 1번이 뒤로 가지 않는다)", () => {
    cid = addCreature(50, 0);
    const second = addCreature(50, 1);
    db.prepare(`UPDATE creatures SET cur_hp = 0 WHERE id = ?`).run(cid);
    startWild(db, ctx, acc, 1);
    actWild(db, ctx, acc, { kind: "run", turn: turnNow() });
    const slot = (id: string) => (db.prepare(`SELECT party_slot AS s FROM creatures WHERE id = ?`).get(id) as { s: number }).s;
    expect([slot(cid), slot(second)]).toEqual([0, 1]);
  });

  it("도망: 속도가 같거나 빠르면 성공", () => {
    cid = addCreature(50, 0);
    startWild(db, ctx, acc, 1);
    const r = actWild(db, ctx, acc, { kind: "run", turn: turnNow() });
    expect(r.battle!.result).toBe("fled");
    expect((r.events as { type: string; ok?: boolean }[])[0]).toEqual({ type: "run", ok: true });
  });

  it("잘못된 행동은 400, 전투가 없으면 404", () => {
    expect(err(() => actWild(db, ctx, acc, { kind: "move", slot: 0, turn: turnNow() }))?.code).toBe("no_battle");
    cid = addCreature(50, 0);
    startWild(db, ctx, acc, 1);
    expect(err(() => actWild(db, ctx, acc, { kind: "move", slot: 9, turn: turnNow() }))?.code).toBe("invalid_action");
    expect(err(() => actWild(db, ctx, acc, { kind: "switch", to: 0, turn: turnNow() }))?.code).toBe("invalid_action");
    expect(err(() => actWild(db, ctx, acc, null))?.code).toBe("invalid_action");
  });
});

describe("재전송", () => {
  it("같은 턴 번호로 다시 보내면 한 번만 진행된다(409 stale_turn)", () => {
    cid = addCreature(5, 0); // 한 번에 끝나지 않게 낮은 레벨
    startWild(db, ctx, acc, 1);
    const t = turnNow();
    actWild(db, ctx, acc, { kind: "move", slot: 0, turn: t });
    const pp = JSON.parse(row(cid).moves_json ?? "null");
    expect(err(() => actWild(db, ctx, acc, { kind: "move", slot: 0, turn: t }))?.code).toBe("stale_turn");
    expect(pp).toBeNull(); // 아직 끝나지 않았으니 저장 전
    expect(getWild(db, ctx, acc).battle!.turn).toBe(t + 1);
  });
});

describe("포획", () => {
  const giveBalls = (n: number) => db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'poke-ball', ?)`).run(acc, n);
  const creatureCount = () => (db.prepare(`SELECT COUNT(*) AS n FROM creatures WHERE account_id = ?`).get(acc) as { n: number }).n;
  it("볼이 없으면 400, 모르는 볼이면 400", () => {
    cid = addCreature(50, 0);
    startWild(db, ctx, acc, 1);
    expect(err(() => actWild(db, ctx, acc, { kind: "ball", item: "poke-ball", turn: turnNow() }))?.code).toBe("no_ball");
    expect(err(() => actWild(db, ctx, acc, { kind: "ball", item: "dusk-ball", turn: turnNow() }))?.code).toBe("invalid_action");
  });
  it("잡으면 볼 하나를 쓰고 파티에 들어오며 전투가 끝난다", () => {
    cid = addCreature(50, 0);
    giveBalls(2);
    startWild(db, ctx, acc, 1);
    const r = actWild(db, ctx, acc, { kind: "ball", item: "poke-ball", turn: turnNow() });
    expect(r.battle!.result).toBe("caught");
    expect((r.events as { type: string }[]).map((e) => e.type)).toEqual(["ball", "shake", "caught"]);
    expect(creatureCount()).toBe(2);
    expect((db.prepare(`SELECT qty FROM player_bag WHERE account_id = ?`).get(acc) as { qty: number }).qty).toBe(1);
    expect(getWild(db, ctx, acc).battle).toBeNull();
  });
  it("야생 상대의 이로치(1/100) 값이 잡은 개체에 그대로 이어지고, 도감 이로치 칸이 채워진다", () => {
    cid = addCreature(50, 0);
    giveBalls(2);
    // rng(0): 모든 추첨이 0 → 이로치 상대. 보여 주는 값과 잡은 개체가 같아야 한다.
    const started = startWild(db, ctx, acc, 1);
    expect(started.battle!.enemy.shiny).toBe(true);
    actWild(db, ctx, acc, { kind: "ball", item: "poke-ball", turn: turnNow() });
    const caught = db.prepare(`SELECT shiny FROM creatures WHERE account_id = ? AND acquired_via = 'wild'`).get(acc) as { shiny: number };
    expect(caught.shiny).toBe(1);
  });
  it("이로치가 아닌 상대(추첨 값이 3 이상)는 일반 개체로 잡힌다", () => {
    cid = addCreature(50, 0);
    giveBalls(2);
    // 이로치 추첨만 50(=실패, 3% 밖)을 돌려주고, 포획 판정은 성공하도록 다른 호출은 0.
    const picky = { int: (n: number) => (n === 100 ? 50 : 0) };
    const started = startWild(db, { ...ctx, rng: picky }, acc, 1);
    expect(started.battle!.enemy.shiny).toBeUndefined();
    actWild(db, { ...ctx, rng: picky }, acc, { kind: "ball", item: "poke-ball", turn: turnNow() });
    const caught = db.prepare(`SELECT shiny FROM creatures WHERE account_id = ? AND acquired_via = 'wild'`).get(acc) as { shiny: number };
    expect(caught.shiny).toBe(0);
  });
  it("놓치면 볼은 줄고 상대가 공격하며 전투가 이어진다", () => {
    cid = addCreature(50, 0);
    giveBalls(1);
    startWild(db, ctx, acc, 1);
    const r = actWild(db, { ...ctx, rng: rng(65535) }, acc, { kind: "ball", item: "poke-ball", turn: turnNow() });
    expect(r.battle!.result).toBeNull();
    expect((r.events as { type: string }[]).map((e) => e.type).slice(0, 3)).toEqual(["ball", "shake", "broke"]);
    expect(creatureCount()).toBe(1);
    expect(r.battle!.balls).toEqual([]);
  });
});

describe("전투 중 회복 물건", () => {
  const give = (item: string, n: number) => db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?)`).run(acc, item, n);
  it("상처약을 쓰면 체력이 오르고 한 개 줄며 상대가 한 턴 공격한다", () => {
    cid = addCreature(50, 0);
    db.prepare(`UPDATE creatures SET cur_hp = 5 WHERE id = ?`).run(cid);
    give("potion", 2);
    startWild(db, ctx, acc, 1);
    const r = actWild(db, ctx, acc, { kind: "item", item: "potion", target: 0, turn: turnNow() });
    const types = (r.events as { type: string }[]).map((e) => e.type);
    expect(types[0]).toBe("item");
    expect(types).toContain("move"); // 상대의 공격
    const ev = r.events[0] as { healed: number };
    expect(ev.healed).toBe(20);
    expect(r.battle!.healItems).toEqual([{ item: "potion", nameKo: "상처약", count: 1 }]);
  });
  it("쓸 수 없으면(체력 가득) 400이고 물건은 줄지 않는다", () => {
    cid = addCreature(50, 0);
    give("potion", 1);
    startWild(db, ctx, acc, 1);
    expect(err(() => actWild(db, ctx, acc, { kind: "item", item: "potion", target: 0, turn: turnNow() }))?.code).toBe("full");
    expect((db.prepare(`SELECT qty FROM player_bag WHERE account_id = ?`).get(acc) as { qty: number }).qty).toBe(1);
    expect(err(() => actWild(db, ctx, acc, { kind: "item", item: "poke-ball", target: 0, turn: turnNow() }))?.code).toBe("invalid_action");
  });
});

describe("수록 범위 밖 종", () => {
  it("학습 목록이 없으면 몸통박치기(33)를 쓴다", () => {
    const t33 = { ...tackle, id: 33 };
    const m = { ...moves, moveById: new Map([[33, t33]]), learnsets: {} } as unknown as LoadedMoveData;
    expect(defaultMoves(m, 155, 5)).toEqual([{ moveId: 33, pp: 35, maxPp: 35 }]);
  });
});

describe("경험치 공식", () => {
  it("상대 레벨이 높을수록 많이, 원작 1배로 준다", () => {
    expect(expGain(64, 5, 5)).toBeGreaterThan(0);
    expect(expGain(64, 20, 5)).toBeGreaterThan(expGain(64, 5, 5));
    expect(expGain(64, 5, 50)).toBeLessThan(expGain(64, 5, 5));
    expect(expGain(100, 10, 10)).toBe(Math.floor((100 * 10) / 5) + 1);
    expect(expGain(100, 10, 10, 3)).toBe((Math.floor((100 * 10) / 5) + 1) * 3); // 배율 인자는 그대로 곱한다
  });
});

describe("④·⑤ 바다와 섬 출현표 (2026-11-23)", () => {
  const within = (t: { id: number; weight: number; min: number; max: number }[], lo: number, hi: number) =>
    t.every((e) => e.id >= 1 && e.id <= 649 && e.weight > 0 && e.min >= lo && e.max <= hi && e.min <= e.max);
  it("④ 는 바다 표만 있고(해변 풀숲 없음) Lv.34~40(2026-12-10 상향)", () => {
    expect(ENCOUNTERS[4]).toBeUndefined();
    expect(within(SEA_ENCOUNTERS[4]!, 34, 40)).toBe(true);
  });
  it("⑤ 는 바다 표와 섬 풀숲 표가 따로 있고 Lv.35~45", () => {
    expect(within(SEA_ENCOUNTERS[5]!, 35, 45)).toBe(true);
    expect(within(ENCOUNTERS[5]!, 35, 45)).toBe(true);
    expect(SEA_ENCOUNTERS[5]!.map((e) => e.id)).not.toEqual(ENCOUNTERS[5]!.map((e) => e.id));
  });
  it("모든 표가 8종 이상이고 종이 겹치지 않으며 1~5세대·레벨 범위가 맞다(출현표 다양화, 5세대 열기)", () => {
    // 연두(2세대 종이 나오는 구간 7~12)는 아래 따로 본다
    const JH = ["7", "8", "9", "10", "11", "12", "13", "14"];
    for (const t of [...Object.entries(ENCOUNTERS).filter(([k]) => !JH.includes(k)).map(([, v]) => v), ...Object.entries(SEA_ENCOUNTERS).filter(([k]) => !JH.includes(k)).map(([, v]) => v)]) {
      expect(t.length).toBeGreaterThanOrEqual(8);
      expect(new Set(t.map((e) => e.id)).size).toBe(t.length);
      expect(within(t, 1, 100)).toBe(true);
    }
    expect(within(ENCOUNTERS[1]!, 10, 14)).toBe(true);
    expect(within(ENCOUNTERS[2]!, 16, 22)).toBe(true);
  });
  it("연두 ④ 42번도로(10)·몰타르산 입구 방(11)·⑤ 은빛산(12): 8종 이상, 종 겹침 없음, 649번 이하, 레벨 범위, 바다·낚시 표", () => {
    const ranges: Record<string, [number, number]> = { "10": [26, 32], "11": [28, 34], "12": [34, 44] };
    for (const k of ["10", "11", "12"]) {
      const t = ENCOUNTERS[Number(k)]!;
      expect(t.length, k).toBeGreaterThanOrEqual(8);
      expect(new Set(t.map((e) => e.id)).size, k).toBe(t.length);
      expect(t.every((e) => e.id >= 1 && e.id <= 649 && e.weight > 0 && e.min >= ranges[k]![0] && e.max <= ranges[k]![1] && e.min <= e.max), k).toBe(true);
    }
    for (const k of [10, 11]) {
      expect(SEA_ENCOUNTERS[k]!.length).toBeGreaterThanOrEqual(4);
      expect(fishingTable(String(k))!.length).toBeGreaterThanOrEqual(3);
    }
    expect(SEA_ENCOUNTERS[12]).toBeUndefined();
  });
  it("쌍둥이섬 동굴(구간 6)은 땅 표와 물 표가 모두 있고 Lv.35~45", () => {
    expect(within(ENCOUNTERS[6]!, 35, 45)).toBe(true);
    expect(within(SEA_ENCOUNTERS[6]!, 35, 45)).toBe(true);
  });
  it("연두 ① 31번도로(구간 7)는 입구 수준 Lv.10~14(2026-12-10 상향)이고 2세대 종이 섞여 나온다(649번 이하)", () => {
    const t = ENCOUNTERS[7]!;
    expect(t.length).toBeGreaterThanOrEqual(8);
    expect(new Set(t.map((e) => e.id)).size).toBe(t.length);
    expect(t.every((e) => e.id >= 1 && e.id <= 649 && e.weight > 0 && e.min >= 10 && e.max <= 14 && e.min <= e.max)).toBe(true);
    expect(t.filter((e) => e.id > 151).length).toBeGreaterThanOrEqual(3);
    expect(SEA_ENCOUNTERS[7]).toBeUndefined();
  });
  it("연두 ② 32번도로(구간 8)는 원작 HGSS 종 그대로: 풀숲 Lv.16~22(2026-12-10 상향), 바다 왕눈해·누오·독파리, 낚시 잉어킹·왕눈해·침바루", () => {
    const g = ENCOUNTERS[8]!;
    expect(new Set(g.map((e) => e.id)).size).toBe(g.length);
    expect(g.map((e) => e.id)).toEqual(expect.arrayContaining([19, 23, 41, 69, 179, 187, 194])); // 원작 종은 유지(3~5세대 종이 더해졌다)
    expect(g.every((e) => e.weight > 0 && e.min >= 16 && e.max <= 22 && e.min <= e.max)).toBe(true);
    const sea = SEA_ENCOUNTERS[8]!;
    expect(sea.map((e) => e.id)).toEqual(expect.arrayContaining([72, 73, 195]));
    expect(sea.every((e) => e.weight > 0 && e.min <= e.max)).toBe(true);
    const fish = fishingTable("8")!;
    expect(fish.map((e) => e.id)).toEqual(expect.arrayContaining([72, 129, 211]));
    expect(fish).not.toBe(sea); // 낚시는 파도타기 표가 아니라 따로 둔 원작 낚시 표
  });
  it("연두 ③ 알프의 유적(구간 9)은 원작 네이티·스메그르·우파·누오를 주력으로 8~10종으로 다양화했고 ②(Lv.16~22)와 이어지는 Lv.20~32다(2026-12-10 상향)", () => {
    const g = ENCOUNTERS[9]!;
    expect(g.length).toBeGreaterThanOrEqual(8);
    expect(g.length).toBeLessThanOrEqual(15);
    expect(new Set(g.map((e) => e.id)).size).toBe(g.length);
    expect(g.every((e) => e.id >= 1 && e.id <= 649 && e.weight > 0 && e.min >= 22 && e.max <= 28 && e.min <= e.max)).toBe(true);
    const total = g.reduce((a, e) => a + e.weight, 0);
    const natu = g.find((e) => e.id === 177)!;
    expect(natu.weight / total).toBeGreaterThan(0.25); // 원작 풀숲 주력
    expect(g.find((e) => e.id === 235)).toBeDefined();
    const sea = SEA_ENCOUNTERS[9]!;
    expect(sea.length).toBeGreaterThanOrEqual(8);
    expect(new Set(sea.map((e) => e.id)).size).toBe(sea.length);
    expect(sea.every((e) => e.id >= 1 && e.id <= 649 && e.weight > 0 && e.min >= 22 && e.max <= 32 && e.min <= e.max)).toBe(true);
    const wooper = sea.find((e) => e.id === 194)!;
    const quag = sea.find((e) => e.id === 195)!;
    expect(wooper.weight).toBeGreaterThan(quag.weight);
    expect(quag.weight).toBeGreaterThan(sea.find((e) => e.id === 54)!.weight);
    const fish = fishingTable("9")!;
    expect(fish).not.toBe(sea);
    expect(fish.map((e) => e.id)).toEqual(expect.arrayContaining([60, 129]));
    expect(fish.every((e) => e.weight > 0 && e.min >= 20 && e.max <= 28 && e.min <= e.max)).toBe(true);
  });
  it("연두 유니온동굴 1층·지하 1층(13)·지하 2층(14): 원작 종 6종 이상, 649번 이하, 겹침 없음, Lv.18~24 / 24~30(2026-12-10 상향), 바다·낚시 표", () => {
    const ok = (t: { id: number; weight: number; min: number; max: number }[], lo: number, hi: number) =>
      new Set(t.map((e) => e.id)).size === t.length && t.every((e) => e.id >= 1 && e.id <= 649 && e.weight > 0 && e.min >= lo && e.max <= hi && e.min <= e.max);
    expect(ENCOUNTERS[13]!.length).toBeGreaterThanOrEqual(6);
    expect(ENCOUNTERS[14]!.length).toBeGreaterThanOrEqual(6);
    expect(ok(ENCOUNTERS[13]!, 18, 24)).toBe(true);
    expect(ok(ENCOUNTERS[14]!, 24, 30)).toBe(true);
    // 원작 종: 1층·지하 1층에 모래두지·꼬마돌·주뱃·우파·깨비참·롱스톤, 지하 2층에 롱스톤·골뱃도 나온다
    expect(ENCOUNTERS[13]!.map((e) => e.id)).toEqual(expect.arrayContaining([21, 27, 41, 74, 95, 194]));
    expect(ENCOUNTERS[14]!.map((e) => e.id)).toEqual(expect.arrayContaining([41, 42, 74, 95, 194]));
    // 롱스톤·골뱃은 드문 출현(주력 주뱃보다 확실히 낮다)
    expect(ENCOUNTERS[13]!.find((e) => e.id === 95)!.weight).toBeLessThan(ENCOUNTERS[13]!.find((e) => e.id === 41)!.weight / 3);
    // 골뱃은 진화 레벨(22) 이상에서만
    expect(ENCOUNTERS[14]!.find((e) => e.id === 42)!.min).toBeGreaterThanOrEqual(22);
    // 바다: 우파·왕눈해·셀러·잉어킹, 지하 2층은 누오(진화 레벨 20 이상)도
    expect(ok(SEA_ENCOUNTERS[13]!, 18, 24)).toBe(true);
    expect(ok(SEA_ENCOUNTERS[14]!, 24, 30)).toBe(true);
    expect(SEA_ENCOUNTERS[13]!.map((e) => e.id)).toEqual(expect.arrayContaining([72, 90, 129, 194]));
    expect(SEA_ENCOUNTERS[14]!.find((e) => e.id === 195)!.min).toBeGreaterThanOrEqual(20);
    for (const k of ["13", "14"]) {
      const fish = fishingTable(k)!;
      expect(fish).not.toBe(SEA_ENCOUNTERS[Number(k)]);
      expect(fish.map((e) => e.id)).toEqual(expect.arrayContaining([129, 194]));
      expect(fish.every((e) => e.weight > 0 && e.min <= e.max)).toBe(true);
    }
  });
  it("바다 표가 없는 구간으로는 바다 만남을 시작할 수 없다(③ 은 바다가 없다)", () => {
    addCreature(50, 0);
    expect(err(() => startWild(db, ctx, acc, 3, true))?.code).toBe("invalid_section");
    expect(err(() => startWild(db, ctx, acc, 4))?.code).toBe("invalid_section"); // ④ 풀숲 표는 없다
  });
});

describe("35번도로의 선택 트레이너", () => {
  it.each([
    ["jh-r35-angler", "낚시꾼 여울", [60, 118]],
    ["jh-r35-naturalist", "곤충채집 소담", [313, 314]],
  ] as const)("%s의 팀·전투 승리·다시 도전 불가를 확인한다", (id, nameKo, team) => {
    addCreature(22, 0);
    // 테스트 전용 강한 스타팅으로 전투 결과까지 빠르게 검증한다.
    const starter = data.speciesById.get(1)!;
    const speciesById = new Map(data.speciesById);
    speciesById.set(1, { ...starter, baseStats: { ...starter.baseStats, atk: 255, spe: 200 } });
    const strong = { ...ctx, data: { ...data, speciesById },
      moves: { ...moves, moveById: new Map([[1, { ...tackle, power: 180 }]]) } };
    const started = startTrainer(db, strong, acc, id).battle!;
    expect(started.trainer).toMatchObject({ id, nameKo });
    expect(started.enemy.speciesId).toBe(team[0]);
    const faced = new Set<number>();
    let result;
    for (let i = 0, battle = started; i < 12; i++) {
      faced.add(battle.enemy.speciesId);
      const last = actWild(db, strong, acc, { kind: "move", slot: 0, turn: battle.turn }).battle!;
      if (last.result) { result = last.result; break; }
      battle = last;
    }
    expect(result).toBe("win");
    expect([...faced]).toEqual(team);
    expect(getTrainers(db, acc)).toMatchObject({ defeated: [id], badges: [] });
    expect(err(() => startTrainer(db, strong, acc, id))?.code).toBe("already_defeated");
  });
});
