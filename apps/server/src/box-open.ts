import type Database from "better-sqlite3";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import { BOX_CREATURE_MAX_LEVEL, BOX_CREATURE_MIN_LEVEL, BOX_OPEN_COST, EGG_REWARD_PERCENT, type BoxOpenResponse } from "@kant/shared";
import { rollBoxCd } from "./cd.js";
import { insertCreature, toCreature, type RandomInt } from "./starter.js";

/** 저장된 마을이 수록 범위 밖(없어진 마을)이면 첫 마을(태초마을)로 돌린다. */
export function effectiveTown(data: Pick<LoadedGameData, "towns">, selected: number): number {
  return data.towns.some((t) => t.generation === selected) ? selected : 1;
}

export class BoxOpenError extends Error {
  constructor(
    public readonly code: "no_box" | "not_enough_input",
    public readonly status: number,
    public readonly inputBalance?: number,
  ) {
    super(code);
  }
}

interface PlayerRow {
  input_balance: number;
  has_box: number;
  selected_town: number;
  eggs: number;
}

export function getEggs(db: Database.Database, accountId: string): number {
  const r = db.prepare(`SELECT eggs FROM players WHERE id = ?`).get(accountId) as { eggs: number } | undefined;
  return r?.eggs ?? 0;
}

/**
 * 상자 개봉. 한 트랜잭션: 기록 확인 -> 상자·잔액 확인 -> 차감 -> 상자 소모·타이머 0 -> 보상 저장 -> 기록.
 * 같은 requestId 는 처음 결과를 그대로 돌려준다.
 */
export function openBox(
  db: Database.Database,
  data: LoadedGameData,
  accountId: string,
  requestId: string,
  rng: RandomInt,
  nowMs: number = Date.now(),
  moves?: Pick<LoadedMoveData, "cdMoveIds" | "moveById">,
): BoxOpenResponse {
  return db.transaction((): BoxOpenResponse => {
    const seen = db.prepare(`SELECT result_json FROM box_opens WHERE account_id = ? AND request_id = ?`).get(accountId, requestId) as
      | { result_json: string }
      | undefined;
    if (seen) return JSON.parse(seen.result_json) as BoxOpenResponse;

    const p = db.prepare(`SELECT input_balance, has_box, selected_town, eggs FROM players WHERE id = ?`).get(accountId) as
      | PlayerRow
      | undefined;
    if (!p || p.has_box !== 1) throw new BoxOpenError("no_box", 409);
    if (p.input_balance < BOX_OPEN_COST) throw new BoxOpenError("not_enough_input", 400, p.input_balance);

    let eggs = p.eggs;
    let result: BoxOpenResponse;
    const balance = p.input_balance - BOX_OPEN_COST;
    if (rng(100) < EGG_REWARD_PERCENT) {
      eggs += 1;
      result = { reward: { kind: "egg" }, inputBalance: balance, eggs };
    } else {
      const all = data.townCandidates[String(effectiveTown(data, p.selected_town))] ?? [];
      const owned = new Set(
        (db.prepare(`SELECT species_id FROM creatures WHERE account_id = ?`).all(accountId) as { species_id: number }[]).map((r) => r.species_id),
      );
      const fresh = all.filter((id) => !owned.has(id));
      const pool = fresh.length > 0 ? fresh : all;
      if (pool.length === 0) throw new Error("마을 후보가 비어 있다");
      const speciesId = pool[rng(pool.length)]!;
      const level = BOX_CREATURE_MIN_LEVEL + rng(BOX_CREATURE_MAX_LEVEL - BOX_CREATURE_MIN_LEVEL + 1);
      const id = insertCreature(db, data, accountId, speciesId, "box", rng, nowMs, level);
      const row = db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as Parameters<typeof toCreature>[1];
      result = { reward: { kind: "creature", creature: toCreature(data, row) }, inputBalance: balance, eggs };
    }
    // 기본 보상과 독립으로 CD 25%(같은 트랜잭션·같은 requestId 결과에 들어간다). 기술 데이터가 없으면 건너뛴다.
    const cd = moves ? rollBoxCd(db, moves, accountId, rng) : null;
    if (cd) result = { ...result, reward: { ...result.reward, cd } };
    db.prepare(`UPDATE players SET input_balance = ?, has_box = 0, progress_ms = 0, eggs = ? WHERE id = ?`).run(balance, eggs, accountId);
    db.prepare(`INSERT INTO box_opens (account_id, request_id, result_json, created_at_ms) VALUES (?, ?, ?, ?)`).run(
      accountId,
      requestId,
      JSON.stringify(result),
      nowMs,
    );
    return result;
  })();
}
