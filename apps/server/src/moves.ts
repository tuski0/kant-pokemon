import type Database from "better-sqlite3";
import type { LoadedGameData, LoadedMoveData, MoveInfo } from "@kant/gamedata";
import { MAX_MOVE_SLOTS, type CreatureMovesResponse, type MoveDetail, type MoveSlotView } from "@kant/shared";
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
}
type Slot = { moveId: number; pp: number; maxPp: number };

const detail = (m: MoveInfo): MoveDetail => ({ moveId: m.id, nameKo: m.nameKo, typeId: m.typeId, cls: m.damageClass, power: m.power, accuracy: m.accuracy, pp: m.pp });

function load(db: Database.Database, moves: LoadedMoveData, accountId: string, creatureId: unknown): { row: Row; slots: Slot[] } {
  if (typeof creatureId !== "string") throw new MovesError(404, "creature_not_found");
  const row = db.prepare(`SELECT id, species_id, level, moves_json FROM creatures WHERE id = ? AND account_id = ?`).get(creatureId, accountId) as Row | undefined;
  if (!row) throw new MovesError(404, "creature_not_found");
  const slots = row.moves_json ? (JSON.parse(row.moves_json) as Slot[]) : defaultMoves(moves, row.species_id, row.level);
  return { row, slots };
}

function view(data: LoadedGameData, moves: LoadedMoveData, row: Row, slots: Slot[]): CreatureMovesResponse {
  const known = new Set(slots.map((s) => s.moveId));
  const learnable: CreatureMovesResponse["learnable"] = [];
  for (const [lv, id] of moves.learnsets[String(row.species_id)] ?? []) {
    const m = moves.moveById.get(id);
    if (lv <= row.level && m && !known.has(id) && !learnable.some((l) => l.moveId === id)) learnable.push({ ...detail(m), level: lv });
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
    const info = moves.moveById.get(moveId);
    if (!info || !before.learnable.some((l) => l.moveId === moveId)) throw new MovesError(400, "not_learnable");
    const next = slots.map((s) => ({ ...s }));
    const fresh: Slot = { moveId, pp: info.pp, maxPp: info.pp };
    if (next.length < MAX_MOVE_SLOTS) next.push(fresh);
    else {
      if (forgetSlot === undefined) throw new MovesError(409, "slots_full");
      if (typeof forgetSlot !== "number" || !Number.isInteger(forgetSlot) || forgetSlot < 0 || forgetSlot >= next.length) throw new MovesError(400, "invalid_slot");
      next[forgetSlot] = fresh;
    }
    db.prepare(`UPDATE creatures SET moves_json = ? WHERE id = ?`).run(JSON.stringify(next), row.id);
    return view(data, moves, row, next);
  })();
}
