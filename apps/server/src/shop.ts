import type Database from "better-sqlite3";
import { SHOP_ITEMS, isShopItemId, type ShopResponse } from "@kant/shared";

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

export function getShop(db: Database.Database, id: string): ShopResponse {
  const owned = new Set(ownedItems(db, id));
  return { balance: balanceOf(db, id), items: SHOP_ITEMS.map((i) => ({ ...i, owned: owned.has(i.id) })) };
}

/** 차감과 지급을 한 트랜잭션으로. 이미 가진 물건을 다시 보내도 두 번 차감되지 않는다(409). */
export function buyItem(db: Database.Database, id: string, item: unknown, nowMs: number): ShopResponse {
  if (!isShopItemId(item)) throw new ShopError(400, "invalid_item");
  const def = SHOP_ITEMS.find((i) => i.id === item)!;
  db.transaction(() => {
    if (db.prepare(`SELECT 1 FROM player_items WHERE account_id = ? AND item = ?`).get(id, item)) throw new ShopError(409, "already_owned");
    const bal = balanceOf(db, id);
    if (bal < def.price) throw new ShopError(400, "not_enough_input", bal);
    db.prepare(`UPDATE players SET input_balance = input_balance - ? WHERE id = ?`).run(def.price, id);
    db.prepare(`INSERT INTO player_items (account_id, item, acquired_at_ms) VALUES (?, ?, ?)`).run(id, item, nowMs);
  })();
  return getShop(db, id);
}
