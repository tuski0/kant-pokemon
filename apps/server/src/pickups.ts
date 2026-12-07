import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { ALPH_HIDDEN, ALPH_PUZZLES, SHOP_ITEMS, interiorPickups, type AlphPuzzleId, type PickupTakeResponse, type PickupsResponse } from "@kant/shared";
import { hiddenRoomOpened } from "./alph.js";
import { WildError } from "./wild.js";

/** 고정 위치 줍기 아이템(world.json 의 pickups, 월드 칸 좌표). 지도의 `pickup:` 줄이 원본이다. */
export interface PickupSpot {
  id: string;
  item: string;
  qty: number;
  x: number;
  y: number;
  /** 있으면 필드 칸이 아니라 알프 숨은 아이템 방 안의 줍기다(그 방을 연 계정만 줍는다. 위치 확인은 하지 않는다). */
  room?: AlphPuzzleId;
  /** true 면 건물 안(새싹탑 등)의 줍기다. 위치 확인 없이 계정당 한 번만 준다(shared INTERIORS 의 items 가 원본). */
  indoor?: true;
}

/** 건물 안 줍기(새싹탑 각 층의 아이템). */
export function interiorSpots(): PickupSpot[] {
  return interiorPickups().map((p): PickupSpot => ({ ...p, x: 0, y: 0, indoor: true }));
}

/** 알프 숨은 방 몬스터볼 줍기(shared ALPH_HIDDEN 이 원본). 위치 좌표는 쓰지 않는다. */
export function alphHiddenSpots(): PickupSpot[] {
  return ALPH_PUZZLES.flatMap((p) => ALPH_HIDDEN[p].pickups.map((q): PickupSpot => ({ ...q, x: 0, y: 0, room: p })));
}

/** 바라보고 A 를 누를 때 내 위치와 아이템 칸 사이에 허용하는 거리(맨해튼, 칸 보고가 한 걸음 늦을 수 있어 넉넉히) */
export const PICKUP_RANGE = 2;

export function loadPickups(fieldDir: string | null): PickupSpot[] {
  if (!fieldDir) return [];
  try {
    const f = path.join(fieldDir, "world.json");
    if (!fs.existsSync(f)) return [];
    const j = JSON.parse(fs.readFileSync(f, "utf8")) as { pickups?: unknown };
    if (!Array.isArray(j.pickups)) return [];
    return (j.pickups as PickupSpot[]).filter(
      (p) => typeof p.id === "string" && typeof p.item === "string" && Number.isInteger(p.qty) && p.qty > 0 && Number.isInteger(p.x) && Number.isInteger(p.y) && SHOP_ITEMS.some((i) => i.id === p.item && i.stack),
    );
  } catch {
    return [];
  }
}

export function takenPickups(db: Database.Database, accountId: string): PickupsResponse {
  const rows = db.prepare(`SELECT pickup_id FROM field_pickups WHERE account_id = ? ORDER BY pickup_id`).all(accountId) as { pickup_id: string }[];
  return { taken: rows.map((r) => r.pickup_id) };
}

/**
 * 줍기: 같은 계정은 한 번만. 기록과 지급을 한 트랜잭션으로 하고(PRIMARY KEY 가 두 번 지급을 막는다),
 * 위치는 서버가 아는 칸 보고로 확인한다(모르는 id 404, 이미 주웠으면 409, 멀면 400).
 */
export function takePickup(db: Database.Database, spots: PickupSpot[], accountId: string, idRaw: unknown, pos: { x: number; y: number } | null, nowMs: number): PickupTakeResponse {
  const spot = typeof idRaw === "string" ? spots.find((s) => s.id === idRaw) : undefined;
  if (!spot) throw new WildError(404, "not_found");
  return db.transaction(() => {
    if (db.prepare(`SELECT 1 FROM field_pickups WHERE account_id = ? AND pickup_id = ?`).get(accountId, spot.id)) throw new WildError(409, "already_taken");
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new WildError(409, "battle_active");
    if (spot.room) {
      if (!hiddenRoomOpened(db, accountId, spot.room)) throw new WildError(403, "not_opened");
    } else if (spot.indoor) {
      // 건물 안 줍기: 위치는 확인하지 않는다(바라보고 A 는 앱이 걸러 준다)
    } else if (!pos || Math.abs(pos.x - spot.x) + Math.abs(pos.y - spot.y) > PICKUP_RANGE) throw new WildError(400, "too_far");
    db.prepare(`INSERT INTO field_pickups (account_id, pickup_id, taken_at_ms) VALUES (?, ?, ?)`).run(accountId, spot.id, nowMs);
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(account_id, item) DO UPDATE SET qty = qty + excluded.qty`).run(accountId, spot.item, spot.qty);
    return { ok: true as const, item: spot.item, nameKo: SHOP_ITEMS.find((i) => i.id === spot.item)?.nameKo ?? spot.item, qty: spot.qty };
  })();
}
