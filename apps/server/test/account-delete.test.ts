import { beforeEach, describe, expect, it } from "vitest";
import type { LoginResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";

let db: ReturnType<typeof openDb>;
let app: ReturnType<typeof buildApp>;

const call = (method: "GET" | "POST" | "DELETE", url: string, token?: string, payload?: object) =>
  app.inject({ method, url, payload, headers: token ? { authorization: `Bearer ${token}` } : {} });
const loginAs = async (loginId: string) =>
  (await call("POST", "/auth/login", undefined, { loginId, password: "password123" })).json() as LoginResponse;
const count = (sql: string, ...p: unknown[]) => (db.prepare(sql).get(...p) as { n: number }).n;

let admin: LoginResponse;
let victim: LoginResponse;
let other: LoginResponse;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  app = buildApp(db);
  await createAccount(db, "admin", "password123", "admin");
  await createAccount(db, "victim", "password123", "player");
  await createAccount(db, "other", "password123", "player");
  admin = await loginAs("admin");
  victim = await loginAs("victim");
  other = await loginAs("other");
});

function seed(id: string, otherId: string, label: string) {
  const now = Date.now();
  db.prepare(`INSERT INTO players (id, last_input_sync_ms, trainer_name, trainer_name_key) VALUES (?, ?, ?, ?)`).run(id, now, label, label.toLowerCase());
  db.prepare(`INSERT INTO input_batches (player_id, batch_id, delta, accepted, created_at_ms) VALUES (?, 'b1', 1, 1, ?)`).run(id, now);
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot)
     VALUES (?, ?, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', ?, 0)`,
  ).run(`c-${id}`, id, now);
  db.prepare(`INSERT INTO starter_offers (account_id, candidates, chosen_creature_id, created_at_ms, updated_at_ms) VALUES (?, '[]', ?, ?, ?)`).run(id, `c-${id}`, now, now);
  db.prepare(`INSERT INTO box_opens (account_id, request_id, result_json, created_at_ms) VALUES (?, 'r', '{}', ?)`).run(id, now);
  db.prepare(`INSERT INTO actions (account_id, seq, kind, response_json, created_at_ms) VALUES (?, 1, 'k', '{}', ?)`).run(id, now);
  db.prepare(`INSERT INTO player_items (account_id, item, acquired_at_ms) VALUES (?, 'i', ?)`).run(id, now);
  db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', ?)`).run(id, now);
  db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'ball', 3)`).run(id);
  db.prepare(`INSERT INTO shop_requests (account_id, request_id, created_at_ms) VALUES (?, 'r', ?)`).run(id, now);
  db.prepare(`INSERT INTO password_reset_codes (account_id, code_hash, created_at_ms) VALUES (?, 'h', ?)`).run(id, now);
  db.prepare(`INSERT INTO chat_global (sender_id, client_message_id, body, created_at_ms) VALUES (?, ?, 'hi', ?)`).run(id, `g-${id}`, now);
  db.prepare(`INSERT INTO chat_dm (sender_id, recipient_id, pair_key, client_message_id, body, created_at_ms) VALUES (?, ?, 'p', ?, 'out', ?)`).run(id, otherId, `o-${id}`, now);
  db.prepare(`INSERT INTO chat_dm (sender_id, recipient_id, pair_key, client_message_id, body, created_at_ms) VALUES (?, ?, 'p', ?, 'in', ?)`).run(otherId, id, `i-${id}`, now);
  db.prepare(`INSERT INTO chat_reads (account_id, conversation, last_read_id) VALUES (?, 'global', 1)`).run(id);
  db.prepare(`INSERT INTO chat_reads (account_id, conversation, last_read_id) VALUES (?, ?, 1)`).run(otherId, id);
}

describe("DELETE /admin/accounts/:id", () => {
  it("removes the player and all related rows, keeps others", async () => {
    const vid = victim.account.id;
    const oid = other.account.id;
    seed(vid, oid, "Victim");
    seed(oid, vid, "Other");
    db.prepare(`INSERT INTO invite_codes (code, created_by, created_at_ms, used_by, used_at_ms) VALUES ('AAAAAAAA', ?, 1, ?, 2)`).run(admin.account.id, vid);

    expect((await call("DELETE", `/admin/accounts/${vid}`, admin.token)).statusCode).toBe(204);

    const bySender = ["chat_global"];
    const byAcct = ["sessions", "creatures", "starter_offers", "box_opens", "actions", "player_items", "wild_battles", "player_bag", "shop_requests", "password_reset_codes", "chat_reads"];
    for (const t of byAcct) expect(count(`SELECT COUNT(*) AS n FROM ${t} WHERE account_id = ?`, vid), t).toBe(0);
    for (const t of bySender) expect(count(`SELECT COUNT(*) AS n FROM ${t} WHERE sender_id = ?`, vid), t).toBe(0);
    expect(count(`SELECT COUNT(*) AS n FROM players WHERE id = ?`, vid)).toBe(0);
    expect(count(`SELECT COUNT(*) AS n FROM input_batches WHERE player_id = ?`, vid)).toBe(0);
    expect(count(`SELECT COUNT(*) AS n FROM accounts WHERE id = ?`, vid)).toBe(0);
    expect(count(`SELECT COUNT(*) AS n FROM chat_dm WHERE sender_id = ? OR recipient_id = ?`, vid, vid)).toBe(0);
    expect(count(`SELECT COUNT(*) AS n FROM chat_reads WHERE conversation = ?`, vid)).toBe(0);
    // 다른 사람의 데이터는 남는다.
    expect(count(`SELECT COUNT(*) AS n FROM chat_global WHERE sender_id = ?`, oid)).toBe(1);
    expect(count(`SELECT COUNT(*) AS n FROM creatures WHERE account_id = ?`, oid)).toBe(1);
    expect(count(`SELECT COUNT(*) AS n FROM players WHERE id = ?`, oid)).toBe(1);
    // 다른 사람이 보낸 채팅 중 삭제 계정과 오간 것은 사라지고(양방향), other 의 대화 기록 자체는 위 seed(other)가 만든 것이 victim 과 오간 것이다.
    expect(count(`SELECT COUNT(*) AS n FROM chat_dm`)).toBe(0);
    // 초대 코드는 남고 used_by 만 비며, 다시 쓸 수 없다.
    const row = db.prepare(`SELECT used_by, used_at_ms FROM invite_codes WHERE code = 'AAAAAAAA'`).get() as { used_by: string | null; used_at_ms: number };
    expect(row).toEqual({ used_by: null, used_at_ms: 2 });
    const re = await call("POST", "/auth/signup", undefined, { inviteCode: "AAAA-AAAA", loginId: "x1", password: "password123" });
    expect(re.statusCode).toBe(400);
  });

  it("keeps chat that does not involve the deleted player", async () => {
    const vid = victim.account.id;
    const oid = other.account.id;
    const now = Date.now();
    db.prepare(`INSERT INTO chat_global (sender_id, client_message_id, body, created_at_ms) VALUES (?, 'g1', 'hi', ?)`).run(oid, now);
    db.prepare(`INSERT INTO chat_dm (sender_id, recipient_id, pair_key, client_message_id, body, created_at_ms) VALUES (?, ?, 'p', 'd1', 'x', ?)`).run(oid, admin.account.id, now);
    await call("DELETE", `/admin/accounts/${vid}`, admin.token);
    expect(count(`SELECT COUNT(*) AS n FROM chat_global`)).toBe(1);
    expect(count(`SELECT COUNT(*) AS n FROM chat_dm`)).toBe(1);
  });

  it("rejects admin accounts, self, non-admins, unknown ids", async () => {
    const a = await call("DELETE", `/admin/accounts/${admin.account.id}`, admin.token);
    expect([a.statusCode, a.json().error]).toEqual([403, "cannot_delete_self"]);
    await createAccount(db, "admin2", "password123", "admin");
    const adm2 = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'admin2'`).get() as { id: string }).id;
    const b = await call("DELETE", `/admin/accounts/${adm2}`, admin.token);
    expect([b.statusCode, b.json().error]).toEqual([403, "cannot_delete_admin"]);
    expect((await call("DELETE", `/admin/accounts/${other.account.id}`, victim.token)).statusCode).toBe(403);
    expect((await call("DELETE", `/admin/accounts/${other.account.id}`)).statusCode).toBe(401);
    expect((await call("DELETE", `/admin/accounts/nope`, admin.token)).statusCode).toBe(404);
    expect(count(`SELECT COUNT(*) AS n FROM accounts`)).toBe(4);
  });

  it("invalidates the token and frees login id and trainer name", async () => {
    const vid = victim.account.id;
    seed(vid, other.account.id, "Victim");
    await call("DELETE", `/admin/accounts/${vid}`, admin.token);
    expect((await call("GET", "/auth/me", victim.token)).statusCode).toBe(401);
    expect((await call("POST", "/auth/login", undefined, { loginId: "victim", password: "password123" })).statusCode).toBe(401);
    await createAccount(db, "victim", "password123", "player");
    const again = await loginAs("victim");
    db.prepare(`INSERT INTO players (id, last_input_sync_ms, trainer_name, trainer_name_key) VALUES (?, 0, 'Victim', 'victim')`).run(again.account.id);
    expect(count(`SELECT COUNT(*) AS n FROM players WHERE trainer_name_key = 'victim'`)).toBe(1);
  });
});
