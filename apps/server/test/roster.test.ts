import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { buildRoster } from "../src/roster.js";

let db: ReturnType<typeof openDb>;
let ids: Record<string, string>;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  ids = {};
  for (const n of ["alice", "bob", "carol"]) {
    await createAccount(db, n, "password123", "player", 0);
    ids[n] = (db.prepare(`SELECT id FROM accounts WHERE login_id = ?`).get(n) as { id: string }).id;
  }
});
const rep = (who: string, species: number, name: string | null) => {
  const cid = `c-${who}`;
  db.prepare(`INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms) VALUES (?, ?, ?, 5, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0)`).run(cid, ids[who], species);
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer_name, representative_creature_id) VALUES (?, 0, 0, ?, ?)`).run(ids[who], name, cid);
};

describe("roster", () => {
  it("접속 중이고 대표 포켓몬이 있는 사람만, 이름과 도감 번호로 돌려준다", () => {
    rep("alice", 25, "앨리스");
    rep("bob", 4, null); // 이름이 없으면 로그인 ID
    expect(buildRoster(db, [ids.alice!, ids.bob!, ids.carol!])).toEqual([
      { id: ids.alice, name: "앨리스", speciesId: 25, hasBox: false },
      { id: ids.bob, name: "bob", speciesId: 4, hasBox: false },
    ]);
    expect(buildRoster(db, [ids.alice!])).toHaveLength(1);
    expect(buildRoster(db, [])).toEqual([]);
  });
  it("대표가 이로치면 shiny: true 를 보내고 아니면 필드를 뺀다(친구 창 그림)", () => {
    rep("alice", 25, "앨리스");
    rep("bob", 4, "밥");
    db.prepare(`UPDATE creatures SET shiny = 1 WHERE id = 'c-alice'`).run();
    expect(buildRoster(db, [ids.alice!, ids.bob!])).toEqual([
      { id: ids.bob, name: "밥", speciesId: 4, hasBox: false },
      { id: ids.alice, name: "앨리스", speciesId: 25, hasBox: false, shiny: true },
    ]);
  });
  it("대표가 안농이면 글자 모양도 보낸다(친구 창 그림)", () => {
    rep("alice", 201, "앨리스");
    db.prepare(`UPDATE creatures SET form = 'k' WHERE id = 'c-alice'`).run();
    expect(buildRoster(db, [ids.alice!])).toEqual([{ id: ids.alice, name: "앨리스", speciesId: 201, hasBox: false, form: "k" }]);
  });
});
