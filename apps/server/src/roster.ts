import type Database from "better-sqlite3";
import type { RosterEntry } from "@kant/shared";
import { redBeaten } from "./red.js";

/** 접속 중인 플레이어들의 이름과 대표 포켓몬(대표가 없는 사람은 뺀다). */
export function buildRoster(db: Database.Database, onlineIds: string[]): RosterEntry[] {
  if (onlineIds.length === 0) return [];
  const q = db.prepare(
    `SELECT a.id AS id, COALESCE(p.trainer_name, a.login_id) AS name, c.species_id AS speciesId, c.form AS form, c.shiny AS shiny, p.has_box AS hasBox
       FROM accounts a
       JOIN players p ON p.id = a.id
       JOIN creatures c ON c.id = p.representative_creature_id AND c.account_id = a.id
      WHERE a.id = ? AND a.role = 'player'`,
  );
  const out: RosterEntry[] = [];
  for (const id of onlineIds) {
    const r = q.get(id) as (Omit<RosterEntry, "hasBox" | "form" | "shiny"> & { hasBox: number; form: string | null; shiny: number }) | undefined;
    if (r) {
      const { form, shiny, ...rest } = r;
      out.push({ ...rest, hasBox: r.hasBox === 1, ...(form ? { form } : {}), ...(shiny === 1 ? { shiny: true } : {}), ...(redBeaten(db, id) ? { redBeaten: true as const } : {}) });
    }
  }
  return out.sort((x, y) => x.name.localeCompare(y.name, "ko"));
}
