import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { FIELD_MOVE_IDS, FieldMoveError, fieldMove } from "../src/fieldMove.js";
import { partyMoveUserSpecies } from "../src/fly.js";

const data = { speciesById: new Map([[7, { nameKo: "풀이" }], [8, { nameKo: "물이" }]]) } as unknown as LoadedGameData;
const CUT = FIELD_MOVE_IDS.cut!;

let db: ReturnType<typeof openDb>;
let acc: string;

const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof FieldMoveError ? `${e.status} ${e.code}` : String(e);
  }
  return "ok";
};
const addCreature = (id: string, species: number, slot: number | null, moves: { moveId: number }[] | null) =>
  db
    .prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
       VALUES (?, ?, ?, 10, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, ?, ?)`,
    )
    .run(id, acc, species, slot, moves ? JSON.stringify(moves.map((m) => ({ ...m, pp: 5, maxPp: 5 }))) : null);
const addBadge = () => db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'boulder', 0)`).run(acc);
const cut = (...a: [] | [unknown]) => fieldMove(db, data, acc, a.length ? a[0] : "cut");

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(acc);
});

describe("fieldMove", () => {
  it("모르는 기술 이름은 400 invalid_move", () => {
    expect(code(() => cut("surf"))).toBe("400 invalid_move");
    expect(code(() => cut(undefined))).toBe("400 invalid_move");
    expect(code(() => cut("toString"))).toBe("400 invalid_move");
  });
  it("전투 중 409 battle_active", () => {
    addBadge();
    addCreature("c1", 7, 1, [{ moveId: CUT }]);
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(code(cut)).toBe("409 battle_active");
  });
  it("뱃지가 없으면 403 no_badge", () => {
    addCreature("c1", 7, 1, [{ moveId: CUT }]);
    expect(code(cut)).toBe("403 no_badge");
  });
  it("풀베기를 아는 파티 포켓몬이 없으면 403 no_move_pokemon(박스·기술 없음은 해당 없음)", () => {
    addBadge();
    addCreature("c1", 7, 1, [{ moveId: 1 }]);
    addCreature("c2", 7, 2, null);
    addCreature("c3", 8, null, [{ moveId: CUT }]);
    expect(code(cut)).toBe("403 no_move_pokemon");
  });
  it("성공하면 슬롯 순서상 첫 번째 포켓몬 이름을 돌려준다(기절해도 됨)", () => {
    addBadge();
    addCreature("c1", 7, 1, [{ moveId: 1 }]);
    addCreature("c2", 8, 3, [{ moveId: CUT }]);
    addCreature("c3", 7, 2, [{ moveId: CUT }]);
    db.prepare(`UPDATE creatures SET cur_hp = 0 WHERE id = 'c3'`).run();
    expect(cut()).toEqual({ ok: true, byNameKo: "풀이" });
    expect(partyMoveUserSpecies(db, acc, CUT)).toBe(7);
  });
  it("상태를 저장하지 않는다(여러 번 불러도 같다)", () => {
    addBadge();
    addCreature("c1", 7, 1, [{ moveId: CUT }]);
    expect(cut()).toEqual(cut());
  });
});

describe("POST /field-move 라우트", () => {
  it("로그인하지 않으면 거부한다", async () => {
    const app = buildApp(db, {});
    const r = await app.inject({ method: "POST", url: "/field-move", payload: { move: "cut" } });
    expect([401, 403]).toContain(r.statusCode);
  });
});
