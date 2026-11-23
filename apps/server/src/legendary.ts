import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import type { LegendariesResponse } from "@kant/shared";
import { startWild, WildError, type WildCtx } from "./wild.js";

/** 전설 포켓몬 자리(world.json 의 legendaries, 월드 칸 좌표). 지도의 `legendary:` 줄이 원본이다. */
export interface LegendarySpot {
  id: string;
  species: number;
  level: number;
  x: number;
  y: number;
}

/** 바라보고 A 를 누를 때 내 위치와 전설 칸 사이에 허용하는 거리(맨해튼, 칸 보고가 한 걸음 늦을 수 있어 넉넉히) */
export const LEGENDARY_RANGE = 2;

export function loadLegendaries(fieldDir: string | null): LegendarySpot[] {
  if (!fieldDir) return [];
  try {
    const f = path.join(fieldDir, "world.json");
    if (!fs.existsSync(f)) return [];
    const j = JSON.parse(fs.readFileSync(f, "utf8")) as { legendaries?: unknown };
    if (!Array.isArray(j.legendaries)) return [];
    return (j.legendaries as LegendarySpot[]).filter((l) => typeof l.id === "string" && Number.isInteger(l.species) && Number.isInteger(l.level) && Number.isInteger(l.x) && Number.isInteger(l.y));
  } catch {
    return [];
  }
}

export function caughtLegendaries(db: Database.Database, accountId: string): LegendariesResponse {
  const rows = db.prepare(`SELECT legendary_id FROM legendary_caught WHERE account_id = ? ORDER BY legendary_id`).all(accountId) as { legendary_id: string }[];
  return { caught: rows.map((r) => r.legendary_id) };
}

/** 전설 포켓몬 전투를 건다. 이미 잡은 계정은 409 already_caught, 멀면 400 too_far, 모르는 id 는 404. */
export function startLegendary(db: Database.Database, ctx: WildCtx, spots: LegendarySpot[], accountId: string, idRaw: unknown, pos: { x: number; y: number } | null) {
  const spot = typeof idRaw === "string" ? spots.find((s) => s.id === idRaw) : undefined;
  if (!spot) throw new WildError(404, "not_found");
  if (db.prepare(`SELECT 1 FROM legendary_caught WHERE account_id = ? AND legendary_id = ?`).get(accountId, spot.id)) throw new WildError(409, "already_caught");
  if (!pos || Math.abs(pos.x - spot.x) + Math.abs(pos.y - spot.y) > LEGENDARY_RANGE) throw new WildError(400, "too_far");
  return startWild(db, ctx, accountId, 6, false, { id: spot.species, level: spot.level, legendary: spot.id });
}
