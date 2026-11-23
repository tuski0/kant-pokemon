import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { FIELD_MOVE_IDS, FieldMoveError } from "../src/fieldMove.js";
import { SurfState, SurfWorld } from "../src/surf.js";

const data = { speciesById: new Map([[7, { nameKo: "물이" }]]) } as unknown as LoadedGameData;
const SURF = FIELD_MOVE_IDS.surf!;
// 0~2 줄: 땅(.) 3 칸 뒤 물(~) 3 칸
const world = new SurfWorld(["...~~~", "...~~~", "######"]);

let db: ReturnType<typeof openDb>;
let acc: string;
let pos: { x: number; y: number } | null;
let surf: SurfState;

const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof FieldMoveError ? `${e.status} ${e.code}` : String(e);
  }
  return "ok";
};
const addBadge = () => db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'boulder', 0)`).run(acc);
const addCreature = (moves: { moveId: number }[] | null) =>
  db
    .prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
       VALUES ('c1', ?, 7, 10, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, 1, ?)`,
    )
    .run(acc, moves ? JSON.stringify(moves.map((m) => ({ ...m, pp: 5, maxPp: 5 }))) : null);
const ready = () => {
  addBadge();
  addCreature([{ moveId: SURF }]);
};

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(acc);
  pos = { x: 2, y: 0 };
  surf = new SurfState(world, () => pos);
});

describe("SurfState.board (올라타기)", () => {
  it("뱃지가 없으면 403 no_badge, 파도타기를 아는 파티 포켓몬이 없으면 403 no_move_pokemon", () => {
    addCreature([{ moveId: SURF }]);
    expect(code(() => surf.board(db, data, acc, { x: 3, y: 0 }))).toBe("403 no_badge");
    addBadge();
    db.prepare(`UPDATE creatures SET moves_json = NULL`).run();
    expect(code(() => surf.board(db, data, acc, { x: 3, y: 0 }))).toBe("403 no_move_pokemon");
  });
  it("조건이 맞고 바로 앞이 물이면 올라타고, 쓴 포켓몬 이름을 돌려준다", () => {
    ready();
    expect(surf.board(db, data, acc, { x: 3, y: 0 })).toEqual({ ok: true, byNameKo: "물이" });
    expect(surf.active(acc)).toBe(true);
  });
  it("물이 아닌 칸·잘못된 칸·먼 칸·위치를 모르는 경우는 거부한다", () => {
    ready();
    expect(code(() => surf.board(db, data, acc, { x: 1, y: 0 }))).toBe("400 not_water");
    expect(code(() => surf.board(db, data, acc, { x: "a", y: 0 }))).toBe("400 invalid_target");
    expect(code(() => surf.board(db, data, acc, null))).toBe("400 invalid_target");
    expect(code(() => surf.board(db, data, acc, { x: 5, y: 1 }))).toBe("400 too_far");
    pos = null;
    expect(code(() => surf.board(db, data, acc, { x: 3, y: 0 }))).toBe("400 no_position");
    expect(surf.active(acc)).toBe(false);
  });
  it("전투 중이면 409 battle_active", () => {
    ready();
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(code(() => surf.board(db, data, acc, { x: 3, y: 0 }))).toBe("409 battle_active");
  });
  it("지도 자료가 없으면 404 no_field", () => {
    ready();
    expect(code(() => new SurfState(null, () => pos).board(db, data, acc, { x: 3, y: 0 }))).toBe("404 no_field");
  });
});

describe("SurfState 내리기·바다 만남", () => {
  it("물 칸에 서 있고 파도타기 중일 때만 바다 야생을 만날 수 있다", () => {
    ready();
    expect(surf.seaEncounterOk(acc)).toBe(false); // 아직 타지 않음
    pos = { x: 3, y: 0 };
    surf.board(db, data, acc, { x: 3, y: 0 });
    expect(surf.seaEncounterOk(acc)).toBe(true);
    pos = { x: 2, y: 0 }; // 위치가 땅이면 안 된다
    expect(surf.seaEncounterOk(acc)).toBe(false);
  });
  it("물이 아닌 칸 보고를 받으면 내린다(물 칸 보고는 유지)", () => {
    ready();
    pos = { x: 3, y: 0 };
    surf.board(db, data, acc, { x: 3, y: 0 });
    surf.observe(acc, 4, 1);
    expect(surf.active(acc)).toBe(true);
    surf.observe(acc, 2, 1);
    expect(surf.active(acc)).toBe(false);
  });
  it("접속이 끊기면 잊는다", () => {
    ready();
    surf.board(db, data, acc, { x: 3, y: 0 });
    surf.forget(acc);
    expect(surf.active(acc)).toBe(false);
  });
});
