import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../src/accounts.js";
import { CenterError, healParty } from "../src/center.js";
import { openDb, runMigrations } from "../src/db/index.js";

let db: ReturnType<typeof openDb>;
let acc: string;
const add = (id: string, party: number | null, hp: number | null, status: string | null, moves: unknown[] | null) =>
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, box_no, box_slot, cur_hp, status, moves_json)
     VALUES (?, ?, 1, 5, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, ?, ?, ?, ?, ?, ?)`,
  ).run(id, acc, party, party === null ? 1 : null, party === null ? 0 : null, hp, status, moves ? JSON.stringify(moves) : null);
const get = (id: string) => db.prepare(`SELECT cur_hp, status, moves_json FROM creatures WHERE id = ?`).get(id) as { cur_hp: number | null; status: string | null; moves_json: string | null };

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});

describe("포켓몬센터", () => {
  it("파티의 체력·상태·PP 를 모두 회복한다", () => {
    add("a", 0, 0, "par", [{ moveId: 1, pp: 2, maxPp: 35 }]);
    add("b", 1, 3, null, null);
    expect(healParty(db, acc)).toEqual({ healed: 2 });
    expect(get("a")).toEqual({ cur_hp: null, status: null, moves_json: JSON.stringify([{ moveId: 1, pp: 35, maxPp: 35 }]) });
    expect(get("b").cur_hp).toBeNull();
  });
  it("박스 포켓몬은 그대로 두고, 전투 중에는 거부한다", () => {
    add("a", 0, 1, null, null);
    add("box", null, 1, "psn", null);
    healParty(db, acc);
    expect(get("box")).toMatchObject({ cur_hp: 1, status: "psn" });
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    let err: CenterError | null = null;
    try {
      healParty(db, acc);
    } catch (e) {
      err = e as CenterError;
    }
    expect([err?.status, err?.code]).toEqual([409, "battle_active"]);
  });
});
