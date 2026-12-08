import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, SpeciesData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { processAction, validateActionPayload } from "../src/actions.js";
import { BoxOpenError, openBoxFor } from "../src/box-open.js";
import { buildRoster } from "../src/roster.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const species: SpeciesData[] = Array.from({ length: 12 }, (_, i) => ({
  id: i + 1, nameKo: `종${i + 1}`, nameEn: `s${i + 1}`, generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const,
  evolvesFromId: null, evolutionChainId: i + 1, types: [1], baseStats: { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 }, abilities: { normal: [1], hidden: null },
}));
const natures = [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }];
const data = {
  source: { repo: "f", ref: "f", generatedAt: "t" }, species, experience: FAKE_EXPERIENCE, types: [{ id: 1, identifier: "t", nameKo: "노말" }],
  abilities: [{ id: 1, identifier: "a", nameKo: "특성" }], natures, starters: [], towns: [{ generation: 1, nameKo: "태초마을" }], townCandidates: { "1": [1, 2, 3] },
  eggCandidates: [], review: [],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), natureById: new Map(natures.map((n) => [n.id, n])),
} as unknown as LoadedGameData;

/** rng(100) 은 50(알 5% 에 안 걸림, CD 25% 에도 안 걸림), 그 밖은 0. */
const creatureRng = (n: number) => (n === 100 ? 50 : 0);
/** rng(100) 이 0 이면 알 5% 에 걸린다. */
const eggRng = () => 0;

let db: ReturnType<typeof openDb>;
let owner: string;
let opener: string;

const setPlayer = (id: string, input: number, hasBox: boolean) =>
  db.prepare(`UPDATE players SET input_balance = ?, has_box = ?, progress_ms = 777 WHERE id = ?`).run(input, hasBox ? 1 : 0, id);
const player = (id: string) =>
  db.prepare(`SELECT input_balance AS input, has_box AS hasBox, progress_ms AS progress, eggs FROM players WHERE id = ?`).get(id) as {
    input: number; hasBox: number; progress: number; eggs: number;
  };
const count = (id: string) => (db.prepare(`SELECT COUNT(*) AS n FROM creatures WHERE account_id = ?`).get(id) as { n: number }).n;
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof BoxOpenError ? `${e.status} ${e.code}` : String(e);
  }
  return "ok";
};

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "owner", "password123", "player", 0);
  await createAccount(db, "opener", "password123", "player", 0);
  owner = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'owner'`).get() as { id: string }).id;
  opener = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'opener'`).get() as { id: string }).id;
  for (const id of [owner, opener]) db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(id);
});

describe("친구 상자 대신 열기(openBoxFor)", () => {
  it("연 사람 입력 1,000회가 줄고, 보상은 상자 주인이 받고, 주인의 상자와 타이머가 비워진다(주인 입력은 그대로)", () => {
    setPlayer(owner, 300, true);
    setPlayer(opener, 2500, false);
    const r = openBoxFor(db, data, opener, owner, creatureRng, 1000);
    expect(r.ownerName).toBe("owner");
    expect(r.inputBalance).toBe(1500);
    expect(r.reward.kind).toBe("creature");
    expect(player(opener)).toMatchObject({ input: 1500, hasBox: 0 });
    expect(player(owner)).toMatchObject({ input: 300, hasBox: 0, progress: 0 });
    expect(count(owner)).toBe(1);
    expect(count(opener)).toBe(0);
    if (r.reward.kind === "creature") expect([1, 2, 3]).toContain(r.reward.creature.speciesId); // 주인 마을 후보
  });
  it("알이 나오면 주인의 알이 늘고 연 사람은 입력만 줄어든다", () => {
    setPlayer(owner, 0, true);
    setPlayer(opener, 1000, false);
    const r = openBoxFor(db, data, opener, owner, eggRng, 1000);
    expect(r.reward.kind).toBe("egg");
    expect(player(owner).eggs).toBe(1);
    expect(player(opener)).toMatchObject({ input: 0, eggs: 0 });
    expect(count(owner)).toBe(0);
  });
  it("실패하면 아무것도 바뀌지 않는다: 자기 자신·없는 사람 400, 상자 없음 409, 입력 부족 400(잔액 포함)", () => {
    setPlayer(owner, 0, true);
    setPlayer(opener, 999, true);
    expect(code(() => openBoxFor(db, data, opener, opener, creatureRng))).toBe("400 invalid_target");
    expect(code(() => openBoxFor(db, data, opener, "nobody", creatureRng))).toBe("400 invalid_target");
    expect(code(() => openBoxFor(db, data, opener, owner, creatureRng))).toBe("400 not_enough_input");
    try {
      openBoxFor(db, data, opener, owner, creatureRng);
    } catch (e) {
      expect((e as BoxOpenError).inputBalance).toBe(999);
    }
    setPlayer(owner, 0, false);
    setPlayer(opener, 5000, false);
    expect(code(() => openBoxFor(db, data, opener, owner, creatureRng))).toBe("409 target_no_box");
    expect(player(opener).input).toBe(5000);
    expect(count(owner)).toBe(0);
  });
  it("관리자 계정은 대상이 아니다", async () => {
    await createAccount(db, "boss", "password123", "admin", 0);
    const boss = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'boss'`).get() as { id: string }).id;
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, has_box) VALUES (?, 0, 0, 1)`).run(boss);
    setPlayer(opener, 5000, false);
    expect(code(() => openBoxFor(db, data, opener, boss, creatureRng))).toBe("400 invalid_target");
  });
});

describe("액션 box.gift", () => {
  it("형식 검사: targetId 문자열 1~64자", () => {
    expect(validateActionPayload("box.gift", { targetId: "abc" })).toBe(true);
    expect(validateActionPayload("box.gift", {})).toBe(false);
    expect(validateActionPayload("box.gift", { targetId: 5 })).toBe(false);
    expect(validateActionPayload("box.gift", { targetId: "" })).toBe(false);
  });
  it("성공하면 응답에 결과가 들어가고 주인에게 알림·타이머 새로 읽기가 따라붙으며, 같은 seq 재전송은 다시 열지 않는다", () => {
    setPlayer(owner, 0, true);
    setPlayer(opener, 1500, false);
    const out = processAction(db, data, creatureRng, opener, 1, "box.gift", { targetId: owner }, 1000);
    expect(out.response).toMatchObject({ seq: 1, ok: true });
    expect(out.after?.refreshAccounts).toEqual([owner]);
    expect(out.after?.gift).toMatchObject({ to: owner, byName: "opener" });
    expect(player(opener).input).toBe(500);
    expect(count(owner)).toBe(1);

    const again = processAction(db, data, creatureRng, opener, 1, "box.gift", { targetId: owner }, 2000);
    expect(again.response).toEqual(out.response);
    expect(again.after).toBeUndefined();
    expect(player(opener).input).toBe(500);
    expect(count(owner)).toBe(1);
  });
  it("실패는 응답 오류로 돌려주고(번호를 소비), 알림은 없다", () => {
    setPlayer(owner, 0, false);
    setPlayer(opener, 5000, false);
    const out = processAction(db, data, creatureRng, opener, 1, "box.gift", { targetId: owner }, 1000);
    expect(out.response).toMatchObject({ seq: 1, ok: false, error: "target_no_box" });
    expect(out.after).toBeUndefined();
  });
});

describe("roster 의 상자 보유 표시", () => {
  it("대표 포켓몬이 있는 접속자에 hasBox 가 상자 보유 여부로 들어간다", () => {
    for (const id of [owner, opener]) {
      db.prepare(
        `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
         VALUES (?, ?, 1, 5, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, 0)`,
      ).run(`c-${id}`, id);
      db.prepare(`UPDATE players SET representative_creature_id = ? WHERE id = ?`).run(`c-${id}`, id);
    }
    setPlayer(owner, 0, true);
    setPlayer(opener, 0, false);
    const r = buildRoster(db, [owner, opener]);
    expect(r.map((p) => [p.name, p.hasBox]).sort()).toEqual([["opener", false], ["owner", true]]);
  });
});

describe("운영자가 정해 둔 다음 상자(box_picks)", () => {
  const pick = (id: string, ids: unknown) =>
    db.prepare(`INSERT INTO box_picks (account_id, species_ids, created_at_ms) VALUES (?, ?, 0)`).run(id, JSON.stringify(ids));
  const picks = () => (db.prepare(`SELECT COUNT(*) AS n FROM box_picks`).get() as { n: number }).n;

  it("정해 둔 후보에서 나오고(마을 후보 밖이어도), 알 확률에 걸려도 포켓몬이 나오며, 한 번 열리면 지워진다", () => {
    pick(owner, [9]);
    setPlayer(owner, 0, true);
    setPlayer(opener, 1000, false);
    const r = openBoxFor(db, data, opener, owner, eggRng, 1000);
    expect(r.reward.kind).toBe("creature");
    if (r.reward.kind === "creature") expect(r.reward.creature.speciesId).toBe(9);
    expect(player(owner).eggs).toBe(0);
    expect(picks()).toBe(0);
  });
  it("후보 중 아직 없는 종을 먼저 고른다", () => {
    pick(owner, [7, 8]);
    db.prepare(
      `INSERT INTO creatures (id, account_id, species_id, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms)
       VALUES ('x', ?, 7, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0)`,
    ).run(owner);
    setPlayer(owner, 0, true);
    setPlayer(opener, 1000, false);
    const r = openBoxFor(db, data, opener, owner, creatureRng, 1000);
    if (r.reward.kind === "creature") expect(r.reward.creature.speciesId).toBe(8);
    else throw new Error("포켓몬이 나와야 한다");
  });
  it("모르는 종만 적혀 있으면 평소처럼 마을 후보에서 고르고 행은 지운다", () => {
    pick(owner, [999]);
    setPlayer(owner, 0, true);
    setPlayer(opener, 1000, false);
    const r = openBoxFor(db, data, opener, owner, creatureRng, 1000);
    if (r.reward.kind === "creature") expect([1, 2, 3]).toContain(r.reward.creature.speciesId);
    expect(picks()).toBe(0);
  });
});
