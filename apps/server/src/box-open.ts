import type Database from "better-sqlite3";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import { BOX_CREATURE_MAX_LEVEL, BOX_CREATURE_MIN_LEVEL, BOX_OPEN_COST, EGG_REWARD_PERCENT, type BoxGiftResult, type BoxOpenResponse, type BoxReward } from "@kant/shared";
import { rollBoxCd } from "./cd.js";
import { insertCreature, toCreature, type RandomInt } from "./starter.js";

/** 저장된 마을이 수록 범위 밖(없어진 마을)이면 첫 마을(태초마을)로 돌린다. */
export function effectiveTown(data: Pick<LoadedGameData, "towns">, selected: number): number {
  return data.towns.some((t) => t.generation === selected) ? selected : 1;
}

export class BoxOpenError extends Error {
  constructor(
    public readonly code: "no_box" | "not_enough_input" | "invalid_target" | "target_no_box",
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
 * 운영자가 정해 둔 다음 상자 후보를 꺼내고 지운다(트랜잭션 안에서 부른다). 없거나 아는 종이 하나도 없으면 null.
 * 아는 종이 없는 행도 지워서, 잘못 넣은 값이 상자를 계속 막지 않게 한다.
 */
function takeBoxPick(db: Database.Database, data: Pick<LoadedGameData, "speciesById">, ownerId: string): number[] | null {
  const row = db.prepare(`SELECT species_ids FROM box_picks WHERE account_id = ?`).get(ownerId) as { species_ids: string } | undefined;
  if (!row) return null;
  db.prepare(`DELETE FROM box_picks WHERE account_id = ?`).run(ownerId);
  let ids: unknown;
  try {
    ids = JSON.parse(row.species_ids);
  } catch {
    return null;
  }
  if (!Array.isArray(ids)) return null;
  const known = ids.filter((id): id is number => Number.isInteger(id) && data.speciesById.has(id));
  return known.length > 0 ? known : null;
}

/**
 * 상자 보상 추첨(트랜잭션 안에서 부른다): 알 5% 또는 일반 포켓몬 95%(상자 주인의 마을 후보, 아직 없는 종 우선)에 더해 CD 25%.
 * 일반 포켓몬이면 주인의 보유 목록에 바로 넣는다. 알이면 새 알 수(eggs)를 돌려주고, 저장은 호출한 쪽이 한다.
 */
function drawBoxReward(
  db: Database.Database,
  data: LoadedGameData,
  ownerId: string,
  _selectedTown: number,
  eggsNow: number,
  rng: RandomInt,
  nowMs: number,
  moves?: Pick<LoadedMoveData, "cdMoveIds" | "moveById">,
): { reward: BoxReward; eggs: number } {
  let eggs = eggsNow;
  let reward: BoxReward;
  const picked = takeBoxPick(db, data, ownerId);
  if (!picked && rng(100) < EGG_REWARD_PERCENT) {
    eggs += 1;
    reward = { kind: "egg" };
  } else {
    // 2026-12-07: 5세대를 열며 마을 세대 구분을 없앴다. 1~5세대 첫 단계 일반 포켓몬 전체에서 고른다.
    // 운영자가 정해 둔 후보(box_picks)가 있으면 그 후보에서만 고른다.
    const all = picked ?? Object.values(data.townCandidates).flat();
    const owned = new Set(
      (db.prepare(`SELECT species_id FROM creatures WHERE account_id = ?`).all(ownerId) as { species_id: number }[]).map((r) => r.species_id),
    );
    const fresh = all.filter((id) => !owned.has(id));
    const pool = fresh.length > 0 ? fresh : all;
    if (pool.length === 0) throw new Error("마을 후보가 비어 있다");
    const speciesId = pool[rng(pool.length)]!;
    const level = BOX_CREATURE_MIN_LEVEL + rng(BOX_CREATURE_MAX_LEVEL - BOX_CREATURE_MIN_LEVEL + 1);
    const id = insertCreature(db, data, ownerId, speciesId, "box", rng, nowMs, level);
    const row = db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as Parameters<typeof toCreature>[1];
    reward = { kind: "creature", creature: toCreature(data, row) };
  }
  // 기본 보상과 독립으로 CD 25%. 기술 데이터가 없으면 건너뛴다.
  const cd = moves ? rollBoxCd(db, moves, ownerId, rng) : null;
  if (cd) reward = { ...reward, cd };
  return { reward, eggs };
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

    const balance = p.input_balance - BOX_OPEN_COST;
    const drawn = drawBoxReward(db, data, accountId, p.selected_town, p.eggs, rng, nowMs, moves);
    const eggs = drawn.eggs;
    const result: BoxOpenResponse = { reward: drawn.reward, inputBalance: balance, eggs };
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

/**
 * 친구의 상자를 대신 연다(2026-11-25). 한 트랜잭션: 대상 확인 -> 연 사람 입력 1,000회 차감 -> 주인의 마을 후보로 보상 추첨·저장 ->
 * 주인의 상자 소모·타이머 0. 연 사람에게 보상은 없고 입력만 줄어든다. 재전송 안전은 액션 큐의 seq 가 맡는다.
 */
export function openBoxFor(
  db: Database.Database,
  data: LoadedGameData,
  openerId: string,
  targetId: string,
  rng: RandomInt,
  nowMs: number = Date.now(),
  moves?: Pick<LoadedMoveData, "cdMoveIds" | "moveById">,
): BoxGiftResult {
  return db.transaction((): BoxGiftResult => {
    if (openerId === targetId) throw new BoxOpenError("invalid_target", 400);
    const owner = db
      .prepare(
        `SELECT p.has_box, p.selected_town, p.eggs, COALESCE(p.trainer_name, a.login_id) AS name
           FROM players p JOIN accounts a ON a.id = p.id WHERE p.id = ? AND a.role = 'player'`,
      )
      .get(targetId) as { has_box: number; selected_town: number; eggs: number; name: string } | undefined;
    if (!owner) throw new BoxOpenError("invalid_target", 400);
    if (owner.has_box !== 1) throw new BoxOpenError("target_no_box", 409);
    const opener = db.prepare(`SELECT input_balance FROM players WHERE id = ?`).get(openerId) as { input_balance: number } | undefined;
    const have = opener?.input_balance ?? 0;
    if (have < BOX_OPEN_COST) throw new BoxOpenError("not_enough_input", 400, have);

    const drawn = drawBoxReward(db, data, targetId, owner.selected_town, owner.eggs, rng, nowMs, moves);
    const balance = have - BOX_OPEN_COST;
    db.prepare(`UPDATE players SET input_balance = ? WHERE id = ?`).run(balance, openerId);
    db.prepare(`UPDATE players SET has_box = 0, progress_ms = 0, eggs = ? WHERE id = ?`).run(drawn.eggs, targetId);
    return { ownerName: owner.name, reward: drawn.reward, inputBalance: balance };
  })();
}
