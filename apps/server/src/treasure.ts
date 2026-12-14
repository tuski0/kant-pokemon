import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { TREASURE_REWARD_INPUT, TREASURE_SPOTS, TREASURE_STEPS, type TreasureResponse, type TreasureSearchResponse } from "@kant/shared";
import { WildError } from "./wild.js";

/** 조사할 때 내 위치와 그 칸 사이에 허용하는 거리(맨해튼). 칸 보고가 한 걸음 늦을 수 있어 열매나무와 같이 넉넉히 둔다. */
export const TREASURE_RANGE = 2;

/** 조사 칸의 월드 칸 좌표(world.json 의 지도 위치 + 지도 안 좌표). world.json 이 없거나 지도를 못 찾으면 그 칸은 null(위치 확인 건너뜀: 시험·옛 서버). */
export function loadTreasureCells(fieldDir: string | null): ({ x: number; y: number } | null)[] {
  const none = TREASURE_SPOTS.map(() => null);
  if (!fieldDir) return none;
  try {
    const f = path.join(fieldDir, "world.json");
    if (!fs.existsSync(f)) return none;
    const j = JSON.parse(fs.readFileSync(f, "utf8")) as { maps?: { id: string; x: number; y: number }[] };
    return TREASURE_SPOTS.map((s) => {
      const m = j.maps?.find((mm) => mm.id === s.map);
      return m && Number.isInteger(m.x) && Number.isInteger(m.y) ? { x: m.x + s.x, y: m.y + s.y } : null;
    });
  } catch {
    return none;
  }
}

export function getTreasure(db: Database.Database, accountId: string): TreasureResponse {
  const r = db.prepare(`SELECT progress FROM treasure_progress WHERE account_id = ?`).get(accountId) as { progress: number } | undefined;
  return { progress: r?.progress ?? 0 };
}

/**
 * 보물찾기 조사: spot(0~6) 칸을 바라보고 A. 위치는 서버가 아는 칸 보고로 확인한다(멀면 400 too_far).
 * 차례인 칸(spot == progress)이면 진행을 한 칸 올린다. 마지막 칸이면 같은 트랜잭션에서 입력 10,000 + 이로치 확정 알 1개를 준다
 * (진행 기록이 순서를 강제하고 마지막 칸은 progress 가 6일 때만 통과하므로 재전송해도 두 번 주지 않는다).
 * 이미 찾은 칸(spot < progress)은 `again`(문장만 다시), 아직 차례가 아니면(spot > progress) `nothing`(아무것도 쓰지 않는다).
 */
export function searchTreasure(
  db: Database.Database,
  cells: readonly ({ x: number; y: number } | null)[],
  accountId: string,
  spotRaw: unknown,
  pos: { x: number; y: number } | null,
  nowMs: number,
): TreasureSearchResponse {
  if (typeof spotRaw !== "number" || !Number.isInteger(spotRaw) || spotRaw < 0 || spotRaw >= TREASURE_STEPS) throw new WildError(400, "invalid_spot");
  const spot = spotRaw;
  const cell = cells[spot] ?? null;
  return db.transaction((): TreasureSearchResponse => {
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new WildError(409, "battle_active");
    if (cell && (!pos || Math.abs(pos.x - cell.x) + Math.abs(pos.y - cell.y) > TREASURE_RANGE)) throw new WildError(400, "too_far");
    const progress = getTreasure(db, accountId).progress;
    if (spot < progress) return { ok: true, status: "again", spot, progress };
    if (spot > progress) return { ok: true, status: "nothing", spot, progress };
    const next = progress + 1;
    db.prepare(
      `INSERT INTO treasure_progress (account_id, progress, updated_at_ms) VALUES (?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET progress = excluded.progress, updated_at_ms = excluded.updated_at_ms`,
    ).run(accountId, next, nowMs);
    if (next < TREASURE_STEPS) return { ok: true, status: "found", spot, progress: next };
    db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(accountId, nowMs);
    db.prepare(`UPDATE players SET input_balance = input_balance + ?, eggs = eggs + 1, shiny_eggs = shiny_eggs + 1 WHERE id = ?`).run(TREASURE_REWARD_INPUT, accountId);
    return { ok: true, status: "found", spot, progress: next, reward: { input: TREASURE_REWARD_INPUT, shinyEgg: true } };
  })();
}
