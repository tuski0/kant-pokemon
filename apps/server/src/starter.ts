import { markCaught } from "./dex.js";
import { randomInt, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { LoadedGameData, SpeciesData } from "@kant/gamedata";
import { isValidForm, MAX_STARTER_REROLLS, STARTER_LEVEL, STARTER_POKE_BALLS, type Candidate, type CreaturesResponse, type Creature, type StarterResponse, type StatValues } from "@kant/shared";
import { NEW_PLAYER_GRACE_MS } from "./inputs.js";
import { calcStats } from "./stats.js";
import { expForLevel, expToNext } from "./experience.js";
import { getLayout, placeNewCreature, visibleRepresentativeId } from "./party.js";

/** 0 이상 maxExclusive 미만의 정수. 운영에서는 crypto.randomInt, 테스트에서는 결정적 값을 주입한다. */
export type RandomInt = (maxExclusive: number) => number;
export const cryptoRandomInt: RandomInt = (n) => randomInt(n);

export const HIDDEN_ABILITY_PERCENT = 5;
const STAT_KEYS = ["hp", "atk", "def", "spa", "spd", "spe"] as const;

/** 같은 계정이 이미 다른 종을 골랐을 때 등 규칙 위반. */
export class StarterError extends Error {
  constructor(
    public readonly code: "no_rerolls_left" | "already_chosen" | "not_in_offer" | "no_gift",
    public readonly status: number,
  ) {
    super(code);
  }
}

function pickCandidates(data: LoadedGameData, rng: RandomInt): number[] {
  const pool = data.starters.flat();
  const picked: number[] = [];
  for (let i = 0; i < 3; i++) {
    const j = rng(pool.length);
    picked.push(pool[j]!);
    pool.splice(j, 1);
  }
  return picked;
}

function candidateView(data: LoadedGameData, speciesId: number): Candidate {
  const sp = data.speciesById.get(speciesId)!;
  return { speciesId, nameKo: sp.nameKo, types: typeRefs(data, sp) };
}

const typeRefs = (data: LoadedGameData, sp: SpeciesData) =>
  sp.types.map((id) => ({ id, nameKo: data.typeById.get(id)?.nameKo ?? "" }));

export function rollAbility(sp: SpeciesData, rng: RandomInt): { id: number; hidden: boolean } {
  const { normal, hidden } = sp.abilities;
  if (hidden !== null && (normal.length === 0 || rng(100) < HIDDEN_ABILITY_PERCENT)) return { id: hidden, hidden: true };
  return { id: normal[rng(normal.length)]!, hidden: false };
}

interface OfferRow {
  candidates: string;
  rerolls_used: number;
  chosen_creature_id: string | null;
}

interface CreatureRow {
  id: string;
  species_id: number;
  level: number;
  exp: number;
  nature_id: number;
  ability_id: number;
  ability_hidden: number;
  created_at_ms: number;
  acquired_via: "starter" | "box" | "wild" | "egg";
  [k: string]: unknown;
}

function getOrCreateOffer(db: Database.Database, data: LoadedGameData, accountId: string, rng: RandomInt, nowMs: number): OfferRow {
  const row = db.prepare(`SELECT candidates, rerolls_used, chosen_creature_id FROM starter_offers WHERE account_id = ?`).get(accountId) as
    | OfferRow
    | undefined;
  if (row) return row;
  const candidates = JSON.stringify(pickCandidates(data, rng));
  db.prepare(
    `INSERT INTO starter_offers (account_id, candidates, rerolls_used, created_at_ms, updated_at_ms) VALUES (?, ?, 0, ?, ?)`,
  ).run(accountId, candidates, nowMs, nowMs);
  return { candidates, rerolls_used: 0, chosen_creature_id: null };
}

function offerView(data: LoadedGameData, offer: OfferRow): StarterResponse {
  if (offer.chosen_creature_id) return { status: "done" };
  const ids = JSON.parse(offer.candidates) as number[];
  return {
    status: "choosing",
    candidates: ids.map((id) => candidateView(data, id)),
    rerollsLeft: MAX_STARTER_REROLLS - offer.rerolls_used,
  };
}

export function getStarter(
  db: Database.Database,
  data: LoadedGameData,
  accountId: string,
  rng: RandomInt = cryptoRandomInt,
  nowMs: number = Date.now(),
): StarterResponse {
  return db.transaction(() => offerView(data, getOrCreateOffer(db, data, accountId, rng, nowMs)))();
}

export function rerollStarter(
  db: Database.Database,
  data: LoadedGameData,
  accountId: string,
  rng: RandomInt = cryptoRandomInt,
  nowMs: number = Date.now(),
): StarterResponse {
  return db.transaction(() => {
    const offer = getOrCreateOffer(db, data, accountId, rng, nowMs);
    if (offer.chosen_creature_id) throw new StarterError("already_chosen", 409);
    if (offer.rerolls_used >= MAX_STARTER_REROLLS) throw new StarterError("no_rerolls_left", 400);
    const candidates = JSON.stringify(pickCandidates(data, rng));
    const r = db
      .prepare(
        `UPDATE starter_offers SET candidates = ?, rerolls_used = rerolls_used + 1, updated_at_ms = ?
         WHERE account_id = ? AND chosen_creature_id IS NULL AND rerolls_used < ?`,
      )
      .run(candidates, nowMs, accountId, MAX_STARTER_REROLLS);
    if (r.changes !== 1) throw new StarterError("already_chosen", 409);
    return offerView(data, { candidates, rerolls_used: offer.rerolls_used + 1, chosen_creature_id: null });
  })();
}

export function toCreature(data: LoadedGameData, r: CreatureRow): Creature {
  const sp = data.speciesById.get(r.species_id)!;
  const stats = (prefix: "iv" | "ev"): StatValues =>
    Object.fromEntries(STAT_KEYS.map((k) => [k, r[`${prefix}_${k}`] as number])) as unknown as StatValues;
  const ivs = stats("iv");
  const evs = stats("ev");
  const calc = calcStats(sp.baseStats, ivs, evs, r.level, data.natureById.get(r.nature_id));
  return {
    id: r.id,
    speciesId: r.species_id,
    nameKo: sp.nameKo,
    level: r.level,
    exp: r.exp,
    levelBaseExp: expForLevel(data, sp, r.level),
    expToNext: expToNext(data, sp, r.level),
    types: typeRefs(data, sp),
    nature: { id: r.nature_id, nameKo: data.natureById.get(r.nature_id)?.nameKo ?? "" },
    ability: { id: r.ability_id, nameKo: data.abilityById.get(r.ability_id)?.nameKo ?? "", hidden: r.ability_hidden === 1 },
    ivs,
    evs,
    stats: calc,
    hp: Math.min(calc.hp, (r as { cur_hp?: number | null }).cur_hp ?? calc.hp),
    status: (r as { status?: string | null }).status ?? null,
    acquiredVia: r.acquired_via,
    ...((r as { shiny?: number }).shiny === 1 ? { shiny: true } : {}),
    ...((r as { form?: string | null }).form ? { form: (r as { form?: string | null }).form! } : {}),
    ...((r as { traded?: number }).traded === 1
      ? { traded: true, originalTrainerName: (r as { original_trainer_name?: string | null }).original_trainer_name ?? null }
      : {}),
    createdAt: r.created_at_ms,
  };
}

/** 선택은 한 트랜잭션: 개체 생성 + 선택 기록 + 대표 지정. 같은 종 재요청은 기존 개체를 돌려준다. */
export function chooseStarter(
  db: Database.Database,
  data: LoadedGameData,
  accountId: string,
  speciesId: number,
  rng: RandomInt = cryptoRandomInt,
  nowMs: number = Date.now(),
): Creature {
  return db.transaction((): Creature => {
    const offer = getOrCreateOffer(db, data, accountId, rng, nowMs);
    if (offer.chosen_creature_id) {
      const row = db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(offer.chosen_creature_id) as CreatureRow;
      if (row.species_id !== speciesId) throw new StarterError("already_chosen", 409);
      return toCreature(data, row);
    }
    if (!(JSON.parse(offer.candidates) as number[]).includes(speciesId)) throw new StarterError("not_in_offer", 400);

    const id = insertCreature(db, data, accountId, speciesId, "starter", rng, nowMs, STARTER_LEVEL);
    const r = db
      .prepare(`UPDATE starter_offers SET chosen_creature_id = ?, updated_at_ms = ? WHERE account_id = ? AND chosen_creature_id IS NULL`)
      .run(id, nowMs, accountId);
    if (r.changes !== 1) throw new StarterError("already_chosen", 409); // 롤백되어 개체도 남지 않는다.
    db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(
      accountId,
      nowMs - NEW_PLAYER_GRACE_MS,
    );
    db.prepare(`UPDATE players SET representative_creature_id = ? WHERE id = ?`).run(id, accountId);
    // 신규 회원 선물: 이 분기는 스타팅을 처음 고를 때 한 번만 지나므로 재전송해도 다시 주지 않는다.
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'poke-ball', ?) ON CONFLICT(account_id, item) DO UPDATE SET qty = qty + excluded.qty`).run(accountId, STARTER_POKE_BALLS);
    return toCreature(data, db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as CreatureRow);
  })();
}

/** 이로치 확률 3%(2026-12-01 사용자 결정, 이전 1/100). 0..SHINY_ONE_IN-1 중 SHINY_PER_100 미만이면 이로치. 새로 얻는 개체(스타팅·상자·포획·야생 상대)마다 서버가 한 번 추첨한다. */
export const SHINY_ONE_IN = 100;
export const SHINY_PER_100 = 3;
export const rollShiny = (rng: RandomInt): boolean => rng(SHINY_ONE_IN) < SHINY_PER_100;

/** 개체 한 마리를 만든다(레벨은 인자, exp는 그 레벨의 누적 경험치, 성격·개체값·특성 추첨, 노력값 0). 호출자의 트랜잭션 안에서 쓴다. */
export function insertCreature(
  db: Database.Database,
  data: LoadedGameData,
  accountId: string,
  speciesId: number,
  via: "starter" | "box" | "wild" | "egg",
  rng: RandomInt,
  nowMs: number,
  level: number,
  /** 지정하지 않으면 1/100 로 추첨한다(포획은 야생 개체의 값을 그대로 넘긴다). */
  shinyOverride?: boolean,
  /** 모양(안농 글자). 이 종에 맞지 않는 값은 저장하지 않는다. */
  form?: string | null,
): string {
  const sp = data.speciesById.get(speciesId)!;
  const nature = data.natures[rng(data.natures.length)]!;
  const ability = rollAbility(sp, rng);
  const ivs = STAT_KEYS.map(() => rng(32));
  const shiny = shinyOverride ?? rollShiny(rng);
  const id = randomUUID();
  db.prepare(
    `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden,
       iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, shiny, form)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, accountId, speciesId, level, expForLevel(data, sp, level), nature.id, ability.id, ability.hidden ? 1 : 0, ...ivs, via, nowMs, shiny ? 1 : 0, form && isValidForm(speciesId, form) ? form : null);
  placeNewCreature(db, accountId, id); // 획득과 위치 배정은 같은 트랜잭션
  markCaught(db, accountId, speciesId, nowMs, shiny); // 도감 기록도 같은 트랜잭션(스타팅·상자·포획 모두 여기를 지난다)
  return id;
}

export function listCreatures(
  db: Database.Database,
  data: LoadedGameData,
  accountId: string,
): CreaturesResponse {
  const rows = db
    .prepare(`SELECT * FROM creatures WHERE account_id = ? ORDER BY created_at_ms, id`)
    .all(accountId) as CreatureRow[];
  const layout = getLayout(db, accountId);
  return { representativeId: visibleRepresentativeId(db, accountId), creatures: rows.map((r) => toCreature(data, r)), ...layout };
}
