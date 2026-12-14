import type Database from "better-sqlite3";
import type { LoadedGameData } from "@kant/gamedata";
import { LEAGUE_FIRST_CLEAR, SHOP_ITEMS, type HallEntry, type HallMember, type HallResponse } from "@kant/shared";
import { redBeaten } from "./red.js";
import { TRAINER_DEFS, trainerDef } from "./trainers.js";

/**
 * 포켓몬리그 연전(2026-12-14, 원작 HGSS 방식). 서버가 기준 상태다.
 * - 도전은 일목 방에서 시작하고 순서대로만 싸운다: league_runs.step = 이긴 방 수. 방 index 는 step 과 같아야 시작한다.
 * - 지거나(전멸), 센터에서 회복하거나, 리그 밖(필드)으로 나가면 도전이 끝난다(행을 지움 → 일목부터 다시).
 * - 챔피언을 이기면 league_clears 에 한 줄(그때 파티)을 남기고, 계정당 처음 한 번만 우승 보상(입력 20,000 + 마스터볼 1개)을 같은 트랜잭션에서 준다(4단계). 그 뒤 step 5 는 "도전 완료" 상태로 남고, 리그를 나가야 다시 도전할 수 있다.
 * - 방 사이에 센터 회복은 없지만 가방 회복약은 쓸 수 있다(전투 밖 /bag/use 는 그대로 동작한다).
 */
export class LeagueError extends Error {
  constructor(
    public status: number,
    public code: string,
    public extra?: Record<string, unknown>,
  ) {
    super(code);
  }
}

/** 연전 순서대로의 트레이너 id */
export const LEAGUE_ORDER: string[] = TRAINER_DEFS.filter((d) => d.league).sort((a, b) => a.league!.index - b.league!.index).map((d) => d.id);

export const isLeagueTrainer = (id: unknown): boolean => typeof id === "string" && LEAGUE_ORDER.includes(id);

export const leagueStep = (db: Database.Database, accountId: string): number | null =>
  (db.prepare(`SELECT step FROM league_runs WHERE account_id = ?`).get(accountId) as { step: number } | undefined)?.step ?? null;

/** 이긴 방 id 목록(클라이언트가 문을 열고 안내를 고르는 데 쓴다. GET /trainers 의 defeated 에 합친다). */
export const leagueDefeatedIds = (db: Database.Database, accountId: string): string[] => LEAGUE_ORDER.slice(0, leagueStep(db, accountId) ?? 0);

/**
 * 이 방(index)과 싸울 수 있는지 확인하고, 일목이면 도전을 시작(행 만들기)한다. 호출하는 쪽의 트랜잭션 안에서 부른다.
 * 일목: 도전 기록이 없거나 step 0 이면 시작, step ≥ 1 이면 already_defeated(리그 밖으로 나갔다 와야 다시 시작).
 * 그 밖: 앞 방까지 이긴 상태(step == index)여야 하고, 이미 이긴 방은 already_defeated, 앞 방을 안 이겼으면 order_required.
 */
export function leagueEnter(db: Database.Database, accountId: string, trainerId: string, now: number): void {
  const index = trainerDef(trainerId)?.league?.index;
  if (index === undefined) throw new LeagueError(400, "invalid_trainer");
  const step = leagueStep(db, accountId);
  if (index === 0) {
    if (step !== null && step >= 1) throw new LeagueError(409, "already_defeated");
    if (step === null) db.prepare(`INSERT INTO league_runs (account_id, step, started_at_ms) VALUES (?, 0, ?)`).run(accountId, now);
    return;
  }
  if (step === null || step < index) throw new LeagueError(409, "order_required", { needs: LEAGUE_ORDER[index - 1] });
  if (step > index) throw new LeagueError(409, "already_defeated");
}

/** 지금 파티(파티 칸 순서)를 전당 기록용으로 줄인다. */
function partySnapshot(db: Database.Database, accountId: string): { speciesId: number; level: number; shiny?: true; form?: string }[] {
  const rows = db.prepare(`SELECT species_id, level, shiny, form FROM creatures WHERE account_id = ? AND party_slot IS NOT NULL ORDER BY party_slot`).all(accountId) as { species_id: number; level: number; shiny: number; form: string | null }[];
  return rows.map((r) => ({ speciesId: r.species_id, level: r.level, ...(r.shiny === 1 ? { shiny: true as const } : {}), ...(r.form ? { form: r.form } : {}) }));
}

const masterBallName = (): string => SHOP_ITEMS.find((i) => i.id === LEAGUE_FIRST_CLEAR.item)?.nameKo ?? LEAGUE_FIRST_CLEAR.item;

/**
 * 이 방을 이겼다고 기록한다(한 번만: step 이 정확히 index 일 때만 올라가서, 같은 승리를 다시 처리해도 두 번 오르지 않는다).
 * 챔피언(마지막 방)이면 league_clears 에 한 줄(그때 파티)을 더하고, 이 계정의 첫 우승이면 보상(입력 20,000회 + 마스터볼 1개)을 같은 트랜잭션에서 준다. 처리했으면 true.
 */
export function leagueWin(db: Database.Database, accountId: string, trainerId: string, now: number): boolean {
  const index = trainerDef(trainerId)?.league?.index;
  if (index === undefined) return false;
  if (db.prepare(`UPDATE league_runs SET step = ? WHERE account_id = ? AND step = ?`).run(index + 1, accountId, index).changes !== 1) return false;
  if (index === LEAGUE_ORDER.length - 1) {
    // 첫 우승 보상은 league_rewards 의 PRIMARY KEY 가 한 번만 허락한다
    const first = db.prepare(`INSERT OR IGNORE INTO league_rewards (account_id, claimed_at_ms) VALUES (?, ?)`).run(accountId, now).changes === 1;
    db.prepare(`INSERT INTO league_clears (account_id, cleared_at_ms, party_json, reward_input, reward_item) VALUES (?, ?, ?, ?, ?)`).run(accountId, now, JSON.stringify(partySnapshot(db, accountId)), first ? LEAGUE_FIRST_CLEAR.input : 0, first ? LEAGUE_FIRST_CLEAR.item : null);
    if (first) {
      db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(accountId, now);
      db.prepare(`UPDATE players SET input_balance = input_balance + ? WHERE id = ?`).run(LEAGUE_FIRST_CLEAR.input, accountId);
      db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(account_id, item) DO UPDATE SET qty = qty + excluded.qty`).run(accountId, LEAGUE_FIRST_CLEAR.item, LEAGUE_FIRST_CLEAR.qty);
    }
  }
  return true;
}

export const HALL_LIMIT = 50;

/** 명예의 전당 목록(최근 순). 로그인한 누구나 읽는다. 보상은 내 기록에만 붙인다. */
export function hallList(db: Database.Database, data: LoadedGameData, accountId: string): HallResponse {
  const rows = db
    .prepare(
      `SELECT c.id AS id, c.account_id AS account_id, COALESCE(p.trainer_name, a.login_id) AS name, c.cleared_at_ms AS at, c.party_json AS party, c.reward_input AS rin, c.reward_item AS ritem
         FROM league_clears c JOIN accounts a ON a.id = c.account_id LEFT JOIN players p ON p.id = c.account_id
        ORDER BY c.cleared_at_ms DESC, c.id DESC LIMIT ?`,
    )
    .all(HALL_LIMIT) as { id: number; account_id: string; name: string; at: number; party: string | null; rin: number; ritem: string | null }[];
  const entries = rows.map((r): HallEntry => {
    const party = (r.party ? (JSON.parse(r.party) as { speciesId: number; level: number; shiny?: boolean; form?: string }[]) : []).map(
      (m): HallMember => ({ speciesId: m.speciesId, nameKo: data.speciesById.get(m.speciesId)?.nameKo ?? `#${m.speciesId}`, level: m.level, ...(m.shiny ? { shiny: true } : {}), ...(m.form ? { form: m.form } : {}) }),
    );
    const mine = r.account_id === accountId;
    const red = redBeaten(db, r.account_id);
    return { id: r.id, name: r.name, clearedAtMs: r.at, party, mine, ...(red ? { redBeaten: true as const } : {}), ...(mine && r.ritem ? { reward: { input: r.rin, items: [{ item: r.ritem, nameKo: masterBallName(), qty: LEAGUE_FIRST_CLEAR.qty }] } } : {}) };
  });
  return { entries };
}

/** 도전을 끝낸다(패배·센터 회복·리그 밖으로 나감). 도전 중이 아니면 아무 일도 없다. */
export function leagueReset(db: Database.Database, accountId: string): boolean {
  return db.prepare(`DELETE FROM league_runs WHERE account_id = ?`).run(accountId).changes > 0;
}

/** 전당 장면이 끝났을 때: 챔피언까지 이긴 도전(step 5)이면 끝내서 다음 도전을 일목부터 열어 준다. 그 밖엔 아무 일도 없다(true = 끝냈다). */
export function leagueFinish(db: Database.Database, accountId: string): boolean {
  return db.prepare(`DELETE FROM league_runs WHERE account_id = ? AND step >= ?`).run(accountId, LEAGUE_ORDER.length).changes > 0;
}

/** 서버 시작 때 도전 중인 계정(앱의 위치 메시지로 리그 이탈을 가리려고 메모리에 둔다). */
export const leagueActiveAccounts = (db: Database.Database): Set<string> => {
  try {
    return new Set((db.prepare(`SELECT account_id FROM league_runs`).all() as { account_id: string }[]).map((r) => r.account_id));
  } catch {
    return new Set(); // 아직 마이그레이션 전인 DB(일부 시험)
  }
};
