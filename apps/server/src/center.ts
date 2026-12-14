import type Database from "better-sqlite3";
import { leagueReset } from "./league.js";

export class CenterError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

/** 포켓몬센터: 파티 전원의 체력·PP·상태이상을 무료로 회복한다. 전투 중에는 못 쓴다. */
export function healParty(db: Database.Database, accountId: string): { healed: number } {
  return db.transaction(() => {
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new CenterError(409, "battle_active");
    const rows = db.prepare(`SELECT id, moves_json FROM creatures WHERE account_id = ? AND party_slot IS NOT NULL`).all(accountId) as { id: string; moves_json: string | null }[];
    const upd = db.prepare(`UPDATE creatures SET cur_hp = NULL, status = NULL, moves_json = ? WHERE id = ?`);
    for (const r of rows) {
      const moves = r.moves_json ? (JSON.parse(r.moves_json) as { moveId: number; pp: number; maxPp: number }[]) : null;
      upd.run(moves ? JSON.stringify(moves.map((m) => ({ ...m, pp: m.maxPp }))) : null, r.id);
    }
    // 포켓몬리그 연전 중 센터에서 회복하면 도전이 끝난다(원작: 연전은 회복 없이 이어 간다)
    leagueReset(db, accountId);
    return { healed: rows.length };
  })();
}
