import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import { HM_ITEMS } from "@kant/shared";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { FIELD_MOVE_IDS, FieldMoveError } from "../src/fieldMove.js";
import { RockClimbWorld, rockClimbCheck } from "../src/rockClimb.js";
import { TRAINER_DEFS } from "../src/trainers.js";

const data = { speciesById: new Map([[66, { nameKo: "알통몬" }]]) } as unknown as LoadedGameData;
const CLIMB = FIELD_MOVE_IDS.rockclimb!;
// 암벽: (10,5)-(10,9) 세로 한 줄
const world = new RockClimbWorld([{ x0: 10, y0: 5, x1: 10, y1: 9 }]);

let db: ReturnType<typeof openDb>;
let acc: string;

const code = (pos: { x: number; y: number } | null, w: RockClimbWorld | null = world) => {
  try {
    rockClimbCheck(db, data, w, acc, pos);
  } catch (e) {
    return e instanceof FieldMoveError ? `${e.status} ${e.code}` : String(e);
  }
  return "ok";
};
const addBadge = () => db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'boulder', 0)`).run(acc);
const addCreature = (moves: { moveId: number }[]) =>
  db
    .prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
       VALUES ('c1', ?, 66, 10, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, 1, ?)`,
    )
    .run(acc, JSON.stringify(moves.map((m) => ({ ...m, pp: 5, maxPp: 5 }))));

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(acc);
});

describe("암벽오르기 필드 기술(2026-12-10)", () => {
  it("기술 번호 431 이고 비전머신 hm-rock-climb 과 같은 기술이다", () => {
    expect(CLIMB).toBe(431);
    expect(HM_ITEMS.find((h) => h.id === "hm-rock-climb")).toMatchObject({ moveId: 431, nameKo: "암벽오르기" });
  });
  it("관장 팔콘 보상에 비전머신이 들어 있다", () => {
    const leader = TRAINER_DEFS.find((t) => t.id === "jh-gym-leader")!;
    expect(leader.leader!.items.map((i) => i.item)).toContain("hm-rock-climb");
  });
  it("뱃지가 없으면 no_badge, 기술을 아는 파티 포켓몬이 없으면 no_move_pokemon", () => {
    addCreature([{ moveId: 1 }]);
    expect(code({ x: 10, y: 10 })).toBe("403 no_badge");
    addBadge();
    expect(code({ x: 10, y: 10 })).toBe("403 no_move_pokemon");
  });
  it("조건이 맞아도 위치를 모르거나 암벽에서 멀면 막고, 암벽 앞이면 쓸 수 있다", () => {
    addBadge();
    addCreature([{ moveId: CLIMB }]);
    expect(code(null)).toBe("400 no_position");
    expect(code({ x: 10, y: 20 })).toBe("400 too_far");
    expect(code({ x: 30, y: 7 })).toBe("400 too_far");
    expect(code({ x: 10, y: 10 })).toBe("ok"); // 아래 끝 바로 아래
    expect(code({ x: 10, y: 4 })).toBe("ok"); // 위 끝 바로 위
    expect(code({ x: 11, y: 7 })).toBe("ok"); // 옆
    expect(code({ x: 10, y: 10 }, null)).toBe("404 no_field");
  });
  it("싸우는 중이면 쓸 수 없다", () => {
    addBadge();
    addCreature([{ moveId: CLIMB }]);
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(code({ x: 10, y: 10 })).toBe("409 battle_active");
  });
});
