import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import { HM_ITEMS } from "@kant/shared";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { FIELD_MOVE_IDS, fieldMove } from "../src/fieldMove.js";
import { ROCK_ENCOUNTER, ROCK_ENCOUNTER_RATE, ROCK_TICKET_MS, RockTickets } from "../src/rockSmash.js";
import { TRAINER_DEFS } from "../src/trainers.js";
import { ENCOUNTERS } from "../src/wild.js";

const data = { speciesById: new Map([[66, { nameKo: "알통몬" }]]) } as unknown as LoadedGameData;
const ROCK = FIELD_MOVE_IDS.rock!;

describe("바위깨기 필드 기술", () => {
  it("기술 번호 249 이고 비전머신 hm-rock-smash 와 같은 기술이다", () => {
    expect(ROCK).toBe(249);
    expect(HM_ITEMS.find((h) => h.id === "hm-rock-smash")?.moveId).toBe(ROCK);
  });
  it("관장 팔콘 보상에 비전머신이 들어 있다", () => {
    const leader = TRAINER_DEFS.find((t) => t.id === "jh-gym-leader")!;
    expect(leader.leader!.items.map((i) => i.item)).toContain("hm-rock-smash");
  });
  it("뱃지 1개와 파티의 바위깨기 포켓몬이 있으면 쓸 수 있다", async () => {
    const db = openDb(":memory:");
    runMigrations(db);
    await createAccount(db, "alice", "password123", "player", 0);
    const acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(acc);
    db.prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
       VALUES ('c1', ?, 66, 10, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, 1, ?)`,
    ).run(acc, JSON.stringify([{ moveId: ROCK, pp: 15, maxPp: 15 }]));
    expect(() => fieldMove(db, data, acc, "rock")).toThrow(/no_badge/);
    db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'zephyr', 0)`).run(acc);
    expect(fieldMove(db, data, acc, "rock")).toEqual({ ok: true, byNameKo: "알통몬" });
  });
});

describe("RockTickets (꼬마돌 만남 표)", () => {
  const rng = (v: number) => ({ int: () => v });
  it("확률 안이면 표를 주고, 밖이면 주지 않는다(약 30%)", () => {
    const t = new RockTickets(() => 0);
    expect(t.roll("a", rng(0))).toBe(true);
    expect(t.has("a")).toBe(true);
    expect(t.roll("b", rng(ROCK_ENCOUNTER_RATE * 1000))).toBe(false);
    expect(t.has("b")).toBe(false);
  });
  it("표는 시간이 지나면 무효이고, 다시 부수어 안 걸리면 지워진다", () => {
    let now = 0;
    const t = new RockTickets(() => now);
    t.roll("a", rng(0));
    now = ROCK_TICKET_MS;
    expect(t.has("a")).toBe(true);
    now = ROCK_TICKET_MS + 1;
    expect(t.has("a")).toBe(false);
    now = 0;
    t.roll("a", rng(0));
    t.roll("a", rng(999));
    expect(t.has("a")).toBe(false);
  });
  it("쓰면 한 번만 유효하다", () => {
    const t = new RockTickets(() => 0);
    t.roll("a", rng(0));
    t.consume("a");
    expect(t.has("a")).toBe(false);
  });
  it("튀어나오는 꼬마돌 레벨은 ③ 풀숲 꼬마돌과 같은 범위다", () => {
    const grass = ENCOUNTERS[9]!.find((e) => e.id === ROCK_ENCOUNTER.id)!;
    expect(ROCK_ENCOUNTER.min).toBe(grass.min);
    expect(ROCK_ENCOUNTER.max).toBe(grass.max);
  });
});

describe("괴력·폭포오르기 필드 기술(연두 ④, 2026-11-26)", () => {
  it("기술 번호 70·127 이고 비전머신 hm-strength·hm-waterfall 과 같은 기술이다", () => {
    expect(FIELD_MOVE_IDS.strength).toBe(70);
    expect(FIELD_MOVE_IDS.waterfall).toBe(127);
    expect(HM_ITEMS.find((h) => h.id === "hm-strength")?.moveId).toBe(70);
    expect(HM_ITEMS.find((h) => h.id === "hm-waterfall")?.moveId).toBe(127);
  });
  it("관장 팔콘 보상에 괴력·폭포오르기가 모두 들어 있다", () => {
    const leader = TRAINER_DEFS.find((t) => t.id === "jh-gym-leader")!;
    const items = leader.leader!.items.map((i) => i.item);
    expect(items).toContain("hm-strength");
    expect(items).toContain("hm-waterfall");
  });
});

describe("괴력·폭포오르기: 뱃지 없음·포켓몬 없음·쓸 수 있음 판정(바위깨기와 같은 구조)", () => {
  for (const [name, moveId, moveKey] of [["괴력", 70, "strength"], ["폭포오르기", 127, "waterfall"]] as const) {
    it(`${name}: 뱃지가 없으면 no_badge, 기술을 아는 파티 포켓몬이 없으면 no_move_pokemon, 둘 다 있으면 쓸 수 있다`, async () => {
      const db = openDb(":memory:");
      runMigrations(db);
      await createAccount(db, "alice", "password123", "player", 0);
      const acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
      db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(acc);
      const insert = (moves: unknown[]) =>
        db.prepare(
          `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
           VALUES ('c1', ?, 66, 10, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, 1, ?)`,
        ).run(acc, JSON.stringify(moves));
      insert([{ moveId: 1, pp: 35, maxPp: 35 }]); // 기술을 모른다
      expect(() => fieldMove(db, data, acc, moveKey)).toThrow(/no_badge/);
      db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'zephyr', 0)`).run(acc);
      expect(() => fieldMove(db, data, acc, moveKey)).toThrow(/no_move_pokemon/);
      db.prepare(`UPDATE creatures SET moves_json = ? WHERE id = 'c1'`).run(JSON.stringify([{ moveId, pp: 15, maxPp: 15 }]));
      expect(fieldMove(db, data, acc, moveKey)).toEqual({ ok: true, byNameKo: "알통몬" });
    });
  }
});
