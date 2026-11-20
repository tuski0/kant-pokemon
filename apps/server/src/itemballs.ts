import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { ITEMBALL_LOOT, ITEMBALL_PICKUP_RANGE, MAX_STACK, SHOP_ITEMS, type ItemBallPickupResponse, type ItemBallView } from "@kant/shared";
import { bagCounts } from "./shop.js";

export class ItemBallError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

/** 한 번에 필드에 떠 있는 아이템볼 수, 새로 놓는 간격, 사라지는 시간. */
export const ITEMBALL_TARGET = 10;
export const ITEMBALL_SPAWN_MS = 5 * 60_000;
export const ITEMBALL_TTL_MS = 60 * 60_000;

interface Ball extends ItemBallView {
  item: string;
  qty: number;
  at: number;
}

/**
 * 필드에 무작위로 놓이는 아이템볼. 서버 메모리에만 두고(재시작하면 새로 놓인다), 모두에게 같은 볼이 보인다.
 * 먼저 주운 사람이 가진다. 줍는 순간 서버가 위치(중계 중인 필드 위치)와 가방 여유를 확인한다.
 */
export class ItemBalls {
  private balls = new Map<string, Ball>();

  constructor(
    /** 걸어서 닿을 수 있는 후보 칸 [x, y] */
    private spots: [number, number][],
    private rng: (n: number) => number,
    private now: () => number = Date.now,
  ) {}

  private pickLoot(): { item: string; qty: number } {
    const total = ITEMBALL_LOOT.reduce((s, l) => s + l.weight, 0);
    let r = (this.rng(1_000_000) / 1_000_000) * total;
    for (const l of ITEMBALL_LOOT) {
      if (r < l.weight) return { item: l.item, qty: l.min + this.rng(l.max - l.min + 1) };
      r -= l.weight;
    }
    return { item: ITEMBALL_LOOT[0]!.item, qty: 1 };
  }

  /** 오래된 볼을 치우고 모자라면 하나 더 놓는다. force 면 목표 수까지 채운다(시작할 때). */
  tick(fill = false): void {
    const t = this.now();
    for (const [id, b] of this.balls) if (t - b.at > ITEMBALL_TTL_MS) this.balls.delete(id);
    if (this.spots.length === 0) return;
    const want = fill ? ITEMBALL_TARGET - this.balls.size : Math.min(1, ITEMBALL_TARGET - this.balls.size);
    for (let i = 0; i < want; i++) {
      // 이미 볼이 있는 칸이면 다른 칸을 다시 고른다(몇 번 해도 안 되면 이번에는 건너뛴다)
      for (let tries = 0; tries < 20; tries++) {
        const [x, y] = this.spots[this.rng(this.spots.length)]!;
        if ([...this.balls.values()].some((b) => b.x === x && b.y === y)) continue;
        const id = randomUUID();
        this.balls.set(id, { id, x, y, at: t, ...this.pickLoot() });
        break;
      }
    }
  }

  list(): ItemBallView[] {
    return [...this.balls.values()].map(({ id, x, y }) => ({ id, x, y }));
  }

  pickup(db: Database.Database, accountId: string, id: unknown, pos: { x: number; y: number } | null): ItemBallPickupResponse {
    if (typeof id !== "string") throw new ItemBallError(400, "invalid_request");
    const ball = this.balls.get(id);
    if (!ball) throw new ItemBallError(404, "not_found");
    if (!pos || Math.max(Math.abs(pos.x - ball.x), Math.abs(pos.y - ball.y)) > ITEMBALL_PICKUP_RANGE) throw new ItemBallError(400, "too_far");
    const have = bagCounts(db, accountId)[ball.item] ?? 0;
    if (have + ball.qty > MAX_STACK) throw new ItemBallError(409, "bag_full");
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(account_id, item) DO UPDATE SET qty = qty + excluded.qty`).run(accountId, ball.item, ball.qty);
    this.balls.delete(id);
    const nameKo = (SHOP_ITEMS.find((i) => i.id === ball.item) as { nameKo: string } | undefined)?.nameKo ?? ball.item;
    return { item: ball.item, nameKo, qty: ball.qty };
  }
}
