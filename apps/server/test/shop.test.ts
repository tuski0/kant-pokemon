import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { ShopError, buyItem, getShop, ownedItems } from "../src/shop.js";

let db: ReturnType<typeof openDb>;
let id: string;
const setBalance = (n: number) => db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, ?, 0) ON CONFLICT(id) DO UPDATE SET input_balance = excluded.input_balance`).run(id, n);
const balance = () => (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(id) as { b: number }).b;
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as ShopError;
  }
  return null;
};

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  id = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});

describe("shop: 쌓이는 물건(볼)", () => {
  const bag = (item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(id, item) as { qty: number } | undefined)?.qty ?? 0;
  it("개수만큼 차감하고 가방에 쌓는다", () => {
    setBalance(2000);
    const s = buyItem(db, id, "poke-ball", 5, { qty: 3, requestId: "r1" });
    expect(balance()).toBe(800);
    expect(bag("poke-ball")).toBe(3);
    expect(s.items.find((i) => i.id === "poke-ball")!.count).toBe(3);
  });
  it("같은 요청 번호를 다시 보내면 두 번 차감하지 않는다", () => {
    setBalance(2000);
    buyItem(db, id, "poke-ball", 5, { qty: 2, requestId: "same" });
    buyItem(db, id, "poke-ball", 6, { qty: 2, requestId: "same" });
    expect(balance()).toBe(1200);
    expect(bag("poke-ball")).toBe(2);
    buyItem(db, id, "poke-ball", 7, { qty: 1, requestId: "other" });
    expect(bag("poke-ball")).toBe(3);
  });
  it("요청 번호·개수 오류와 잔액 부족", () => {
    setBalance(500);
    expect(err(() => buyItem(db, id, "poke-ball", 5, { qty: 1 }))?.code).toBe("request_id_required");
    expect(err(() => buyItem(db, id, "poke-ball", 5, { qty: 0, requestId: "a" }))?.code).toBe("invalid_qty");
    expect(err(() => buyItem(db, id, "poke-ball", 5, { qty: 100, requestId: "b" }))?.code).toBe("invalid_qty");
    const e = err(() => buyItem(db, id, "poke-ball", 5, { qty: 2, requestId: "c" }));
    expect([e?.code, e?.balance]).toEqual(["not_enough_input", 500]);
    expect(balance()).toBe(500);
    expect(bag("poke-ball")).toBe(0);
  });
});

describe("shop: 가방 전체 개수(bag)", () => {
  it("상점에서 안 파는 물건(이상한사탕·열매·마스터볼)은 items 에는 없고 bag 에는 개수가 있다", () => {
    const put = db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?)`);
    put.run(id, "rare-candy", 3);
    put.run(id, "oran-berry", 2);
    put.run(id, "master-ball", 1);
    const s = getShop(db, id);
    expect(s.bag).toMatchObject({ "rare-candy": 3, "oran-berry": 2, "master-ball": 1 });
    for (const k of ["rare-candy", "oran-berry", "master-ball"]) expect(s.items.some((i) => i.id === k)).toBe(false);
  });
});

describe("shop", () => {
  it("lists both items unowned with the balance", () => {
    setBalance(10);
    const s = getShop(db, id);
    expect(s.balance).toBe(10);
    expect(s.items.map((i) => i.id)).toEqual(expect.arrayContaining(["running-shoes", "bicycle", "poke-ball", "potion", "revive", "antidote", "full-heal"]));
    expect(s.items.every((i) => !i.owned && i.count === 0)).toBe(true);
    expect(s.items.find((i) => i.id === "potion")).toMatchObject({ price: 600, cat: "heal", stack: true });
  });

  it("deducts the price and grants the item in one step", () => {
    setBalance(7000);
    const s = buyItem(db, id, "bicycle", 5);
    expect(balance()).toBe(1000);
    expect(ownedItems(db, id)).toEqual(["bicycle"]);
    expect(s.items.find((i) => i.id === "bicycle")!.owned).toBe(true);
  });

  it("does not charge twice when the same purchase is sent again", () => {
    setBalance(20000);
    buyItem(db, id, "running-shoes", 5);
    expect(err(() => buyItem(db, id, "running-shoes", 6))?.code).toBe("already_owned");
    expect(balance()).toBe(18000);
    expect(ownedItems(db, id)).toEqual(["running-shoes"]);
  });

  it("rejects when the balance is short, unknown items, and leaves nothing changed", () => {
    setBalance(1999);
    const short = err(() => buyItem(db, id, "running-shoes", 5));
    expect([short?.code, short?.status, short?.balance]).toEqual(["not_enough_input", 400, 1999]);
    expect(err(() => buyItem(db, id, "master-ball", 5))?.code).toBe("invalid_item");
    expect(balance()).toBe(1999);
    expect(ownedItems(db, id)).toEqual([]);
  });

  it("treats an account without a players row as balance 0", () => {
    expect(getShop(db, id).balance).toBe(0);
    expect(err(() => buyItem(db, id, "bicycle", 5))?.code).toBe("not_enough_input");
  });
});
