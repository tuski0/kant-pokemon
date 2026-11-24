import type Database from "better-sqlite3";
import { MAX_GENERATION, type LoadedGameData } from "@kant/gamedata";
import type { DexEntry, DexResponse } from "@kant/shared";

export const DEX_PATH = "/pokedex";

/** 이 계정이 종을 "봤다"고 기록한다(이미 있으면 그대로). 야생·트레이너·관장·대전 상대를 만났을 때. */
export function markSeen(db: Database.Database, accountId: string, speciesId: number, nowMs: number = Date.now()): void {
  db.prepare(`INSERT OR IGNORE INTO pokedex (account_id, species_id, seen_at_ms, caught_at_ms) VALUES (?, ?, ?, NULL)`).run(accountId, speciesId, nowMs);
}

/**
 * "잡았다"고 기록한다(봄도 함께). 포획·상자·스타팅·교환으로 받음·진화한 뒤의 종.
 * 이미 본 종이면 잡은 시각만 채우고, 이미 잡은 종이면 아무것도 바꾸지 않는다.
 */
export function markCaught(db: Database.Database, accountId: string, speciesId: number, nowMs: number = Date.now()): void {
  db.prepare(
    `INSERT INTO pokedex (account_id, species_id, seen_at_ms, caught_at_ms) VALUES (?, ?, ?, ?)
     ON CONFLICT(account_id, species_id) DO UPDATE SET caught_at_ms = COALESCE(pokedex.caught_at_ms, excluded.caught_at_ms)`,
  ).run(accountId, speciesId, nowMs, nowMs);
}

/** 도감 조회. 못 본 종은 이름·그림 정보를 보내지 않고, 본 종은 이름·타입, 잡은 종은 분류·키·몸무게·설명까지 보낸다. */
export function getDex(db: Database.Database, data: LoadedGameData, accountId: string): DexResponse {
  const rows = db.prepare(`SELECT species_id, caught_at_ms FROM pokedex WHERE account_id = ?`).all(accountId) as { species_id: number; caught_at_ms: number | null }[];
  const state = new Map(rows.map((r) => [r.species_id, r.caught_at_ms !== null ? "caught" : "seen"] as const));
  const entries: DexEntry[] = [];
  let seen = 0;
  let caught = 0;
  for (const sp of data.species) {
    if (sp.generation > MAX_GENERATION) continue;
    const st = state.get(sp.id);
    if (!st) {
      entries.push({ id: sp.id, status: "unseen" });
      continue;
    }
    seen++;
    const base: DexEntry = {
      id: sp.id,
      status: st,
      nameKo: sp.nameKo,
      types: sp.types.map((t) => ({ id: t, nameKo: data.typeById.get(t)?.nameKo ?? "?" })),
    };
    if (st === "caught") {
      caught++;
      entries.push({ ...base, genus: sp.dex?.genus ?? "", heightDm: sp.dex?.heightDm ?? 0, weightHg: sp.dex?.weightHg ?? 0, flavor: sp.dex?.flavor ?? "" });
    } else entries.push(base);
  }
  return { total: entries.length, seen, caught, entries };
}
