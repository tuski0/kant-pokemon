import { markCaught } from "./dex.js";
import type Database from "better-sqlite3";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import { SHOP_ITEMS, type Creature, type EvolutionOption, type EvolutionsResponse, type EvolveResponse } from "@kant/shared";
import { expForLevel } from "./experience.js";
import { bagCounts } from "./shop.js";
import { toCreature } from "./starter.js";

export class EvolveError extends Error {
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
  exp: number;
  ability_id: number;
  cur_hp: number | null;
  [k: string]: unknown;
}

const itemName = (id: string) => (SHOP_ITEMS.find((i) => i.id === id) as { nameKo: string } | undefined)?.nameKo ?? null;

/** 종 하나의 진화 경로를 이 개체 기준으로 계산한다. 물건이 필요한데 우리 상점에 없는 경로(교환 물건 등)는 뺀다. */
export function optionsFor(data: LoadedGameData, moves: LoadedMoveData, row: Pick<Row, "species_id" | "level">, bag: Record<string, number>): EvolutionOption[] {
  const out: EvolutionOption[] = [];
  for (const e of moves.evolutions[String(row.species_id)] ?? []) {
    const to = data.speciesById.get(e.to);
    if (!to) continue;
    const needsItem = e.item !== null;
    if (needsItem && itemName(e.item!) === null) continue;
    const ready = (e.kind !== "level" || row.level >= (e.minLevel ?? 1)) && (!needsItem || (bag[e.item!] ?? 0) > 0);
    out.push({ to: e.to, nameKo: to.nameKo, kind: e.kind, minLevel: e.minLevel, item: e.item, itemNameKo: needsItem ? itemName(e.item!) : null, ready });
  }
  return out;
}

/** 내 포켓몬 전원의 진화 경로(다음 단계가 있는 개체만). */
export function listEvolutions(db: Database.Database, data: LoadedGameData, moves: LoadedMoveData, accountId: string): EvolutionsResponse {
  const bag = bagCounts(db, accountId);
  const rows = db.prepare(`SELECT id, species_id, level FROM creatures WHERE account_id = ?`).all(accountId) as Row[];
  const creatures: EvolutionsResponse["creatures"] = {};
  for (const r of rows) {
    const o = optionsFor(data, moves, r, bag);
    if (o.length > 0) creatures[r.id] = o;
  }
  return { creatures };
}

/** 진화한다. 물건이 필요하면 하나 쓴다. 레벨·경험치는 그대로, 체력은 늘어난 최대 체력만큼 같이 는다. 전투 중에는 못 한다. */
export function evolveCreature(db: Database.Database, data: LoadedGameData, moves: LoadedMoveData, accountId: string, creatureId: unknown, to: unknown): EvolveResponse {
  if (typeof creatureId !== "string" || typeof to !== "number" || !Number.isInteger(to)) throw new EvolveError(400, "invalid_request");
  return db.transaction((): EvolveResponse => {
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new EvolveError(409, "battle_active");
    const row = db.prepare(`SELECT * FROM creatures WHERE id = ? AND account_id = ?`).get(creatureId, accountId) as Row | undefined;
    if (!row) throw new EvolveError(404, "creature_not_found");
    const bag = bagCounts(db, accountId);
    const opt = optionsFor(data, moves, row, bag).find((o) => o.to === to);
    if (!opt) throw new EvolveError(400, "not_ready");
    if (!opt.ready) throw new EvolveError(400, opt.item && (bag[opt.item] ?? 0) < 1 ? "no_item" : "not_ready");
    if (opt.item) db.prepare(`UPDATE player_bag SET qty = qty - 1 WHERE account_id = ? AND item = ?`).run(accountId, opt.item);

    const from = data.speciesById.get(row.species_id)!;
    const sp = data.speciesById.get(to)!;
    const before = toCreature(data, row as never);
    // 특성: 새 종에도 있으면 그대로, 없으면 일반 특성 첫째
    const has = sp.abilities.normal.includes(row.ability_id) || sp.abilities.hidden === row.ability_id;
    const ability = has ? row.ability_id : (sp.abilities.normal[0] ?? row.ability_id);
    const hidden = ability === sp.abilities.hidden ? 1 : 0;
    // 성장 그룹이 달라도 경험치가 현재 레벨 구간 아래로 내려가지 않게 한다.
    const exp = Math.max(row.exp, expForLevel(data, sp, row.level));
    const after = toCreature(data, { ...row, species_id: to, ability_id: ability, ability_hidden: hidden, exp } as never);
    const curHp = row.cur_hp === null ? null : Math.min(after.stats.hp, row.cur_hp + Math.max(0, after.stats.hp - before.stats.hp));
    db.prepare(`UPDATE creatures SET species_id = ?, ability_id = ?, ability_hidden = ?, exp = ?, cur_hp = ? WHERE id = ?`).run(to, ability, hidden, exp, curHp, row.id);
    markCaught(db, accountId, to, Date.now(), (row as { shiny?: number }).shiny === 1); // 진화한 뒤의 종도 도감에 잡은 것으로 올린다
    const fresh = db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(row.id) as Row;
    return { fromNameKo: from.nameKo, creature: toCreature(data, fresh as never) satisfies Creature };
  })();
}
