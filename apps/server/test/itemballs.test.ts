import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { ITEMBALL_TARGET, ITEMBALL_TTL_MS, ItemBallError, ItemBalls } from "../src/itemballs.js";

let db: ReturnType<typeof openDb>;
let acc: string;
let t = 0;
let seed = 1;
// 결정적인 간단한 난수
const rng = (n: number) => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed % n;
};
const spots: [number, number][] = Array.from({ length: 200 }, (_, i) => [i % 20, Math.floor(i / 20)]);
const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e as ItemBallError;
  }
  return null;
};

beforeEach(async () => {
  t = 1_000_000;
  seed = 1;
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});

describe("아이템볼", () => {
  it("처음에 목표 수만큼 놓이고, 이후에는 한 번에 하나씩 채운다", () => {
    const b = new ItemBalls(spots, rng, () => t);
    b.tick(true);
    expect(b.list()).toHaveLength(ITEMBALL_TARGET);
    expect(new Set(b.list().map((x) => `${x.x},${x.y}`)).size).toBe(ITEMBALL_TARGET); // 같은 칸에 겹치지 않는다
    const first = b.list()[0]!;
    b.pickup(db, acc, first.id, { x: first.x, y: first.y });
    expect(b.list()).toHaveLength(ITEMBALL_TARGET - 1);
    b.tick();
    expect(b.list()).toHaveLength(ITEMBALL_TARGET);
  });
  it("가까이 있을 때만 줍고, 물건이 가방에 들어가며, 같은 볼은 한 번만 주울 수 있다", () => {
    const b = new ItemBalls(spots, rng, () => t);
    b.tick(true);
    const ball = b.list()[0]!;
    expect(err(() => b.pickup(db, acc, ball.id, null))?.code).toBe("too_far");
    expect(err(() => b.pickup(db, acc, ball.id, { x: ball.x + 10, y: ball.y }))?.code).toBe("too_far");
    expect(b.list().some((x) => x.id === ball.id)).toBe(true); // 실패하면 그대로 남는다
    const got = b.pickup(db, acc, ball.id, { x: ball.x + 1, y: ball.y + 1 });
    expect(got.qty).toBeGreaterThanOrEqual(1);
    const qty = (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, got.item) as { qty: number }).qty;
    expect(qty).toBe(got.qty);
    expect(err(() => b.pickup(db, acc, ball.id, { x: ball.x, y: ball.y }))?.code).toBe("not_found");
  });
  it("가방이 가득이면 못 줍고 볼은 남는다", () => {
    const b = new ItemBalls(spots, rng, () => t);
    b.tick(true);
    const ball = b.list()[0]!;
    // 어떤 물건이든 99개를 이미 가진 상태로 만든다
    for (const item of ["poke-ball", "potion", "antidote", "paralyze-heal", "awakening", "burn-heal", "ice-heal", "super-potion", "great-ball", "full-heal", "ultra-ball", "hyper-potion", "revive", "fire-stone", "water-stone", "thunder-stone", "leaf-stone", "moon-stone"])
      db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, 99)`).run(acc, item);
    expect(err(() => b.pickup(db, acc, ball.id, { x: ball.x, y: ball.y }))?.code).toBe("bag_full");
    expect(b.list().some((x) => x.id === ball.id)).toBe(true);
  });
  it("오래된 볼은 사라지고 새로 놓인다", () => {
    const b = new ItemBalls(spots, rng, () => t);
    b.tick(true);
    const old = new Set(b.list().map((x) => x.id));
    t += ITEMBALL_TTL_MS + 1;
    b.tick();
    expect(b.list().filter((x) => old.has(x.id))).toHaveLength(0);
    expect(b.list()).toHaveLength(1);
  });
  it("후보 칸이 없으면 아무것도 놓지 않는다", () => {
    const b = new ItemBalls([], rng, () => t);
    b.tick(true);
    expect(b.list()).toEqual([]);
  });
});
