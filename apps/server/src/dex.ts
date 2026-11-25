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
export function markCaught(db: Database.Database, accountId: string, speciesId: number, nowMs: number = Date.now(), shiny = false): void {
  db.prepare(
    `INSERT INTO pokedex (account_id, species_id, seen_at_ms, caught_at_ms, shiny_caught_at_ms) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(account_id, species_id) DO UPDATE SET caught_at_ms = COALESCE(pokedex.caught_at_ms, excluded.caught_at_ms),
       shiny_caught_at_ms = COALESCE(pokedex.shiny_caught_at_ms, excluded.shiny_caught_at_ms)`,
  ).run(accountId, speciesId, nowMs, nowMs, shiny ? nowMs : null);
}

/** 도감 조회. 못 본 종은 이름·그림 정보를 보내지 않고, 본 종은 이름·타입, 잡은 종은 분류·키·몸무게·설명까지 보낸다. */
export function getDex(db: Database.Database, data: LoadedGameData, accountId: string): DexResponse {
  const rows = db.prepare(`SELECT species_id, caught_at_ms, shiny_caught_at_ms FROM pokedex WHERE account_id = ?`).all(accountId) as { species_id: number; caught_at_ms: number | null; shiny_caught_at_ms: number | null }[];
  const shinySet = new Set(rows.filter((r) => r.shiny_caught_at_ms !== null).map((r) => r.species_id));
  const state = new Map(rows.map((r) => [r.species_id, r.caught_at_ms !== null ? "caught" : "seen"] as const));
  const entries: DexEntry[] = [];
  let seen = 0;
  let caught = 0;
  let shinyCaught = 0;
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
      if (shinySet.has(sp.id)) shinyCaught++;
      entries.push({ ...base, ...(shinySet.has(sp.id) ? { shinyCaught: true } : {}), genus: sp.dex?.genus ?? "", heightDm: sp.dex?.heightDm ?? 0, weightHg: sp.dex?.weightHg ?? 0, flavor: sp.dex?.flavor ?? "" });
    } else entries.push(base);
  }
  return { total: entries.length, seen, caught, shinyCaught, entries };
}

export const DEX_PREVO_FIX = "dex-prevo-backfill";
/** 2세대를 열 때(MAX_GENERATION 1→2) 새로 도감에 들어온 2세대 종(피츄·삐 등 아기 포켓몬)만 채우는 보정 */
export const DEX_PREVO_FIX_GEN2 = "dex-prevo-backfill-gen2";

/**
 * 일회성 보정: 지금 가진 포켓몬(파티·박스)의 진화 전 종들을 도감에 "잡음"으로 채운다(체인 끝까지).
 * 마이그레이션 27 이 가진 종만 채웠기 때문. 이미 기록된 시각은 바꾸지 않고, 비었거나 "봄"뿐인 칸만 보정 시각으로 채운다.
 * 끝나면 data_fixes 에 표시해 다시 돌지 않는다. 게임 데이터가 없으면(null) 아무것도 하지 않고 다음 시작 때 다시 시도한다.
 * @returns 이번 호출에서 실제로 돌았으면 true
 */
export function backfillDexPrevos(
  db: Database.Database,
  data: LoadedGameData | null,
  nowMs: number = Date.now(),
  fix: string = DEX_PREVO_FIX,
  /** 이 세대 이상인 진화 전 종만 채운다(2세대 보정은 2). 기본 1 = 전부 */
  fromGeneration = 1,
): boolean {
  if (!data) return false;
  return db.transaction((): boolean => {
    if (db.prepare(`SELECT 1 FROM data_fixes WHERE name = ?`).get(fix)) return false;
    const owned = db.prepare(`SELECT DISTINCT account_id, species_id FROM creatures`).all() as { account_id: string; species_id: number }[];
    for (const { account_id, species_id } of owned) {
      const seen = new Set<number>([species_id]);
      let from = data.speciesById.get(species_id)?.evolvesFromId ?? null;
      while (from !== null && !seen.has(from)) {
        seen.add(from);
        if ((data.speciesById.get(from)?.generation ?? 1) >= fromGeneration) markCaught(db, account_id, from, nowMs);
        from = data.speciesById.get(from)?.evolvesFromId ?? null;
      }
    }
    db.prepare(`INSERT INTO data_fixes (name, applied_at_ms) VALUES (?, ?)`).run(fix, nowMs);
    return true;
  })();
}

/** 2세대 열기 보정: 가진 포켓몬의 진화 전 종 중 2세대 종만 채운다(1세대 쪽은 DEX_PREVO_FIX 가 이미 처리했다). */
export function backfillDexPrevosGen2(db: Database.Database, data: LoadedGameData | null, nowMs: number = Date.now()): boolean {
  return backfillDexPrevos(db, data, nowMs, DEX_PREVO_FIX_GEN2, 2);
}
