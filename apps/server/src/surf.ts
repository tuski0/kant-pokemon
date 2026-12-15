import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import type { FieldMoveResponse } from "@kant/shared";
import type { LoadedGameData } from "@kant/gamedata";
import { FieldMoveError, fieldMove } from "./fieldMove.js";

/** 월드의 물 칸을 안다(world.json 의 충돌 격자에서 '~'). 파도타기에 올라탈 칸과 바다 야생 만남 위치를 확인하는 데 쓴다. */
export class SurfWorld {
  constructor(private rows: string[]) {}
  isWater(x: number, y: number): boolean {
    return this.rows[y]?.[x] === "~";
  }
}

/** fieldDir 의 world.json 에서 충돌 격자를 읽는다. 없거나 깨졌으면 null(파도타기는 쓸 수 없다). */
export function loadSurfWorld(fieldDir: string | null): SurfWorld | null {
  if (!fieldDir) return null;
  try {
    const f = path.join(fieldDir, "world.json");
    if (!fs.existsSync(f)) return null;
    const j = JSON.parse(fs.readFileSync(f, "utf8")) as { collision?: unknown };
    return Array.isArray(j.collision) && j.collision.every((r) => typeof r === "string") ? new SurfWorld(j.collision as string[]) : null;
  } catch {
    return null;
  }
}

/** 올라탈 때 내 위치와 바라보는 물 칸 사이에 허용하는 거리(칸 보고가 한두 걸음 늦을 수 있어서 넉넉히 둔다) */
export const SURF_BOARD_RANGE = 2;

/**
 * 파도타기 중인 계정을 메모리에 둔다(저장하지 않는다. 서버를 다시 켜면 다시 올라타야 한다).
 * 올라타기: 조건(뱃지·파티에 파도타기) + 내 위치가 물 칸(또는 그 바로 옆)인지 서버가 확인한다.
 * 내리기: 칸 보고가 물이 아닌 칸이면 자동으로 내린 것으로 본다.
 */
export class SurfState {
  private on = new Set<string>();

  constructor(
    private world: SurfWorld | null,
    private posOf: (id: string) => { x: number; y: number } | null,
  ) {}

  active(accountId: string): boolean {
    return this.on.has(accountId);
  }

  /** 재연결 후 서버가 수락한 물 위의 위치에서만, 최초 승선과 같은 조건으로 상태를 복구한다. */
  resume(db: Database.Database, data: LoadedGameData, accountId: string): void {
    if (this.active(accountId)) return;
    const p = this.posOf(accountId);
    if (!p || !this.world?.isWater(p.x, p.y)) return;
    try {
      this.board(db, data, accountId, p);
    } catch (error) {
      if (!(error instanceof FieldMoveError)) throw error;
    }
  }

  /** 칸 보고. 물이 아닌 칸에 서 있으면 파도타기를 끝낸다. */
  observe(accountId: string, x: number, y: number): void {
    if (this.on.has(accountId) && this.world && !this.world.isWater(x, y)) this.on.delete(accountId);
  }

  /** 바다 야생을 만날 수 있는가: 파도타기 중이고 지금 위치가 물 칸일 때만. */
  seaEncounterOk(accountId: string): boolean {
    const p = this.posOf(accountId);
    return this.on.has(accountId) && p !== null && this.world !== null && this.world.isWater(p.x, p.y);
  }

  /**
   * 낚시: 파도타기 중이 아니고, 바라보는 칸이 물이고, 내 위치가 그 칸 가까이여야 한다. 안 맞으면 오류 코드(400)를 돌려준다.
   * 월드 격자를 모르면(필드 자료 없음) 낚시도 할 수 없다.
   */
  fishCheck(accountId: string, target: unknown): { x: number; y: number } {
    const t = target as { x?: unknown; y?: unknown } | null;
    if (!t || typeof t !== "object" || !Number.isInteger(t.x) || !Number.isInteger(t.y)) throw new FieldMoveError(400, "invalid_target");
    if (!this.world) throw new FieldMoveError(404, "no_field");
    if (this.on.has(accountId)) throw new FieldMoveError(400, "surfing");
    const tx = t.x as number;
    const ty = t.y as number;
    if (!this.world.isWater(tx, ty)) throw new FieldMoveError(400, "not_water");
    const p = this.posOf(accountId);
    if (!p) throw new FieldMoveError(400, "no_position");
    if (Math.abs(p.x - tx) + Math.abs(p.y - ty) > SURF_BOARD_RANGE) throw new FieldMoveError(400, "too_far");
    return { x: tx, y: ty };
  }

  forget(accountId: string): void {
    this.on.delete(accountId);
  }

  /** 올라탄다. target 은 바라보는 물 칸(내 칸이 이미 물이면 내 칸). 오류는 FieldMoveError(status, code). */
  board(db: Database.Database, data: LoadedGameData, accountId: string, target: unknown): FieldMoveResponse {
    const t = target as { x?: unknown; y?: unknown } | null;
    if (!t || typeof t !== "object" || !Number.isInteger(t.x) || !Number.isInteger(t.y)) throw new FieldMoveError(400, "invalid_target");
    const tx = t.x as number;
    const ty = t.y as number;
    const res = fieldMove(db, data, accountId, "surf"); // battle_active·no_badge·no_move_pokemon
    if (!this.world) throw new FieldMoveError(404, "no_field");
    if (!this.world.isWater(tx, ty)) throw new FieldMoveError(400, "not_water");
    const p = this.posOf(accountId);
    if (!p) throw new FieldMoveError(400, "no_position");
    if (Math.abs(p.x - tx) + Math.abs(p.y - ty) > SURF_BOARD_RANGE) throw new FieldMoveError(400, "too_far");
    this.on.add(accountId);
    return res;
  }
}
