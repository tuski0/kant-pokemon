import { describe, expect, it } from "vitest";
import { openDb, runMigrations, schemaVersion } from "../src/db/index.js";
import { migrations } from "../src/db/migrations.js";
import { getLastSeq, processAction } from "../src/actions.js";

const tables = (db: ReturnType<typeof openDb>) =>
  new Set((db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((r) => r.name));
const columns = (db: ReturnType<typeof openDb>, t: string) =>
  new Set((db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((r) => r.name));

describe("migrations", () => {
  it("새 DB: 1~49 이 모두 적용되고 두 번째 실행에서는 아무것도 다시 실행되지 않는다", () => {
    const db = openDb(":memory:");
    expect(runMigrations(db)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]);
    expect(schemaVersion(db)).toBe(49);
    expect(runMigrations(db)).toEqual([]);
    const names = db.prepare(`SELECT name FROM schema_migrations ORDER BY version`).all() as { name: string }[];
    expect(names.slice(9).map((r) => r.name)).toEqual(["party_and_pc_boxes", "chat", "actions", "repair_mac_branch_db", "trainer", "trainer_name", "player_items", "battle_state", "bag_items", "player_position", "creature_trade_origin", "reset_field_positions", "forgotten_moves", "badges_and_trainer_defeats", "visited_towns", "grant_hm_surf_to_leader_winners", "legendary_caught", "pokedex", "data_fixes", "shiny", "egg_hatches", "grant_rock_cd_to_leader_winners", "field_pickups_and_rock_smash", "waterfall_hm_for_falcon_winners", "gen2_starter_gift", "creature_form", "alph_puzzles", "alph_hidden_rooms", "box_picks", "dex_rewards", "berry_picks", "rock_climb_hm_for_falcon_winners", "league_runs_and_clears", "hall_of_fame", "event_gifts", "red_defeats", "devroom_certificates", "treasure_hunt", "rare_balls", "any_eggs"]);
    expect(tables(db).has("visited_towns")).toBe(true);
    expect(tables(db).has("badges")).toBe(true);
    expect(tables(db).has("trainer_defeats")).toBe(true);
    expect(columns(db, "players").has("action_seq")).toBe(true);
    expect(columns(db, "players").has("trainer")).toBe(true);
    expect(columns(db, "players").has("trainer_name")).toBe(true);
    expect(columns(db, "players").has("trainer_name_key")).toBe(true);
    expect(columns(db, "creatures").has("party_slot")).toBe(true);
    expect(tables(db).has("actions")).toBe(true);
    expect(tables(db).has("chat_global")).toBe(true);
  });

  it("맥 브랜치 DB(10=actions, 11=team)도 12~31 로 고쳐진다", () => {
    const db = openDb(":memory:");
    runMigrations(db, migrations.filter((m) => m.version <= 9));
    // 맥 브랜치의 10(actions)·11(team)을 그대로 흉내 낸다.
    db.exec(`ALTER TABLE players ADD COLUMN action_seq INTEGER NOT NULL DEFAULT 0`);
    db.exec(`CREATE TABLE actions (
      account_id TEXT NOT NULL REFERENCES accounts(id),
      seq INTEGER NOT NULL,
      kind TEXT NOT NULL,
      response_json TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      PRIMARY KEY (account_id, seq)
    )`);
    db.exec(`ALTER TABLE players ADD COLUMN team_json TEXT`);
    const rec = db.prepare(`INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)`);
    rec.run(10, "actions", "2026-11-19");
    rec.run(11, "team", "2026-11-19");

    // 기존 개체 8마리: 10번 규칙대로 대표(c3)가 파티 0번, 나머지는 획득 순서.
    db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES ('a1', 'u1', 'x', 'player', 1)`).run();
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, representative_creature_id) VALUES ('a1', 0, 0, 'c3')`).run();
    const ins = db.prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden,
         iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms)
       VALUES (?, 'a1', 1, 5, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', ?)`,
    );
    for (let i = 1; i <= 8; i++) ins.run(`c${i}`, i);

    expect(runMigrations(db)).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]);
    expect(schemaVersion(db)).toBe(49);
    expect(tables(db).has("chat_global")).toBe(true);
    expect(tables(db).has("chat_dm")).toBe(true);
    expect(tables(db).has("chat_reads")).toBe(true);
    expect(columns(db, "creatures").has("party_slot")).toBe(true);
    expect(columns(db, "players").has("team_json")).toBe(true); // 그대로 둔다

    const rows = db.prepare(`SELECT id, party_slot, box_no, box_slot FROM creatures ORDER BY id`).all() as {
      id: string;
      party_slot: number | null;
      box_no: number | null;
      box_slot: number | null;
    }[];
    const by: Record<string, (typeof rows)[number]> = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by.c3!.party_slot).toBe(0);
    expect([by.c1!.party_slot, by.c2!.party_slot, by.c4!.party_slot, by.c5!.party_slot, by.c6!.party_slot]).toEqual([1, 2, 3, 4, 5]);
    expect([by.c7!, by.c8!].map((r) => [r.box_no, r.box_slot])).toEqual([
      [1, 0],
      [1, 1],
    ]);
    // 큐가 동작한다: 번호 1 처리 -> 같은 번호 재전송은 저장된 응답.
    const first = processAction(db, {} as never, () => 0, "a1", 1, "input.sync", { delta: 0 });
    expect(first.response.ok).toBe(true);
    expect(getLastSeq(db, "a1")).toBe(1);
    expect(processAction(db, {} as never, () => 0, "a1", 1, "input.sync", { delta: 0 }).response).toEqual(first.response);
    expect(runMigrations(db)).toEqual([]);
  });

  it("14번 DB 에 15번이 적용되고 기존 행이 유지되며, 다시 실행해도 안전하다", () => {
    const db = openDb(":memory:");
    runMigrations(db, migrations.filter((m) => m.version <= 14));
    db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES ('a1', 'u1', 'x', 'player', 1)`).run();
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer) VALUES ('a1', 5, 0, 'red')`).run();
    expect(runMigrations(db)).toEqual([15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]);
    expect(columns(db, "players").has("trainer_name")).toBe(true);
    expect(db.prepare(`SELECT input_balance, trainer, trainer_name FROM players WHERE id = 'a1'`).get()).toEqual({ input_balance: 5, trainer: "red", trainer_name: null });
    // 같은 키는 UNIQUE 로 막히고 NULL 은 여럿 허용.
    db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES ('a2', 'u2', 'x', 'player', 1)`).run();
    db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES ('a2', 0, 0)`).run();
    db.prepare(`UPDATE players SET trainer_name_key = 'k' WHERE id = 'a1'`).run();
    expect(() => db.prepare(`UPDATE players SET trainer_name_key = 'k' WHERE id = 'a2'`).run()).toThrow();
    expect(migrations.find((m) => m.version === 15)).toBeDefined();
    migrations.find((m) => m.version === 15)!.up(db);
  });
  it("25번: 이미 관장 웅을 이긴 계정에만 파도타기 비전머신을 한 개 주고, 다시 실행해도 늘지 않는다", () => {
    const db = openDb(":memory:");
    runMigrations(db, migrations.filter((m) => m.version <= 24));
    const acc = db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES (?, ?, 'x', 'player', 1)`);
    acc.run("won", "won");
    acc.run("lost", "lost");
    db.prepare(`INSERT INTO trainer_defeats (account_id, trainer_id, defeated_at_ms) VALUES ('won', 'tc-gym-leader', 1), ('lost', 'tc-gym-2', 1)`).run();
    expect(runMigrations(db)).toEqual([25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]);
    const bag = (id: string) => db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = 'hm-surf'`).get(id) as { qty: number } | undefined;
    expect(bag("won")?.qty).toBe(1);
    expect(bag("lost")).toBeUndefined();
    expect(runMigrations(db)).toEqual([]);
    expect(bag("won")?.qty).toBe(1);
  });
  it("31번: 이미 관장 웅을 이긴 계정에만 바위 CD(tm-157)를 한 개 주고, 이미 가진 수는 건드리지 않으며 다시 실행해도 늘지 않는다", () => {
    const db = openDb(":memory:");
    runMigrations(db, migrations.filter((m) => m.version <= 30));
    const acc = db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES (?, ?, 'x', 'player', 1)`);
    acc.run("won", "won");
    acc.run("lost", "lost");
    acc.run("had", "had");
    db.prepare(`INSERT INTO trainer_defeats (account_id, trainer_id, defeated_at_ms) VALUES ('won', 'tc-gym-leader', 1), ('had', 'tc-gym-leader', 1), ('lost', 'tc-gym-2', 1)`).run();
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES ('had', 'tm-157', 3)`).run();
    expect(runMigrations(db)).toEqual([31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]);
    const bag = (id: string) => db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = 'tm-157'`).get(id) as { qty: number } | undefined;
    expect(bag("won")?.qty).toBe(1);
    expect(bag("had")?.qty).toBe(3);
    expect(bag("lost")).toBeUndefined();
    expect(runMigrations(db)).toEqual([]);
    migrations.find((m) => m.version === 31)!.up(db); // 억지로 다시 실행해도 늘지 않는다
    expect(bag("won")?.qty).toBe(1);
  });
});

describe("migration 32 (줍기 표·바위깨기 비전머신)", () => {
  it("field_pickups 표가 생기고, 팔콘을 이긴 계정에만 바위깨기 비전머신을 한 번 준다", () => {
    const db = openDb(":memory:");
    runMigrations(db, migrations.filter((m) => m.version <= 31));
    const acc = db.prepare(`INSERT INTO accounts (id, login_id, password_hash, role, created_at_ms) VALUES (?, ?, 'x', 'player', 1)`);
    acc.run("won", "won");
    acc.run("lost", "lost");
    db.prepare(`INSERT INTO trainer_defeats (account_id, trainer_id, defeated_at_ms) VALUES ('won', 'jh-gym-leader', 1), ('lost', 'tc-gym-leader', 1)`).run();
    expect(runMigrations(db)).toEqual([32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]);
    expect(tables(db).has("field_pickups")).toBe(true);
    const bag = (id: string) => db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = 'hm-rock-smash'`).get(id) as { qty: number } | undefined;
    expect(bag("won")?.qty).toBe(1);
    expect(bag("lost")).toBeUndefined();
    migrations.find((m) => m.version === 32)!.up(db); // 억지로 다시 실행해도 늘지 않는다
    expect(bag("won")?.qty).toBe(1);
    const fall = (id: string) => db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = 'hm-waterfall'`).get(id) as { qty: number } | undefined;
    expect(fall("won")?.qty).toBe(1); // 33: 이미 팔콘을 이긴 계정에 폭포오르기 비전머신
    expect(fall("lost")).toBeUndefined();
    migrations.find((m) => m.version === 33)!.up(db);
    expect(fall("won")?.qty).toBe(1);
    // 37: 숨은 방 열림 표와, 이미 팔콘을 이긴 계정에 플래시 CD(tm-148) 1장
    expect(tables(db).has("alph_hidden_rooms")).toBe(true);
    const flash = (id: string) => db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = 'tm-148'`).get(id) as { qty: number } | undefined;
    expect(flash("won")?.qty).toBe(1);
    expect(flash("lost")).toBeUndefined();
    migrations.find((m) => m.version === 37)!.up(db);
    expect(flash("won")?.qty).toBe(1);
    // 41: 이미 팔콘을 이긴 계정에 암벽오르기 비전머신 1개(다시 실행해도 늘지 않는다)
    const climb = (id: string) => db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = 'hm-rock-climb'`).get(id) as { qty: number } | undefined;
    expect(climb("won")?.qty).toBe(1);
    expect(climb("lost")).toBeUndefined();
    migrations.find((m) => m.version === 41)!.up(db);
    expect(climb("won")?.qty).toBe(1);
  });
});
