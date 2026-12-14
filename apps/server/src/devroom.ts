import type Database from "better-sqlite3";
import { MAX_GENERATION, type LoadedGameData } from "@kant/gamedata";
import { DEX_CERTIFICATE_ITEM, type DevroomCertResponse } from "@kant/shared";
import { dexRewards } from "./dex.js";
import { WildError } from "./wild.js";

/** 열린 세대(1~5) 도감 대상(환상 제외)을 전부 잡았는가. 세대 완성 보상과 같은 판정(`dexRewards`)을 쓴다. */
export function dexComplete(db: Database.Database, data: LoadedGameData, accountId: string): boolean {
  const gens = dexRewards(db, data, accountId);
  return gens.length === MAX_GENERATION && gens.every((g) => g.caught === g.total);
}

/**
 * 이스터에그 ③ 개발자 방: '만든 사람'에게 도감 완성 증서 받기. 서버가 도감을 다시 세어 판정하고,
 * 받음 기록과 증서 지급(player_items)을 한 트랜잭션에 넣는다. 이미 받았으면 `already: true` 로 아무것도 더 주지 않는다.
 * 미완성이면 409 not_complete.
 */
export function claimDevroomCertificate(db: Database.Database, data: LoadedGameData, accountId: string, nowMs: number): DevroomCertResponse {
  return db.transaction((): DevroomCertResponse => {
    if (db.prepare(`SELECT 1 FROM devroom_certificates WHERE account_id = ?`).get(accountId)) return { ok: true, already: true };
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new WildError(409, "battle_active");
    if (!dexComplete(db, data, accountId)) throw new WildError(409, "not_complete");
    db.prepare(`INSERT INTO devroom_certificates (account_id, claimed_at_ms) VALUES (?, ?)`).run(accountId, nowMs);
    db.prepare(`INSERT OR IGNORE INTO player_items (account_id, item, acquired_at_ms) VALUES (?, ?, ?)`).run(accountId, DEX_CERTIFICATE_ITEM, nowMs);
    return { ok: true, already: false };
  })();
}
