import type Database from "better-sqlite3";
import { DEX_CERTIFICATE_ITEM, MAX_STACK, SHOP_ITEMS, isShopItemId, type ShopResponse } from "@kant/shared";

export class ShopError extends Error {
  constructor(
    public status: number,
    public code: string,
    public balance?: number,
  ) {
    super(code);
  }
}

const balanceOf = (db: Database.Database, id: string): number =>
  (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(id) as { b: number } | undefined)?.b ?? 0;

export const ownedItems = (db: Database.Database, id: string): string[] =>
  (db.prepare(`SELECT item FROM player_items WHERE account_id = ?`).all(id) as { item: string }[]).map((r) => r.item);

/** 쌓이는 물건의 개수(볼 등). */
export const bagCounts = (db: Database.Database, id: string): Record<string, number> =>
  Object.fromEntries((db.prepare(`SELECT item, qty FROM player_bag WHERE account_id = ?`).all(id) as { item: string; qty: number }[]).map((r) => [r.item, r.qty]));

export function getShop(db: Database.Database, id: string): ShopResponse {
  const owned = new Set(ownedItems(db, id));
  const bag = bagCounts(db, id);
  return {
    balance: balanceOf(db, id),
    items: SHOP_ITEMS.filter((i) => !("noShop" in i)).map((i) => ({ ...i, owned: owned.has(i.id), count: bag[i.id] ?? 0 })),
    bonusKeys: [DEX_CERTIFICATE_ITEM].filter((k) => owned.has(k)),
    bag, // noShop 물건(이상한사탕·열매·마스터볼)도 가방 화면에 보이도록 전체 개수를 같이 준다
  };
}

/** 가방에서 하나 쓴다(볼 던지기 등). 모자라면 false. */
export function useBagItem(db: Database.Database, id: string, item: string): boolean {
  return db.prepare(`UPDATE player_bag SET qty = qty - 1 WHERE account_id = ? AND item = ? AND qty > 0`).run(id, item).changes === 1;
}

/**
 * 차감과 지급을 한 트랜잭션으로. 중요한 물건은 이미 가졌으면 409, 쌓이는 물건은 요청 번호가 같으면 두 번 처리하지 않고
 * 지금 상태를 돌려준다.
 */
export function buyItem(db: Database.Database, id: string, item: unknown, nowMs: number, opts: { qty?: unknown; requestId?: unknown } = {}): ShopResponse {
  if (!isShopItemId(item)) throw new ShopError(400, "invalid_item");
  const def = SHOP_ITEMS.find((i) => i.id === item)!;
  if ("noShop" in def) throw new ShopError(400, "invalid_item"); // 열매 등은 상점에서 팔지 않는다
  let qty = 1;
  if (def.stack) {
    const q = opts.qty ?? 1;
    if (typeof q !== "number" || !Number.isInteger(q) || q < 1 || q > MAX_STACK) throw new ShopError(400, "invalid_qty");
    qty = q;
    if (typeof opts.requestId !== "string" || opts.requestId.length < 1 || opts.requestId.length > 64) throw new ShopError(400, "request_id_required");
  }
  db.transaction(() => {
    if (def.stack) {
      const dup = db.prepare(`SELECT 1 FROM shop_requests WHERE account_id = ? AND request_id = ?`).get(id, opts.requestId);
      if (dup) return; // 이미 처리한 요청: 다시 차감하지 않는다
      const have = (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(id, item) as { qty: number } | undefined)?.qty ?? 0;
      if (have + qty > MAX_STACK) throw new ShopError(400, "invalid_qty");
    } else if (db.prepare(`SELECT 1 FROM player_items WHERE account_id = ? AND item = ?`).get(id, item)) {
      throw new ShopError(409, "already_owned");
    }
    const total = def.price * qty;
    const bal = balanceOf(db, id);
    if (bal < total) throw new ShopError(400, "not_enough_input", bal);
    db.prepare(`UPDATE players SET input_balance = input_balance - ? WHERE id = ?`).run(total, id);
    if (def.stack) {
      db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(account_id, item) DO UPDATE SET qty = qty + excluded.qty`).run(id, item, qty);
      db.prepare(`INSERT INTO shop_requests (account_id, request_id, created_at_ms) VALUES (?, ?, ?)`).run(id, opts.requestId, nowMs);
    } else {
      db.prepare(`INSERT INTO player_items (account_id, item, acquired_at_ms) VALUES (?, ?, ?)`).run(id, item, nowMs);
    }
  })();
  return getShop(db, id);
}
