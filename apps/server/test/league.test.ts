import { beforeEach, describe, expect, it } from "vitest";
import type { MoveInfo } from "@kant/gamedata";
import type { LoadedGameData, LoadedMoveData, SpeciesData } from "@kant/gamedata";
import type { WildResponse } from "@kant/shared";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { healParty } from "../src/center.js";
import { LEAGUE_ORDER, hallList, leagueActiveAccounts, leagueFinish, leagueReset, leagueStep, leagueWin } from "../src/league.js";
import { TRAINER_DEFS, teamFor } from "../src/trainers.js";
import { WildError, actWild, getTrainers, getWild, startTrainer, type WildCtx } from "../src/wild.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

// 포켓몬리그 연전(사천왕 4명 + 챔피언)의 순서 강제·패배/이탈 시 처음부터·재처리 안전·기록. 장치는 gold-gym.test.ts 와 같고 종이 700번까지 있다.
const species: SpeciesData[] = Array.from({ length: 700 }, (_, i) => ({
  id: i + 1, nameKo: `종${i + 1}`, nameEn: `s${i + 1}`, generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const,
  evolvesFromId: null, evolutionChainId: i + 1, types: [1], baseStats: { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 }, abilities: { normal: [1], hidden: null },
}));
species[0]!.baseStats = { hp: 200, atk: 200, def: 200, spa: 200, spd: 200, spe: 200 }; // 시험 플레이어의 종(1번)만 아주 강하게: 연전 흐름을 보는 시험이라 전투 자체는 이기게 한다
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
const strongParty = () => [0, 1, 2, 3, 4, 5].forEach((i) => addCreature(99, i));
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as WildError;
  }
  return null;
};
const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE account_id = ?`).get(acc) as { n: number }).n;
function play(maxTurns = 400) {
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
const winRoom = (id: string) => {
  startTrainer(db, ctx, acc, id);
  const r = play();
  expect(r.last.battle!.result).toBe("win");
  return r;
};

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 100, 0)`).run(acc);
  ctx = { data, moves, rng: rng(0), now: () => 1_000_000 };
});

describe("포켓몬리그 표", () => {
  it("연전 순서는 일목 → 독수 → 시바 → 카렌 → 목호이고 팀은 고정이다(뱃지·도전자 레벨로 안 바뀐다)", () => {
    expect(LEAGUE_ORDER).toEqual(["league-will", "league-koga", "league-bruno", "league-karen", "league-lance"]);
    for (const id of LEAGUE_ORDER) {
      const def = TRAINER_DEFS.find((d) => d.id === id)!;
      expect(def.league!.index).toBe(LEAGUE_ORDER.indexOf(id));
      expect(def.teams).toHaveLength(1);
      expect(teamFor(def, 8, 99)).toEqual(def.teams[0]);
      expect(teamFor(def, 0, 1)).toEqual(def.teams[0]);
      expect(def.leader).toBeUndefined();
      expect(def.bonus).toBeUndefined();
      expect(def.requires).toBeUndefined(); // 순서는 league_runs 가 기준
    }
  });
});

describe("포켓몬리그 연전 규칙(서버 기준)", () => {
  it("순서를 건너뛸 수 없다: 도전 기록이 없으면 일목만 시작할 수 있고, 일목을 이기기 전엔 독수가 409 order_required", () => {
    strongParty();
    for (const [i, id] of LEAGUE_ORDER.slice(1).entries()) {
      const e = err(() => startTrainer(db, ctx, acc, id));
      expect([e?.status, e?.code, e?.extra], id).toEqual([409, "order_required", { needs: LEAGUE_ORDER[i] }]);
    }
    expect(getWild(db, ctx, acc).battle).toBeNull();
    expect(leagueStep(db, acc)).toBeNull();
    // 일목을 시작하면 도전이 시작되고(step 0), 아직 독수는 못 한다(전투 중이면 어차피 battle_active)
    startTrainer(db, ctx, acc, "league-will");
    expect(leagueStep(db, acc)).toBe(0);
    expect(getWild(db, ctx, acc).battle!.trainer).toMatchObject({ id: "league-will", total: 5 });
  });

  it("일목을 이기면 step 1: 독수는 열리고 일목 재도전·시바 건너뛰기는 거부된다. 보상·뱃지·trainer_defeats 기록은 없다", () => {
    strongParty();
    const { events } = winRoom("league-will");
    expect(events.find((e) => e.type === "reward")).toBeUndefined();
    expect(leagueStep(db, acc)).toBe(1);
    expect(getTrainers(db, acc).defeated).toEqual(["league-will"]);
    expect(count("trainer_defeats")).toBe(0);
    expect(count("badges")).toBe(0);
    expect(err(() => startTrainer(db, ctx, acc, "league-will"))?.code).toBe("already_defeated");
    expect(err(() => startTrainer(db, ctx, acc, "league-bruno"))?.extra).toEqual({ needs: "league-koga" });
    winRoom("league-koga");
    expect(getTrainers(db, acc).defeated).toEqual(["league-will", "league-koga"]);
    // 방 사이에 센터 회복 없이도 다음 방을 이어 싸운다(체력이 깎인 채로)
    expect(getWild(db, ctx, acc).battle).toBeNull();
  });

  it("끝까지 이기면 챔피언 목호 승리가 league_clears 에 한 번만 남고, 같은 승리를 재처리해도 늘지 않는다. 다시 도전하려면 리그를 나가야 한다", () => {
    strongParty();
    for (const id of LEAGUE_ORDER) {
      winRoom(id);
      db.prepare(`UPDATE creatures SET cur_hp = NULL WHERE account_id = ?`).run(acc); // 시험용: 가방 회복약을 쓴 것으로 치고 체력만 채운다(센터 회복이 아니라 연전은 이어진다)
    }
    expect(leagueStep(db, acc)).toBe(5);
    expect(count("league_clears")).toBe(1);
    expect(getTrainers(db, acc).defeated).toEqual(LEAGUE_ORDER);
    // 같은 승리를 다시 처리해도(재전송·재처리) 아무것도 늘지 않는다
    expect(leagueWin(db, acc, "league-lance", 5)).toBe(false);
    expect(leagueWin(db, acc, "league-will", 5)).toBe(false);
    expect(count("league_clears")).toBe(1);
    expect(err(() => actWild(db, ctx, acc, { kind: "move", slot: 0, turn: 1 }))?.code).toBe("no_battle");
    expect(err(() => startTrainer(db, ctx, acc, "league-will"))?.code).toBe("already_defeated"); // 아직 리그 안
    // 리그 밖으로 나가면(필드 위치 메시지) 끝나고, 다시 일목부터 도전할 수 있다
    expect(leagueReset(db, acc)).toBe(true);
    expect(leagueReset(db, acc)).toBe(false);
    winRoom("league-will");
    expect(leagueStep(db, acc)).toBe(1);
    expect(count("league_clears")).toBe(1);
  });

  it("지면 도전이 끝나고(전멸 처리는 기존 규칙) 일목부터 다시 해야 한다", () => {
    addCreature(5, 0);
    {
      startTrainer(db, ctx, acc, "league-will");
      const r = play();
      expect(r.last.battle!.result).toBe("lose");
      expect(r.events.some((e) => e.type === "wiped")).toBe(true);

    }
    expect(leagueStep(db, acc)).toBeNull();
    expect(getTrainers(db, acc).defeated).toEqual([]);
    expect(err(() => startTrainer(db, ctx, acc, "league-koga"))?.code).toBe("order_required");
  });

  it("중간에 패배하면(독수에게 짐) 앞 방 승리도 사라져 일목부터 다시", () => {
    strongParty();
    winRoom("league-will");
    // 파티를 약하게 바꿔 독수에게 진다
    db.prepare(`UPDATE creatures SET level = 5, exp = ? WHERE account_id = ?`).run(FAKE_EXPERIENCE["medium-fast"][4], acc);
    startTrainer(db, ctx, acc, "league-koga");
    expect(play().last.battle!.result).toBe("lose");
    expect(leagueStep(db, acc)).toBeNull();
    expect(err(() => startTrainer(db, ctx, acc, "league-koga"))?.code).toBe("order_required");
  });

  it("센터에서 회복하면 연전이 끝난다(회복 없이 이어 가는 규칙)", () => {
    strongParty();
    winRoom("league-will");
    expect(leagueStep(db, acc)).toBe(1);
    healParty(db, acc);
    expect(leagueStep(db, acc)).toBeNull();
    expect(getTrainers(db, acc).defeated).toEqual([]);
  });

  it("서버를 다시 켜도 도전 중인 계정을 기억한다(leagueActiveAccounts)", () => {
    strongParty();
    expect(leagueActiveAccounts(db).has(acc)).toBe(false);
    winRoom("league-will");
    expect(leagueActiveAccounts(db).has(acc)).toBe(true);
  });
});

describe("우승 보상과 명예의 전당 기록(챔피언로드 4단계)", () => {
  const clearAll = () => {
    for (const id of LEAGUE_ORDER) {
      winRoom(id);
      db.prepare(`UPDATE creatures SET cur_hp = NULL WHERE account_id = ?`).run(acc);
    }
  };
  const balance = () => (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(acc) as { b: number }).b;
  const masterBalls = () => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = 'master-ball'`).get(acc) as { qty: number } | undefined)?.qty ?? 0;

  it("첫 우승은 입력 20,000회 + 마스터볼 1개를 주고, 같은 승리를 재처리해도 한 번만 준다", () => {
    strongParty();
    clearAll();
    expect(balance()).toBe(100 + 20000);
    expect(masterBalls()).toBe(1);
    expect(leagueWin(db, acc, "league-lance", 9)).toBe(false); // 재처리
    expect(leagueWin(db, acc, "league-lance", 9)).toBe(false);
    expect(balance()).toBe(20100);
    expect(masterBalls()).toBe(1);
    expect(count("league_rewards")).toBe(1);
    expect(count("league_clears")).toBe(1);
  });

  it("두 번째 우승부터는 기록만 남고 보상은 없다", () => {
    strongParty();
    clearAll();
    expect(leagueFinish(db, acc)).toBe(true); // 전당 장면이 끝나면 도전이 끝난다
    expect(leagueFinish(db, acc)).toBe(false);
    clearAll();
    expect(count("league_clears")).toBe(2);
    expect(balance()).toBe(20100);
    expect(masterBalls()).toBe(1);
    const mine = hallList(db, data, acc).entries;
    expect(mine).toHaveLength(2);
    expect(mine.filter((e) => e.reward)).toHaveLength(1); // 보상은 첫 우승 줄에만
  });

  it("지거나 중간에 끝난 도전은 기록도 보상도 없고, leagueFinish 는 챔피언까지 이기지 않았으면 아무것도 안 한다", () => {
    strongParty();
    winRoom("league-will");
    expect(leagueFinish(db, acc)).toBe(false);
    expect(leagueStep(db, acc)).toBe(1);
    expect(count("league_clears")).toBe(0);
    expect(balance()).toBe(100);
    expect(masterBalls()).toBe(0);
  });

  it("전당 기록에는 우승 시각과 그때 파티(종·레벨·이로치·폼)가 남고, 다른 계정도 목록을 읽을 수 있다(보상은 내 기록에만)", async () => {
    addCreature(99, 0);
    db.prepare(`UPDATE creatures SET shiny = 1, form = 'alola' WHERE id = 'c0'`).run();
    for (const s of [1, 2, 3, 4, 5]) addCreature(99, s);
    db.prepare(`UPDATE creatures SET species_id = 25 WHERE id = 'c1'`).run();
    db.prepare(`UPDATE players SET trainer_name = '앨리스' WHERE id = ?`).run(acc);
    clearAll();
    const mine = hallList(db, data, acc).entries[0]!;
    expect(mine).toMatchObject({ name: "앨리스", clearedAtMs: 1_000_000, mine: true, reward: { input: 20000, items: [{ item: "master-ball", qty: 1 }] } });
    expect(mine.party).toHaveLength(6);
    expect(mine.party[0]).toEqual({ speciesId: 1, nameKo: "종1", level: 99, shiny: true, form: "alola" });
    expect(mine.party[1]).toMatchObject({ speciesId: 25, level: 99 });
    expect(mine.party[1]!.shiny).toBeUndefined();
    await createAccount(db, "bob", "password123", "player", 0);
    const bob = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'bob'`).get() as { id: string }).id;
    const seen = hallList(db, data, bob).entries;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ name: "앨리스", mine: false });
    expect(seen[0]!.reward).toBeUndefined();
    expect(seen[0]!.party).toHaveLength(6);
  });
});
