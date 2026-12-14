import type Database from "better-sqlite3";
import { TRAINER_DEFS, trainerDef } from "./trainers.js";

/**
 * 포켓몬리그 연전(2026-12-14, 원작 HGSS 방식). 서버가 기준 상태다.
 * - 도전은 일목 방에서 시작하고 순서대로만 싸운다: league_runs.step = 이긴 방 수. 방 index 는 step 과 같아야 시작한다.
 * - 지거나(전멸), 센터에서 회복하거나, 리그 밖(필드)으로 나가면 도전이 끝난다(행을 지움 → 일목부터 다시).
 * - 챔피언을 이기면 league_clears 에 한 줄을 남긴다(전당 기록·보상은 다음 단계). 그 뒤 step 5 는 "도전 완료" 상태로 남고, 리그를 나가야 다시 도전할 수 있다.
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

/**
 * 이 방을 이겼다고 기록한다(한 번만: step 이 정확히 index 일 때만 올라가서, 같은 승리를 다시 처리해도 두 번 오르지 않는다).
 * 챔피언(마지막 방)이면 league_clears 에 한 줄을 더한다. 처리했으면 true.
 */
export function leagueWin(db: Database.Database, accountId: string, trainerId: string, now: number): boolean {
  const index = trainerDef(trainerId)?.league?.index;
  if (index === undefined) return false;
  if (db.prepare(`UPDATE league_runs SET step = ? WHERE account_id = ? AND step = ?`).run(index + 1, accountId, index).changes !== 1) return false;
  if (index === LEAGUE_ORDER.length - 1) db.prepare(`INSERT INTO league_clears (account_id, cleared_at_ms) VALUES (?, ?)`).run(accountId, now);
  return true;
}

/** 도전을 끝낸다(패배·센터 회복·리그 밖으로 나감). 도전 중이 아니면 아무 일도 없다. */
export function leagueReset(db: Database.Database, accountId: string): boolean {
  return db.prepare(`DELETE FROM league_runs WHERE account_id = ?`).run(accountId).changes > 0;
}

/** 서버 시작 때 도전 중인 계정(앱의 위치 메시지로 리그 이탈을 가리려고 메모리에 둔다). */
export const leagueActiveAccounts = (db: Database.Database): Set<string> => {
  try {
    return new Set((db.prepare(`SELECT account_id FROM league_runs`).all() as { account_id: string }[]).map((r) => r.account_id));
  } catch {
    return new Set(); // 아직 마이그레이션 전인 DB(일부 시험)
  }
};
