import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { BERRY_IDS, BERRY_MAX, BERRY_MIN, SHOP_ITEMS, kstDay, type BerriesResponse, type BerryPickResponse } from "@kant/shared";
import { WildError } from "./wild.js";

/** 열매나무(world.json 의 berries, 월드 칸 좌표). 지도의 `berry:` 줄이 원본이고 id 는 걷기 내보내기가 정한다. */
export interface BerryTree {
  id: string;
  item: string;
  x: number;
  y: number;
}

/** 바라보고 A 를 누를 때 내 위치와 나무 칸 사이에 허용하는 거리(맨해튼, 칸 보고가 한 걸음 늦을 수 있어 넉넉히) */
export const BERRY_RANGE = 2;

export function loadBerries(fieldDir: string | null): BerryTree[] {
  if (!fieldDir) return [];
  try {
    const f = path.join(fieldDir, "world.json");
    if (!fs.existsSync(f)) return [];
    const j = JSON.parse(fs.readFileSync(f, "utf8")) as { berries?: unknown };
    if (!Array.isArray(j.berries)) return [];
    return (j.berries as BerryTree[]).filter(
      (b) => typeof b.id === "string" && Number.isInteger(b.x) && Number.isInteger(b.y) && (BERRY_IDS as readonly string[]).includes(b.item),
    );
  } catch {
    return [];
  }
}

/** 오늘(KST) 이미 딴 나무 목록. */
export function pickedToday(db: Database.Database, accountId: string, nowMs: number): BerriesResponse {
  const day = kstDay(nowMs);
  const rows = db.prepare(`SELECT tree_id FROM berry_picks WHERE account_id = ? AND day = ? ORDER BY tree_id`).all(accountId, day) as { tree_id: string }[];
  return { picked: rows.map((r) => r.tree_id), day };
}

/**
 * 열매 따기: 나무마다 계정당 KST 하루에 한 번. 기록과 지급을 한 트랜잭션으로 하고(PRIMARY KEY 가 두 번 지급을 막는다),
 * 위치는 서버가 아는 칸 보고로 확인한다(모르는 id 404, 오늘 이미 땄으면 409, 멀면 400). 개수 1~3 은 서버가 뽑는다.
 */
export function pickBerry(db: Database.Database, trees: BerryTree[], accountId: string, idRaw: unknown, pos: { x: number; y: number } | null, nowMs: number, rand: () => number = Math.random): BerryPickResponse {
  const tree = typeof idRaw === "string" ? trees.find((t) => t.id === idRaw) : undefined;
  if (!tree) throw new WildError(404, "not_found");
  const day = kstDay(nowMs);
  return db.transaction(() => {
    if (db.prepare(`SELECT 1 FROM berry_picks WHERE account_id = ? AND tree_id = ? AND day = ?`).get(accountId, tree.id, day)) throw new WildError(409, "already_picked");
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new WildError(409, "battle_active");
    if (!pos || Math.abs(pos.x - tree.x) + Math.abs(pos.y - tree.y) > BERRY_RANGE) throw new WildError(400, "too_far");
    const qty = BERRY_MIN + Math.floor(rand() * (BERRY_MAX - BERRY_MIN + 1));
    db.prepare(`INSERT INTO berry_picks (account_id, tree_id, day, picked_at_ms) VALUES (?, ?, ?, ?)`).run(accountId, tree.id, day, nowMs);
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(account_id, item) DO UPDATE SET qty = qty + excluded.qty`).run(accountId, tree.item, qty);
    return { ok: true as const, item: tree.item, nameKo: SHOP_ITEMS.find((i) => i.id === tree.item)?.nameKo ?? tree.item, qty };
  })();
}
