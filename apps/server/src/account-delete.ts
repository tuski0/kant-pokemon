import type Database from "better-sqlite3";

export type DeleteAccountResult = { ok: true; loginId: string } | { ok: false; error: "not_found" | "cannot_delete_admin" | "cannot_delete_self" };

/**
 * 참가자 계정과 딸린 데이터를 한 트랜잭션에서 모두 지운다(되돌릴 수 없다).
 * 운영자 계정과 요청자 본인은 지울 수 없다. 로그인 ID·트레이너 이름은 지운 뒤 다시 쓸 수 있다.
 * 초대 코드는 행을 남기고 used_by 만 비운다(used_at_ms 는 그대로라 코드는 재사용되지 않는다).
 */
export function deleteAccount(db: Database.Database, accountId: string, requesterId: string): DeleteAccountResult {
  if (accountId === requesterId) return { ok: false, error: "cannot_delete_self" };
  const acct = db.prepare(`SELECT login_id, role FROM accounts WHERE id = ?`).get(accountId) as
    | { login_id: string; role: string }
    | undefined;
  if (!acct) return { ok: false, error: "not_found" };
  if (acct.role !== "player") return { ok: false, error: "cannot_delete_admin" };

  db.transaction(() => {
    const run = (sql: string) => db.prepare(sql).run(...Array(sql.split("?").length - 1).fill(accountId));
    run(`UPDATE invite_codes SET used_by = NULL WHERE used_by = ?`);
    run(`DELETE FROM chat_global WHERE sender_id = ?`);
    run(`DELETE FROM chat_dm WHERE sender_id = ? OR recipient_id = ?`);
    run(`DELETE FROM chat_reads WHERE account_id = ? OR conversation = ?`);
    run(`DELETE FROM input_batches WHERE player_id = ?`);
    run(`DELETE FROM starter_offers WHERE account_id = ?`); // creatures 를 가리키므로 먼저
    run(`DELETE FROM creatures WHERE account_id = ?`);
    for (const t of ["sessions", "password_reset_codes", "box_opens", "actions", "player_items", "wild_battles", "player_bag", "shop_requests", "badges", "trainer_defeats", "red_defeats", "treasure_progress", "visited_towns"]) {
      run(`DELETE FROM ${t} WHERE account_id = ?`);
    }
    run(`DELETE FROM players WHERE id = ?`);
    run(`DELETE FROM accounts WHERE id = ?`);
  })();
  return { ok: true, loginId: acct.login_id };
}
