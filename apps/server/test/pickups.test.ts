import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import { parseMap } from "@kant/field";
import os from "node:os";
import path from "node:path";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { interiorSpots, loadPickups, PICKUP_RANGE, takenPickups, takePickup, type PickupSpot } from "../src/pickups.js";
import { WildError } from "../src/wild.js";

const SPOTS: PickupSpot[] = [
  { id: "alph-potion", item: "potion", qty: 1, x: 100, y: 50 },
  { id: "alph-great-ball", item: "great-ball", qty: 2, x: 110, y: 60 },
];
let db: ReturnType<typeof openDb>;
let acc: string;
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof WildError ? `${e.status} ${e.code}` : String(e);
  }
  return "ok";
};
const bag = (item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty ?? 0;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(acc);
});

describe("takePickup (고정 위치 줍기)", () => {
  it("가까이서 주우면 가방에 들어가고 기록되어 같은 계정은 다시 못 줍는다", () => {
    const r = takePickup(db, SPOTS, acc, "alph-great-ball", { x: 110, y: 62 }, 5);
    expect(r).toEqual({ ok: true, item: "great-ball", nameKo: "슈퍼볼", qty: 2 });
    expect(bag("great-ball")).toBe(2);
    expect(takenPickups(db, acc).taken).toEqual(["alph-great-ball"]);
    expect(code(() => takePickup(db, SPOTS, acc, "alph-great-ball", { x: 110, y: 62 }, 6))).toBe("409 already_taken");
    expect(bag("great-ball")).toBe(2); // 두 번 지급되지 않는다
  });
  it("이미 가진 아이템 위에 더해진다", () => {
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, 'potion', 3)`).run(acc);
    takePickup(db, SPOTS, acc, "alph-potion", { x: 100, y: 51 }, 1);
    expect(bag("potion")).toBe(4);
  });
  it("멀리 있거나 위치를 모르면 400 too_far 이고 기록되지 않는다", () => {
    expect(code(() => takePickup(db, SPOTS, acc, "alph-potion", { x: 100 + PICKUP_RANGE + 1, y: 50 }, 1))).toBe("400 too_far");
    expect(code(() => takePickup(db, SPOTS, acc, "alph-potion", null, 1))).toBe("400 too_far");
    expect(takenPickups(db, acc).taken).toEqual([]);
    expect(bag("potion")).toBe(0);
  });
  it("모르는 id 는 404, 전투 중에는 409", () => {
    expect(code(() => takePickup(db, SPOTS, acc, "nope", { x: 100, y: 50 }, 1))).toBe("404 not_found");
    expect(code(() => takePickup(db, SPOTS, acc, 5, { x: 100, y: 50 }, 1))).toBe("404 not_found");
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(code(() => takePickup(db, SPOTS, acc, "alph-potion", { x: 100, y: 50 }, 1))).toBe("409 battle_active");
    expect(takenPickups(db, acc).taken).toEqual([]);
  });
  it("계정마다 따로 기록한다", async () => {
    await createAccount(db, "bob", "password123", "player", 0);
    const bob = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'bob'`).get() as { id: string }).id;
    takePickup(db, SPOTS, acc, "alph-potion", { x: 100, y: 50 }, 1);
    expect(takePickup(db, SPOTS, bob, "alph-potion", { x: 100, y: 50 }, 2).ok).toBe(true);
    expect(takenPickups(db, bob).taken).toEqual(["alph-potion"]);
  });
});

describe("건물 안 줍기(새싹탑)", () => {
  it("위치 확인 없이 계정당 한 번만 주고, 두 번째는 409", () => {
    const spots = interiorSpots();
    expect(spots.map((s) => s.id).sort()).toEqual(["sprout-1f-paralyze-heal", "sprout-2f-potion", "sprout-3f-escape-rope"]);
    expect(takePickup(db, spots, acc, "sprout-3f-escape-rope", null, 1)).toMatchObject({ ok: true, item: "escape-rope", qty: 1 });
    expect(bag("escape-rope")).toBe(1);
    expect(code(() => takePickup(db, spots, acc, "sprout-3f-escape-rope", null, 2))).toBe("409 already_taken");
    expect(bag("escape-rope")).toBe(1);
    expect(takenPickups(db, acc).taken).toEqual(["sprout-3f-escape-rope"]);
  });
});

describe("loadPickups", () => {
  it("world.json 의 pickups 를 읽고 모르는 아이템·잘못된 값은 거른다", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-"));
    fs.writeFileSync(
      path.join(dir, "world.json"),
      JSON.stringify({
        pickups: [
          { id: "a", item: "potion", qty: 1, x: 1, y: 2 },
          { id: "b", item: "no-such-item", qty: 1, x: 1, y: 2 },
          { id: "c", item: "potion", qty: 0, x: 1, y: 2 },
          { id: "d", item: "running-shoes", qty: 1, x: 1, y: 2 }, // 한 개만 가지는 중요한 물건은 줍기로 주지 않는다
        ],
      }),
    );
    expect(loadPickups(dir).map((p) => p.id)).toEqual(["a"]);
    expect(loadPickups(null)).toEqual([]);
    expect(loadPickups(path.join(dir, "missing"))).toEqual([]);
    fs.rmSync(dir, { recursive: true });
  });
});

it("35번도로 동쪽 관찰지 보상은 접근한 계정에게만 슈퍼볼 3개를 한 번 지급한다", () => {
  const map = parseMap(fs.readFileSync(new URL("../../../packages/field/maps/jh-r35.map", import.meta.url), "utf8"));
  const supply = map.pickups.find(p => p.id === "r35-meadow-supply")!;
  expect(supply).toEqual({ x: 29, y: 8, id: "r35-meadow-supply", item: "great-ball", qty: 3 });
  expect(code(() => takePickup(db, [supply], acc, supply.id, map.start, 1))).toBe("400 too_far");
  expect(bag("great-ball")).toBe(0);
  const adjacent = { x: supply.x, y: supply.y + 1 };
  expect(takePickup(db, [supply], acc, supply.id, adjacent, 2)).toEqual({ ok: true, item: "great-ball", nameKo: "슈퍼볼", qty: 3 });
  expect(code(() => takePickup(db, [supply], acc, supply.id, adjacent, 3))).toBe("409 already_taken");
  expect(takenPickups(db, acc).taken).toContain(supply.id);
  expect(bag("great-ball")).toBe(3);
});
