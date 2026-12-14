import type Database from "better-sqlite3";
import { MAX_GENERATION, type LoadedGameData } from "@kant/gamedata";
import { SHOP_ITEMS, type DexEntry, type DexGenReward, type DexResponse, type DexRewardResponse, type DexRewardStage } from "@kant/shared";

export const DEX_PATH = "/pokedex";
export const DEX_REWARD_PATH = "/pokedex/reward";

/** 세대 완성 보상. 완성의 물건은 마스터볼 1개이고, 게임에 마스터볼이 없으면 상점에서 파는 가장 비싼 볼 10개다. */
export const DEX_REWARD_INPUT: Record<DexRewardStage, number> = { half: 2000, full: 10000 };
export function dexFullItems(): { item: string; nameKo: string; qty: number }[] {
  const master = (SHOP_ITEMS as readonly { id: string; nameKo: string }[]).find((i) => i.id === "master-ball" && !("noShop" in i)); // 상점에 파는 마스터볼이 아니면(리그 우승 보상 전용) 도감 보상은 그대로 볼 10개
  if (master) return [{ item: master.id, nameKo: master.nameKo, qty: 1 }];
  const balls = SHOP_ITEMS.filter((i) => i.cat === "ball");
  const best = balls.reduce((a, b) => (b.price > a.price ? b : a));
  return [{ item: best.id, nameKo: best.nameKo, qty: 10 }];
}

export class DexRewardError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

/** 열린 세대의 보상 대상 종 id: 그 세대 종에서 환상 종을 뺀 것. */
function rewardTargets(data: LoadedGameData, generation: number): number[] {
  return data.species.filter((s) => s.generation === generation && !s.isMythical).map((s) => s.id);
}
const stageMet = (stage: DexRewardStage, caught: number, total: number) => total > 0 && (stage === "half" ? caught * 2 >= total : caught === total);

function claimedStages(db: Database.Database, accountId: string, generation: number): Set<string> {
  return new Set((db.prepare(`SELECT stage FROM dex_rewards WHERE account_id = ? AND generation = ?`).all(accountId, generation) as { stage: string }[]).map((r) => r.stage));
}
function caughtOf(db: Database.Database, accountId: string, targets: number[]): number {
  const set = new Set(targets);
  const rows = db.prepare(`SELECT species_id FROM pokedex WHERE account_id = ? AND caught_at_ms IS NOT NULL`).all(accountId) as { species_id: number }[];
  return rows.filter((r) => set.has(r.species_id)).length;
}

/** 세대별 보상 상태(열린 세대 전부). */
export function dexRewards(db: Database.Database, data: LoadedGameData, accountId: string): DexGenReward[] {
  const out: DexGenReward[] = [];
  for (let g = 1; g <= MAX_GENERATION; g++) {
    const targets = rewardTargets(data, g);
    if (targets.length === 0) continue;
    const caught = caughtOf(db, accountId, targets);
    const done = claimedStages(db, accountId, g);
    const st = (stage: DexRewardStage) => ({ claimed: done.has(stage), claimable: !done.has(stage) && stageMet(stage, caught, targets.length) });
    out.push({ generation: g, total: targets.length, caught, half: st("half"), full: st("full") });
  }
  return out;
}

/**
 * 보상 받기. 서버가 잡은 수를 다시 세어 판정하고, 입력·물건 지급과 받음 기록을 한 트랜잭션에 넣는다.
 * 이미 받은 단계면 아무것도 더 주지 않고 같은 내용(alreadyClaimed)을 돌려준다.
 */
export function claimDexReward(db: Database.Database, data: LoadedGameData, accountId: string, body: unknown, nowMs: number = Date.now()): DexRewardResponse {
  const b = (body ?? {}) as { generation?: unknown; stage?: unknown };
  const g = b.generation;
  const stage = b.stage;
  if (typeof g !== "number" || !Number.isInteger(g) || g < 1 || g > MAX_GENERATION || (stage !== "half" && stage !== "full")) throw new DexRewardError(400, "invalid_request");
  return db.transaction((): DexRewardResponse => {
    const items = stage === "full" ? dexFullItems() : [];
    const input = DEX_REWARD_INPUT[stage];
    const balanceOf = () => (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(accountId) as { b: number } | undefined)?.b ?? 0;
    const already = db.prepare(`SELECT 1 FROM dex_rewards WHERE account_id = ? AND generation = ? AND stage = ?`).get(accountId, g, stage);
    if (already) return { generation: g, stage, alreadyClaimed: true, input, items, balance: balanceOf() };
    const targets = rewardTargets(data, g);
    if (!stageMet(stage, caughtOf(db, accountId, targets), targets.length)) throw new DexRewardError(409, "not_eligible");
    db.prepare(`INSERT INTO dex_rewards (account_id, generation, stage, claimed_at_ms) VALUES (?, ?, ?, ?)`).run(accountId, g, stage, nowMs);
    db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(accountId, nowMs);
    db.prepare(`UPDATE players SET input_balance = input_balance + ? WHERE id = ?`).run(input, accountId);
    for (const it of items) {
      db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(account_id, item) DO UPDATE SET qty = qty + excluded.qty`).run(accountId, it.item, it.qty);
    }
    return { generation: g, stage, alreadyClaimed: false, input, items, balance: balanceOf() };
  })();
}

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
  return { total: entries.length, seen, caught, shinyCaught, entries, rewards: dexRewards(db, data, accountId) };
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
