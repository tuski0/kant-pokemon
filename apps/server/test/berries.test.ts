import { beforeEach, describe, expect, it } from "vitest";
import { applyItem, kstDay, SHOP_ITEMS } from "@kant/shared";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { BERRY_RANGE, pickBerry, pickedToday, type BerryTree } from "../src/berries.js";
import { buyItem, getShop } from "../src/shop.js";
import { WildError } from "../src/wild.js";

const TREES: BerryTree[] = [
  { id: "b-a", item: "oran-berry", x: 10, y: 10 },
  { id: "b-b", item: "cheri-berry", x: 30, y: 10 },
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
// 한국 시간 2026-12-10 12:00 (UTC 03:00)
const NOON = Date.UTC(2026, 11, 10, 3, 0, 0);
const HOUR = 3600 * 1000;

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 5000, 0)`).run(acc);
});

describe("열매나무", () => {
  it("따면 1~3개가 가방에 들어가고 오늘은 다시 못 딴다(재전송해도 두 번 안 줌)", () => {
    const r = pickBerry(db, TREES, acc, "b-a", { x: 10, y: 11 }, NOON, () => 0.99);
    expect(r).toEqual({ ok: true, item: "oran-berry", nameKo: "오렌열매", qty: 3 });
    expect(bag("oran-berry")).toBe(3);
    expect(pickedToday(db, acc, NOON).picked).toEqual(["b-a"]);
    expect(code(() => pickBerry(db, TREES, acc, "b-a", { x: 10, y: 11 }, NOON + HOUR))).toBe("409 already_picked");
    expect(bag("oran-berry")).toBe(3);
  });
  it("개수는 1~3", () => {
    expect(pickBerry(db, TREES, acc, "b-a", { x: 10, y: 10 }, NOON, () => 0).qty).toBe(1);
  });
  it("한국 시간 자정이 지나면 다시 딸 수 있다(UTC 자정이 아니다)", () => {
    pickBerry(db, TREES, acc, "b-a", { x: 10, y: 10 }, NOON, () => 0);
    // KST 23:59 → 아직 같은 날
    const kst2359 = Date.UTC(2026, 11, 10, 14, 59, 0);
    expect(code(() => pickBerry(db, TREES, acc, "b-a", { x: 10, y: 10 }, kst2359, () => 0))).toBe("409 already_picked");
    // KST 00:00 다음 날
    const kstMidnight = Date.UTC(2026, 11, 10, 15, 0, 0);
    expect(kstDay(kstMidnight)).toBe(kstDay(NOON) + 1);
    expect(code(() => pickBerry(db, TREES, acc, "b-a", { x: 10, y: 10 }, kstMidnight, () => 0))).toBe("ok");
    expect(bag("oran-berry")).toBe(2);
    expect(pickedToday(db, acc, kstMidnight).picked).toEqual(["b-a"]);
  });
  it("나무마다 따로 센다", () => {
    pickBerry(db, TREES, acc, "b-a", { x: 10, y: 10 }, NOON, () => 0);
    expect(code(() => pickBerry(db, TREES, acc, "b-b", { x: 30, y: 11 }, NOON, () => 0))).toBe("ok");
    expect(bag("cheri-berry")).toBe(1);
  });
  it("멀면 400, 모르는 id 404, 전투 중 409 이고 기록되지 않는다", () => {
    expect(code(() => pickBerry(db, TREES, acc, "b-a", { x: 10 + BERRY_RANGE + 1, y: 10 }, NOON))).toBe("400 too_far");
    expect(code(() => pickBerry(db, TREES, acc, "b-a", null, NOON))).toBe("400 too_far");
    expect(code(() => pickBerry(db, TREES, acc, "nope", { x: 10, y: 10 }, NOON))).toBe("404 not_found");
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(code(() => pickBerry(db, TREES, acc, "b-a", { x: 10, y: 10 }, NOON))).toBe("409 battle_active");
    expect(pickedToday(db, acc, NOON).picked).toEqual([]);
    expect(bag("oran-berry")).toBe(0);
  });
});

describe("열매 물건", () => {
  it("회복약처럼 쓴다(오렌 10·시트러스 30·상태 열매)", () => {
    expect(applyItem("oran-berry", { hp: 5, maxHp: 50, status: null })).toMatchObject({ ok: true, hp: 15, healed: 10 });
    expect(applyItem("sitrus-berry", { hp: 5, maxHp: 50, status: null })).toMatchObject({ ok: true, hp: 35 });
    expect(applyItem("cheri-berry", { hp: 5, maxHp: 50, status: "par" })).toMatchObject({ ok: true, cured: true, status: null });
    expect(applyItem("pecha-berry", { hp: 5, maxHp: 50, status: "tox" })).toMatchObject({ ok: true, cured: true });
    expect(applyItem("chesto-berry", { hp: 5, maxHp: 50, status: "slp" })).toMatchObject({ ok: true, cured: true });
    expect(applyItem("chesto-berry", { hp: 5, maxHp: 50, status: "par" })).toMatchObject({ ok: false, reason: "no_effect" });
  });
  it("상점 목록에 없고 살 수도 없다", () => {
    const berryIds = SHOP_ITEMS.filter((i) => i.id.endsWith("-berry")).map((i) => i.id);
    expect(berryIds).toHaveLength(5);
    const shop = getShop(db, acc);
    for (const b of berryIds) expect(shop.items.some((i) => i.id === b)).toBe(false);
    expect(() => buyItem(db, acc, "oran-berry", NOON, { qty: 1, requestId: "r1" })).toThrow();
    expect(bag("oran-berry")).toBe(0);
  });
});
