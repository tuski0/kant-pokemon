import type Database from "better-sqlite3";
import type { LoadedGameData } from "@kant/gamedata";
import { STARTER_LEVEL, type Candidate, type Creature, type GiftResponse } from "@kant/shared";
import { StarterError, cryptoRandomInt, insertCreature, toCreature, type RandomInt } from "./starter.js";

/** 선물로 고를 수 있는 2세대 스타팅(풀·불·물). 게임 데이터의 세대별 스타팅 목록 중 2세대. */
export function giftCandidates(data: LoadedGameData): number[] {
  return data.starters[1] ?? [];
}

function view(data: LoadedGameData, speciesId: number): Candidate {
  const sp = data.speciesById.get(speciesId)!;
  return { speciesId, nameKo: sp.nameKo, types: sp.types.map((id) => ({ id, nameKo: data.typeById.get(id)?.nameKo ?? "" })) };
}

/** 선물 상태. 행이 없으면 받을 선물이 없다. */
export function getGift(db: Database.Database, data: LoadedGameData, accountId: string): GiftResponse {
  const row = db.prepare(`SELECT creature_id FROM starter_gifts WHERE account_id = ?`).get(accountId) as { creature_id: string | null } | undefined;
  if (!row) return { status: "none" };
  if (row.creature_id) return { status: "claimed" };
  const ids = giftCandidates(data);
  if (ids.length === 0) return { status: "none" };
  return { status: "available", candidates: ids.map((id) => view(data, id)) };
}

/**
 * 선물을 받는다: 개체 생성 + 받음 기록이 한 트랜잭션. 같은 종 재요청은 처음 받은 개체를 돌려주고 다른 종은 409,
 * 선물이 없으면 404 no_gift, 후보가 아니면 400 not_in_offer. 파티가 가득하면 박스로 간다.
 */
export function claimGift(
  db: Database.Database,
  data: LoadedGameData,
  accountId: string,
  speciesId: number,
  rng: RandomInt = cryptoRandomInt,
  nowMs: number = Date.now(),
): Creature {
  return db.transaction((): Creature => {
    const row = db.prepare(`SELECT creature_id FROM starter_gifts WHERE account_id = ?`).get(accountId) as { creature_id: string | null } | undefined;
    if (!row) throw new StarterError("no_gift", 404);
    const load = (id: string) => toCreature(data, db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as Parameters<typeof toCreature>[1]);
    if (row.creature_id) {
      const c = load(row.creature_id);
      if (c.speciesId !== speciesId) throw new StarterError("already_chosen", 409);
      return c;
    }
    if (!giftCandidates(data).includes(speciesId)) throw new StarterError("not_in_offer", 400);
    const id = insertCreature(db, data, accountId, speciesId, "starter", rng, nowMs, STARTER_LEVEL);
    const r = db.prepare(`UPDATE starter_gifts SET creature_id = ?, claimed_at_ms = ? WHERE account_id = ? AND creature_id IS NULL`).run(id, nowMs, accountId);
    if (r.changes !== 1) throw new StarterError("already_chosen", 409); // 롤백되어 개체도 남지 않는다.
    return load(id);
  })();
}
