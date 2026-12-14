import type Database from "better-sqlite3";
import type { LoadedGameData, LoadedMoveData, MoveInfo } from "@kant/gamedata";
import { cdItemId, cdMoveIdOf, HM_ITEMS, MAX_MOVE_SLOTS, MOVE_RELEARN_COST, type CdListResponse, type CdTargetsResponse, type CreatureMovesResponse, type HmTargetsResponse, type MoveDetail, type MoveSlotView } from "@kant/shared";
import { defaultMoves } from "./wild.js";

export class MovesError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

interface Row {
  id: string;
  species_id: number;
  level: number;
  moves_json: string | null;
  forgotten_moves_json: string | null;
}
type Slot = { moveId: number; pp: number; maxPp: number };

const detail = (m: MoveInfo): MoveDetail => ({ moveId: m.id, nameKo: m.nameKo, typeId: m.typeId, cls: m.damageClass, power: m.power, accuracy: m.accuracy, pp: m.pp, ...(m.flavorKo ? { desc: m.flavorKo } : {}) });

function load(db: Database.Database, moves: LoadedMoveData, accountId: string, creatureId: unknown): { row: Row; slots: Slot[] } {
  if (typeof creatureId !== "string") throw new MovesError(404, "creature_not_found");
  const row = db.prepare(`SELECT id, species_id, level, moves_json, forgotten_moves_json FROM creatures WHERE id = ? AND account_id = ?`).get(creatureId, accountId) as Row | undefined;
  if (!row) throw new MovesError(404, "creature_not_found");
  const slots = row.moves_json ? (JSON.parse(row.moves_json) as Slot[]) : defaultMoves(moves, row.species_id, row.level);
  return { row, slots };
}

const balanceOf = (db: Database.Database, id: string): number =>
  (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(id) as { b: number } | undefined)?.b ?? 0;
const forgottenOf = (row: Row): number[] => (row.forgotten_moves_json ? (JSON.parse(row.forgotten_moves_json) as number[]) : []);

function view(data: LoadedGameData, moves: LoadedMoveData, row: Row, slots: Slot[], forgotten: number[] = forgottenOf(row)): CreatureMovesResponse {
  // 잊은 기술은 입력 MOVE_RELEARN_COST 회를 내면 다시 떠올릴 수 있다(cost 표시).
  const known = new Set(slots.map((s) => s.moveId));
  const learnable: CreatureMovesResponse["learnable"] = [];
  for (const [lv, id] of moves.learnsets[String(row.species_id)] ?? []) {
    const m = moves.moveById.get(id);
    if (lv <= row.level && m && !known.has(id) && !learnable.some((l) => l.moveId === id)) learnable.push({ ...detail(m), level: lv, ...(forgotten.includes(id) ? { cost: MOVE_RELEARN_COST } : {}) });
  }
  const current: MoveSlotView[] = slots.flatMap((s) => {
    const m = moves.moveById.get(s.moveId);
    return m ? [{ ...detail(m), pp: s.maxPp, curPp: s.pp }] : [];
  });
  return { creatureId: row.id, nameKo: data.speciesById.get(row.species_id)?.nameKo ?? "?", level: row.level, current, learnable };
}

export function getMoves(db: Database.Database, data: LoadedGameData, moves: LoadedMoveData, accountId: string, creatureId: unknown): CreatureMovesResponse {
  const { row, slots } = load(db, moves, accountId, creatureId);
  return view(data, moves, row, slots);
}

/** 기술을 떠올려 배운다. 칸이 가득이면 잊을 칸을 정해야 한다. 전투 중에는 못 한다. */
export function learnMove(db: Database.Database, data: LoadedGameData, moves: LoadedMoveData, accountId: string, creatureId: unknown, moveId: unknown, forgetSlot: unknown): CreatureMovesResponse {
  return db.transaction(() => {
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new MovesError(409, "battle_active");
    const { row, slots } = load(db, moves, accountId, creatureId);
    const before = view(data, moves, row, slots);
    if (typeof moveId !== "number" || !Number.isInteger(moveId)) throw new MovesError(400, "not_learnable");
    if (slots.some((s) => s.moveId === moveId)) throw new MovesError(409, "already_known");
    // 나중에 기술머신 CD 로 가르칠 때는 잊은 기술도 입력 횟수 없이 가능하다(CD 1개 소모).
    const info = moves.moveById.get(moveId);
    if (!info || !before.learnable.some((l) => l.moveId === moveId)) throw new MovesError(400, "not_learnable");
    const next = slots.map((s) => ({ ...s }));
    const fresh: Slot = { moveId, pp: info.pp, maxPp: info.pp };
    const forgotten = forgottenOf(row);
    let outId: number | undefined;
    const relearn = forgotten.includes(moveId);
    if (next.length < MAX_MOVE_SLOTS) next.push(fresh);
    else {
      if (forgetSlot === undefined) throw new MovesError(409, "slots_full");
      if (typeof forgetSlot !== "number" || !Number.isInteger(forgetSlot) || forgetSlot < 0 || forgetSlot >= next.length) throw new MovesError(400, "invalid_slot");
      outId = next[forgetSlot]!.moveId;
      next[forgetSlot] = fresh;
    }
    if (relearn) {
      // 잊은 기술을 다시 배우는 값: 같은 트랜잭션에서 잔액을 확인하고 차감한다(모자라면 전부 되돌아간다).
      if (balanceOf(db, accountId) < MOVE_RELEARN_COST) throw new MovesError(400, "not_enough_input");
      db.prepare(`UPDATE players SET input_balance = input_balance - ? WHERE id = ?`).run(MOVE_RELEARN_COST, accountId);
      forgotten.splice(forgotten.indexOf(moveId), 1);
    }
    // 비전머신 기술은 잊어도 기록하지 않는다(비전머신으로 언제든 다시 가르칠 수 있고, 입력 횟수로 떠올리는 목록에 남으면 안 된다).
    if (outId !== undefined && !HM_MOVE_ID_SET.has(outId) && !forgotten.includes(outId)) forgotten.push(outId);
    db.prepare(`UPDATE creatures SET moves_json = ?, forgotten_moves_json = ? WHERE id = ?`).run(JSON.stringify(next), forgotten.length ? JSON.stringify(forgotten) : null, row.id);
    return { ...view(data, moves, row, next, forgotten), balance: balanceOf(db, accountId) };
  })();
}

const HM_MOVE_ID_SET: ReadonlySet<number> = new Set(HM_ITEMS.map((i) => i.moveId));

function hmOf(item: unknown): (typeof HM_ITEMS)[number] {
  const hm = HM_ITEMS.find((i) => i.id === item);
  if (!hm) throw new MovesError(400, "invalid_item");
  return hm;
}
function hasItem(db: Database.Database, accountId: string, item: string): boolean {
  return ((db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(accountId, item) as { qty: number } | undefined)?.qty ?? 0) > 0;
}

/** 비전머신을 가르칠 수 있는 파티 포켓몬 목록(파티 순서). 가방에 그 비전머신이 있어야 한다. */
export function hmTargets(db: Database.Database, data: LoadedGameData, moves: LoadedMoveData, accountId: string, item: unknown): HmTargetsResponse {
  const hm = hmOf(item);
  if (!hasItem(db, accountId, hm.id)) throw new MovesError(404, "no_item");
  const learners = new Set(moves.hmLearners[String(hm.moveId)] ?? []);
  const rows = db.prepare(`SELECT id, species_id, level, moves_json, forgotten_moves_json FROM creatures WHERE account_id = ? AND party_slot IS NOT NULL ORDER BY party_slot`).all(accountId) as Row[];
  return {
    item: hm.id,
    moveId: hm.moveId,
    nameKo: moves.moveById.get(hm.moveId)?.nameKo ?? hm.nameKo,
    creatures: rows.map((r) => {
      const slots = r.moves_json ? (JSON.parse(r.moves_json) as Slot[]) : defaultMoves(moves, r.species_id, r.level);
      const status = slots.some((s) => s.moveId === hm.moveId) ? "knows" : learners.has(r.species_id) ? "can" : "cannot";
      return { id: r.id, speciesId: r.species_id, nameKo: data.speciesById.get(r.species_id)?.nameKo ?? "?", level: r.level, status };
    }),
  };
}

/** 가방의 비전머신을 포켓몬에게 가르친다(비전머신은 줄지 않는다, 입력 횟수 비용 없음). 칸이 가득이면 잊을 칸을 정해야 한다. */
export function teachHm(db: Database.Database, data: LoadedGameData, moves: LoadedMoveData, accountId: string, creatureId: unknown, item: unknown, forgetSlot: unknown): CreatureMovesResponse {
  return db.transaction(() => {
    const hm = hmOf(item);
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new MovesError(409, "battle_active");
    if (!hasItem(db, accountId, hm.id)) throw new MovesError(404, "no_item");
    const { row, slots } = load(db, moves, accountId, creatureId);
    const info = moves.moveById.get(hm.moveId);
    if (!info) throw new MovesError(400, "cannot_learn");
    if (slots.some((s) => s.moveId === hm.moveId)) throw new MovesError(400, "already_known");
    if (!(moves.hmLearners[String(hm.moveId)] ?? []).includes(row.species_id)) throw new MovesError(400, "cannot_learn");
    const next = slots.map((s) => ({ ...s }));
    const fresh: Slot = { moveId: info.id, pp: info.pp, maxPp: info.pp };
    const forgotten = forgottenOf(row);
    let outId: number | undefined;
    if (next.length < MAX_MOVE_SLOTS) next.push(fresh);
    else {
      if (forgetSlot === undefined || forgetSlot === null) throw new MovesError(400, "forget_required");
      if (typeof forgetSlot !== "number" || !Number.isInteger(forgetSlot) || forgetSlot < 0 || forgetSlot >= next.length) throw new MovesError(400, "invalid_slot");
      outId = next[forgetSlot]!.moveId;
      next[forgetSlot] = fresh;
    }
    if (outId !== undefined && !HM_MOVE_ID_SET.has(outId) && !forgotten.includes(outId)) forgotten.push(outId);
    db.prepare(`UPDATE creatures SET moves_json = ?, forgotten_moves_json = ? WHERE id = ?`).run(JSON.stringify(next), forgotten.length ? JSON.stringify(forgotten) : null, row.id);
    return view(data, moves, row, next, forgotten);
  })();
}

// ---- 기술머신 CD (1회용) ----
const cdBag = (db: Database.Database, accountId: string, item: string): number =>
  (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(accountId, item) as { qty: number } | undefined)?.qty ?? 0;

/** 이 게임의 CD 인지(후보 목록에 있는 기술) 확인하고 기술 번호를 돌려준다. */
function cdOf(moves: LoadedMoveData, item: unknown): number {
  const id = cdMoveIdOf(item);
  if (id === null || !moves.cdMoveIds.includes(id) || !moves.moveById.has(id)) throw new MovesError(400, "invalid_item");
  return id;
}

/** 가방에 있는 기술머신 CD 목록(기술 번호 오름차순). */
export function listCds(db: Database.Database, moves: LoadedMoveData, accountId: string): CdListResponse {
  const rows = db.prepare(`SELECT item, qty FROM player_bag WHERE account_id = ? AND item LIKE 'tm-%' AND qty > 0`).all(accountId) as { item: string; qty: number }[];
  const cds: CdListResponse["cds"] = [];
  for (const r of rows) {
    const id = cdMoveIdOf(r.item);
    const m = id === null ? undefined : moves.moveById.get(id);
    if (id !== null && m && moves.cdMoveIds.includes(id)) cds.push({ item: r.item, moveId: id, nameKo: m.nameKo, typeId: m.typeId, qty: r.qty, damageClass: m.damageClass, power: m.power, accuracy: m.accuracy, pp: m.pp, flavor: m.flavorKo ?? "" });
  }
  return { cds: cds.sort((a, b) => a.moveId - b.moveId) };
}

/** CD 를 가르칠 수 있는 파티 포켓몬 목록(파티 순서). */
export function cdTargets(db: Database.Database, data: LoadedGameData, moves: LoadedMoveData, accountId: string, item: unknown): CdTargetsResponse {
  const moveId = cdOf(moves, item);
  const qty = cdBag(db, accountId, cdItemId(moveId));
  if (qty < 1) throw new MovesError(404, "no_item");
  const m = moves.moveById.get(moveId)!;
  const learners = new Set(moves.cdLearners[String(moveId)] ?? []);
  const rows = db.prepare(`SELECT id, species_id, level, moves_json, forgotten_moves_json FROM creatures WHERE account_id = ? AND party_slot IS NOT NULL ORDER BY party_slot`).all(accountId) as Row[];
  return {
    item: cdItemId(moveId),
    moveId,
    nameKo: m.nameKo,
    typeId: m.typeId,
    qty,
    creatures: rows.map((r) => {
      const slots = r.moves_json ? (JSON.parse(r.moves_json) as Slot[]) : defaultMoves(moves, r.species_id, r.level);
      const status = slots.some((s) => s.moveId === moveId) ? "knows" : learners.has(r.species_id) ? "can" : "cannot";
      return { id: r.id, speciesId: r.species_id, nameKo: data.speciesById.get(r.species_id)?.nameKo ?? "?", level: r.level, status };
    }),
  };
}

/**
 * CD 를 포켓몬에게 가르친다. 학습과 CD 1개 소모는 한 트랜잭션이다(어디서든 실패하면 CD 도 그대로).
 * 잊은 기술도 입력 횟수 없이 배운다(잊은 기술 기록에서 빠진다). 칸이 가득이면 잊을 칸을 정해야 하고, 잊은 기술은 기록에 들어간다.
 */
export function teachCd(db: Database.Database, data: LoadedGameData, moves: LoadedMoveData, accountId: string, creatureId: unknown, item: unknown, forgetSlot: unknown): CreatureMovesResponse {
  return db.transaction(() => {
    const moveId = cdOf(moves, item);
    const key = cdItemId(moveId);
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new MovesError(409, "battle_active");
    if (cdBag(db, accountId, key) < 1) throw new MovesError(404, "no_item");
    const { row, slots } = load(db, moves, accountId, creatureId);
    const info = moves.moveById.get(moveId)!;
    if (slots.some((s) => s.moveId === moveId)) throw new MovesError(400, "already_known");
    if (!(moves.cdLearners[String(moveId)] ?? []).includes(row.species_id)) throw new MovesError(400, "cannot_learn");
    const next = slots.map((s) => ({ ...s }));
    const fresh: Slot = { moveId, pp: info.pp, maxPp: info.pp };
    const forgotten = forgottenOf(row);
    let outId: number | undefined;
    if (next.length < MAX_MOVE_SLOTS) next.push(fresh);
    else {
      if (forgetSlot === undefined || forgetSlot === null) throw new MovesError(400, "forget_required");
      if (typeof forgetSlot !== "number" || !Number.isInteger(forgetSlot) || forgetSlot < 0 || forgetSlot >= next.length) throw new MovesError(400, "invalid_slot");
      outId = next[forgetSlot]!.moveId;
      next[forgetSlot] = fresh;
    }
    const at = forgotten.indexOf(moveId);
    if (at >= 0) forgotten.splice(at, 1); // CD 로는 잊은 기술도 무료로 다시 배운다
    if (outId !== undefined && !HM_MOVE_ID_SET.has(outId) && !forgotten.includes(outId)) forgotten.push(outId);
    db.prepare(`UPDATE player_bag SET qty = qty - 1 WHERE account_id = ? AND item = ? AND qty > 0`).run(accountId, key);
    db.prepare(`UPDATE creatures SET moves_json = ?, forgotten_moves_json = ? WHERE id = ?`).run(JSON.stringify(next), forgotten.length ? JSON.stringify(forgotten) : null, row.id);
    return { ...view(data, moves, row, next, forgotten), left: cdBag(db, accountId, key) };
  })();
}
