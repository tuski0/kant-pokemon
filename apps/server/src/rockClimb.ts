import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import type { FieldMoveResponse } from "@kant/shared";
import type { LoadedGameData } from "@kant/gamedata";
import { FieldMoveError, fieldMove } from "./fieldMove.js";

/** 암벽오르기 암벽 직사각형(월드 칸 좌표, 양 끝 칸 포함). world.json 의 rockClimbs. */
export interface RockRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 내 위치가 암벽 앞이라고 인정하는 거리: 암벽 칸에서 맨해튼 거리(칸 보고가 한두 걸음 늦을 수 있어서 넉넉히 둔다). */
export const ROCK_CLIMB_RANGE = 3;

/** 월드의 암벽 칸을 안다. 암벽오르기를 쓸 때 서버가 내 위치가 암벽 앞인지 확인한다(클라이언트만 믿지 않는다). */
export class RockClimbWorld {
  constructor(private rects: RockRect[]) {}
  /** (x, y) 에서 암벽 칸까지 거리가 ROCK_CLIMB_RANGE 이내인가 */
  near(x: number, y: number): boolean {
    return this.rects.some((r) => {
      const dx = Math.max(r.x0 - x, 0, x - r.x1);
      const dy = Math.max(r.y0 - y, 0, y - r.y1);
      return dx + dy <= ROCK_CLIMB_RANGE;
    });
  }
}

const isRect = (r: unknown): r is RockRect => {
  const o = r as Record<string, unknown> | null;
  return !!o && typeof o === "object" && ["x0", "y0", "x1", "y1"].every((k) => Number.isInteger(o[k]));
};

/** fieldDir 의 world.json 에서 암벽을 읽는다. 파일이 없거나 깨졌으면 null(암벽오르기는 쓸 수 없다). */
export function loadRockClimbWorld(fieldDir: string | null): RockClimbWorld | null {
  if (!fieldDir) return null;
  try {
    const f = path.join(fieldDir, "world.json");
    if (!fs.existsSync(f)) return null;
    const j = JSON.parse(fs.readFileSync(f, "utf8")) as { rockClimbs?: unknown };
    return Array.isArray(j.rockClimbs) && j.rockClimbs.every(isRect) ? new RockClimbWorld(j.rockClimbs as RockRect[]) : null;
  } catch {
    return null;
  }
}

/**
 * 암벽오르기를 쓸 수 있는지 서버가 판정한다: 조건(뱃지 1개 이상 + 파티에 암벽오르기, 전투 중 아님)과 내 위치가 암벽 앞인지.
 * 오류 코드: battle_active(409)·no_badge(403)·no_move_pokemon(403)·no_field(404)·no_position(400)·too_far(400). 상태는 저장하지 않는다(위치 이동은 클라이언트가 칸 보고로 알린다).
 */
export function rockClimbCheck(
  db: Database.Database,
  data: LoadedGameData,
  world: RockClimbWorld | null,
  accountId: string,
  pos: { x: number; y: number } | null,
): FieldMoveResponse {
  const res = fieldMove(db, data, accountId, "rockclimb");
  if (!world) throw new FieldMoveError(404, "no_field");
  if (!pos) throw new FieldMoveError(400, "no_position");
  if (!world.near(pos.x, pos.y)) throw new FieldMoveError(400, "too_far");
  return res;
}
