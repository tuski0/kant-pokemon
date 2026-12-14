import { beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { ENCOUNTERS, getTrainers } from "../src/wild.js";

describe("챔피언로드 출현표 23~25", () => {
  const spec = [
    [23, 70, 78],
    [24, 74, 84],
    [25, 80, 90],
  ] as const;
  for (const [sec, lo, hi] of spec) {
    it(`section ${sec}: 8종 이상, 중복 없음, 도감 1~649, Lv.${lo}~${hi}`, () => {
      const t = ENCOUNTERS[sec]!;
      expect(t).toBeDefined();
      expect(t.length).toBeGreaterThanOrEqual(8);
      expect(new Set(t.map((e) => e.id)).size).toBe(t.length);
      expect(t.every((e) => e.id >= 1 && e.id <= 649 && e.weight > 0 && e.min >= lo && e.max <= hi && e.min <= e.max)).toBe(true);
    });
  }
});

describe("챔피언로드 입장 조건(뱃지 수)", () => {
  let db: ReturnType<typeof openDb>;
  let acc: string;
  beforeEach(async () => {
    db = openDb(":memory:");
    runMigrations(db);
    await createAccount(db, "alice", "password123", "player", 0);
    acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  });
  const give = (n: number) => {
    for (let i = 0; i < n; i++) db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, ?, 0)`).run(acc, `b${i}`);
  };
  it("서버가 필요 뱃지 수 3 과 가진 뱃지를 함께 준다: 2개는 부족, 3개는 충족", () => {
    give(2);
    let r = getTrainers(db, acc);
    expect((r.championRoadBadges ?? 99)).toBe(3);
    expect(r.badges.length >= (r.championRoadBadges ?? 99)).toBe(false);
    db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'b9', 0)`).run(acc);
    r = getTrainers(db, acc);
    expect(r.badges.length >= (r.championRoadBadges ?? 99)).toBe(true);
  });
});
