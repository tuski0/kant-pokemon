import type Database from "better-sqlite3";
import { MAX_GENERATION, type LoadedGameData } from "@kant/gamedata";
import { EGG_HATCH_COST, HATCH_LEVEL, type EggHatchResponse } from "@kant/shared";
import { insertCreature, toCreature, type RandomInt } from "./starter.js";

export class HatchError extends Error {
  constructor(
    public readonly code: "no_egg" | "not_enough_input",
    public readonly status: number,
    public readonly inputBalance?: number,
  ) {
    super(code);
  }
}

/**
 * 알 부화. 한 트랜잭션: 기록 확인 -> 알·잔액 확인 -> 알 1개·입력 차감 -> 후보 추첨 -> 개체 지급(이로치·도감·자리) -> 기록.
 * 후보(data.eggCandidates)는 열린 세대의 전설·환상 중 진화 계열 첫 단계다. 지금 가지지 않은 종에서 균등 추첨하고,
 * 전부 가졌으면 전체 후보에서 추첨한다. 같은 requestId 는 처음 결과를 그대로 돌려준다.
 * 전체 알(any_eggs, 크리스마스 선물)이 있으면 그것부터 쓴다: 후보가 열린 세대의 모든 종이고 항상 이로치다.
 */
export function hatchEgg(
  db: Database.Database,
  data: LoadedGameData,
  accountId: string,
  requestId: string,
  rng: RandomInt,
  nowMs: number = Date.now(),
): EggHatchResponse {
  return db.transaction((): EggHatchResponse => {
    const seen = db.prepare(`SELECT result_json FROM egg_hatches WHERE account_id = ? AND request_id = ?`).get(accountId, requestId) as
      | { result_json: string }
      | undefined;
    if (seen) return JSON.parse(seen.result_json) as EggHatchResponse;

    const p = db.prepare(`SELECT input_balance, eggs, shiny_eggs, any_eggs FROM players WHERE id = ?`).get(accountId) as
      | { input_balance: number; eggs: number; shiny_eggs: number; any_eggs: number }
      | undefined;
    if (!p || p.eggs < 1) throw new HatchError("no_egg", 409);
    if (p.input_balance < EGG_HATCH_COST) throw new HatchError("not_enough_input", 400, p.input_balance);

    const anyEgg = p.any_eggs > 0;
    const all = anyEgg ? data.species.filter((s) => s.generation <= MAX_GENERATION).map((s) => s.id) : data.eggCandidates;
    if (all.length === 0) throw new Error("알 부화 후보가 비어 있다");
    const owned = new Set(
      (db.prepare(`SELECT species_id FROM creatures WHERE account_id = ?`).all(accountId) as { species_id: number }[]).map((r) => r.species_id),
    );
    const fresh = all.filter((id) => !owned.has(id));
    const pool = fresh.length > 0 ? fresh : all;
    const speciesId = pool[rng(pool.length)]!;

    const balance = p.input_balance - EGG_HATCH_COST;
    const eggs = p.eggs - 1;
    // 이스터에그 ④ 보물찾기의 이로치 확정 알이 있으면 먼저 쓰고 이로치로 부화시킨다(일반 알과 섞여도 보장된다).
    const shinyEgg = !anyEgg && p.shiny_eggs > 0;
    db.prepare(`UPDATE players SET input_balance = ?, eggs = ?, shiny_eggs = ?, any_eggs = ? WHERE id = ?`).run(
      balance,
      eggs,
      shinyEgg ? p.shiny_eggs - 1 : p.shiny_eggs,
      anyEgg ? p.any_eggs - 1 : 0,
      accountId,
    );
    const id = insertCreature(db, data, accountId, speciesId, "egg", rng, nowMs, HATCH_LEVEL, anyEgg || shinyEgg ? true : undefined);
    const row = db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as Parameters<typeof toCreature>[1];
    const result: EggHatchResponse = { creature: toCreature(data, row), inputBalance: balance, eggs };
    db.prepare(`INSERT INTO egg_hatches (account_id, request_id, result_json, created_at_ms) VALUES (?, ?, ?, ?)`).run(
      accountId,
      requestId,
      JSON.stringify(result),
      nowMs,
    );
    return result;
  })();
}
