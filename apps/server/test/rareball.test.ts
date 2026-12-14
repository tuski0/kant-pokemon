import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { RAREBALL_RANGE, kstDay } from "@kant/shared";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { loadRareBallWorld, outdoorMapAt, pickRareBall, rareBallCandidates, rollRareBall } from "../src/rareball.js";
import { WildError } from "../src/wild.js";

const kst = (y: number, mo: number, d: number, h = 12) => Date.UTC(y, mo - 1, d, h - 9, 0, 0);
const NOW = kst(2026, 12, 20);
let db: ReturnType<typeof openDb>;
let acc: string;
let dir: string;

// 20x12 월드: 왼쪽 0~9 = 바깥 구간 "out", 10~19 = 실내 지도 "in"(indoor). 바깥 구간 (5,5) 에 나무, (3,3) 에 문.
const W = 20;
const H = 12;
const collision = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (y === 0 || y === H - 1 || x === 0 || x === W - 1 ? "#" : ".")).join(""));
const worldJson = {
  maps: [
    { id: "out", x: 0, y: 0, w: 10, h: 12 },
    { id: "in", x: 10, y: 0, w: 10, h: 12, indoor: true },
  ],
  collision,
  heights: Array.from({ length: H }, () => "0".repeat(W)),
  trees: [{ x: 5, y: 5 }],
  doors: [{ x: 3, y: 3, interior: "x", name: "x" }],
};

const rngOf = (...vals: number[]) => {
  let i = 0;
  return (n: number) => Math.min(vals[i++ % vals.length]!, n - 1);
};
const bag = (item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty ?? 0;
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof WildError ? `${e.status} ${e.code}` : String(e);
  }
  return "ok";
};
const world = () => loadRareBallWorld(dir)!;
const me = { x: 4, y: 6 };

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rare-"));
  fs.writeFileSync(path.join(dir, "world.json"), JSON.stringify(worldJson));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("희귀 아이템볼 굴리기", () => {
  it("3% 판정: rng(100) 이 3 미만일 때만 나온다", () => {
    expect(rollRareBall(db, world(), rngOf(3), acc, "out", me, NOW).ball).toBeNull();
    expect(rollRareBall(db, world(), rngOf(99), acc, "out", me, NOW).ball).toBeNull();
    expect(db.prepare(`SELECT COUNT(*) AS n FROM rare_balls`).get()).toEqual({ n: 0 });
    // 안 나온 날은 하루 제한을 쓰지 않는다
    const r = rollRareBall(db, world(), rngOf(2, 0, 0), acc, "out", me, NOW);
    expect(r.ball).not.toBeNull();
  });

  it("내용은 알리지 않고 저장: 90% 이상한사탕 · 10% 마스터볼 경계", () => {
    // rng 호출 순서: 확률 → 칸 → 내용
    rollRareBall(db, world(), rngOf(0, 0, 89), acc, "out", me, NOW);
    expect((db.prepare(`SELECT kind FROM rare_balls`).get() as { kind: string }).kind).toBe("candy");
    db.exec(`DELETE FROM rare_balls`);
    const r = rollRareBall(db, world(), rngOf(0, 0, 90), acc, "out", me, NOW);
    expect((db.prepare(`SELECT kind FROM rare_balls`).get() as { kind: string }).kind).toBe("master");
    expect(Object.keys(r.ball!).sort()).toEqual(["id", "x", "y"]);
  });

  it("칸: 내 자리에서 걸어서 2~5걸음, 구간 테두리·나무·문·벽 칸은 아니다", () => {
    const w = world();
    const map = outdoorMapAt(w, me.x, me.y)!;
    const cells = rareBallCandidates(w, map, me);
    expect(cells.length).toBeGreaterThan(5);
    for (const c of cells) {
      const d = Math.abs(c.x - me.x) + Math.abs(c.y - me.y);
      expect(d).toBeGreaterThanOrEqual(2);
      expect(d).toBeLessThanOrEqual(5);
      expect(c.x > 0 && c.x < 9 && c.y > 0 && c.y < 11).toBe(true);
      expect(`${c.x},${c.y}`).not.toBe("5,5");
      expect(`${c.x},${c.y}`).not.toBe("3,3");
    }
    // 바로 옆(1걸음) 칸은 없다
    expect(cells.some((c) => c.x === 4 && c.y === 5)).toBe(false);
  });

  it("실내 지도·모르는 지도·지도가 다르면 안 나온다", () => {
    expect(rollRareBall(db, world(), rngOf(0), acc, "in", { x: 14, y: 6 }, NOW).ball).toBeNull();
    expect(rollRareBall(db, world(), rngOf(0), acc, "in", me, NOW).ball).toBeNull();
    expect(rollRareBall(db, world(), rngOf(0), acc, "out", null, NOW).ball).toBeNull();
    expect(rollRareBall(db, null, rngOf(0), acc, "out", me, NOW).ball).toBeNull();
    expect(rollRareBall(db, world(), rngOf(0), acc, 7, me, NOW).ball).toBeNull();
  });

  it("계정당 KST 하루 한 번: 같은 구간에서는 같은 볼을 돌려주고, 사라지거나 주운 뒤엔 오늘 더 안 나온다, 다음 날은 다시", () => {
    const a = rollRareBall(db, world(), rngOf(0, 0, 0), acc, "out", me, NOW).ball!;
    // 다시 들어와도(rng 가 0 이어도) 같은 볼
    expect(rollRareBall(db, world(), rngOf(0, 0, 0), acc, "out", me, NOW + 60_000).ball).toEqual(a);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM rare_balls`).get()).toEqual({ n: 1 });
    // 다른 구간을 한 번 밟으면 사라지고(expired) 같은 날 다시 굴리지 않는다
    expect(rollRareBall(db, world(), rngOf(0), acc, "other", { x: 15, y: 5 }, NOW + 120_000).ball).toBeNull(); // 실내라 판정 전에 끝남(만료 없음)
    expect(rollRareBall(db, world(), rngOf(0, 0, 0), acc, "out", me, NOW + 180_000).ball).toEqual(a);
    // 다음 날(KST)
    expect(kstDay(NOW + 86_400_000)).toBe(kstDay(NOW) + 1);
    const next = rollRareBall(db, world(), rngOf(0, 0, 0), acc, "out", me, NOW + 86_400_000).ball;
    expect(next).not.toBeNull();
    expect(next!.id).not.toBe(a.id);
  });

  it("구간을 나가면 사라진다: 다른 바깥 구간에서 굴리면 만료, 같은 날 다시 안 나오고 줍기는 410", () => {
    const two = { ...worldJson, maps: [{ id: "out", x: 0, y: 0, w: 10, h: 12 }, { id: "out2", x: 10, y: 0, w: 10, h: 12 }] };
    fs.writeFileSync(path.join(dir, "world.json"), JSON.stringify(two));
    const a = rollRareBall(db, world(), rngOf(0, 0, 0), acc, "out", me, NOW).ball!;
    expect(rollRareBall(db, world(), rngOf(0), acc, "out2", { x: 15, y: 6 }, NOW + 1000).ball).toBeNull();
    expect(rollRareBall(db, world(), rngOf(0, 0, 0), acc, "out", me, NOW + 2000).ball).toBeNull(); // 돌아와도 오늘은 끝
    expect(code(() => pickRareBall(db, acc, a.id, { x: a.x, y: a.y + 1 }, NOW + 2000))).toBe("410 gone");
    expect(bag("rare-candy") + bag("master-ball")).toBe(0);
  });

  it("시험용 force: 확률 100%·그 내용·하루 제한 무시", () => {
    const a = rollRareBall(db, world(), rngOf(99, 0), acc, "out", me, NOW, "master").ball!;
    expect((db.prepare(`SELECT kind FROM rare_balls WHERE id = ?`).get(a.id) as { kind: string }).kind).toBe("master");
    // 같은 구간에 남은 볼이 있으면 그대로
    expect(rollRareBall(db, world(), rngOf(99, 0), acc, "out", me, NOW, "master").ball).toEqual(a);
    // 주운 뒤에도 하루 제한을 무시하고 새로 나온다
    pickRareBall(db, acc, a.id, { x: a.x, y: a.y }, NOW);
    const b = rollRareBall(db, world(), rngOf(99, 0), acc, "out", me, NOW, "candy").ball!;
    expect(b.id).not.toBe(a.id);
    expect((db.prepare(`SELECT kind FROM rare_balls WHERE id = ?`).get(b.id) as { kind: string }).kind).toBe("candy");
  });

  it("나에게만: 볼은 계정별로 따로 저장되고 남의 볼 id 로는 줍지 못한다", async () => {
    await createAccount(db, "bob", "password123", "player", 0);
    const bob = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'bob'`).get() as { id: string }).id;
    const a = rollRareBall(db, world(), rngOf(0, 0, 0), acc, "out", me, NOW).ball!;
    expect(code(() => pickRareBall(db, bob, a.id, { x: a.x, y: a.y }, NOW))).toBe("404 not_found");
    expect(rollRareBall(db, world(), rngOf(99), bob, "out", me, NOW).ball).toBeNull(); // 밥에겐 안 보인다
  });
});

describe("희귀 아이템볼 줍기", () => {
  const make = (kind: 0 | 90) => rollRareBall(db, world(), rngOf(0, 0, kind), acc, "out", me, NOW).ball!;

  it("이상한사탕: 위치가 맞으면 한 트랜잭션으로 1개 지급, 재전송해도 한 번만", () => {
    const a = make(0);
    const r = pickRareBall(db, acc, a.id, { x: a.x, y: a.y + 1 }, NOW);
    expect(r).toEqual({ ok: true, item: "rare-candy", nameKo: "이상한사탕", qty: 1 });
    expect(bag("rare-candy")).toBe(1);
    expect(pickRareBall(db, acc, a.id, { x: a.x, y: a.y + 1 }, NOW + 5)).toEqual({ ok: true, item: "rare-candy", nameKo: "이상한사탕", qty: 1, already: true });
    expect(bag("rare-candy")).toBe(1);
  });

  it("마스터볼", () => {
    const a = make(90);
    expect(pickRareBall(db, acc, a.id, { x: a.x, y: a.y }, NOW)).toMatchObject({ item: "master-ball", nameKo: "마스터볼", qty: 1 });
    expect(bag("master-ball")).toBe(1);
  });

  it("위치 확인: 멀거나 위치를 모르면 400 too_far, 모르는 id 404, 전투 중 409", () => {
    const a = make(0);
    expect(code(() => pickRareBall(db, acc, a.id, { x: a.x + RAREBALL_RANGE + 1, y: a.y }, NOW))).toBe("400 too_far");
    expect(code(() => pickRareBall(db, acc, a.id, null, NOW))).toBe("400 too_far");
    expect(code(() => pickRareBall(db, acc, "nope", { x: a.x, y: a.y }, NOW))).toBe("404 not_found");
    expect(code(() => pickRareBall(db, acc, 5, { x: a.x, y: a.y }, NOW))).toBe("404 not_found");
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(code(() => pickRareBall(db, acc, a.id, { x: a.x, y: a.y }, NOW))).toBe("409 battle_active");
    expect(bag("rare-candy")).toBe(0);
  });

  it("내용 비율: 시드 고정 난수 1,000번에서 이상한사탕 약 90%", () => {
    let s = 12345;
    const rng = (n: number) => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s % n;
    };
    let candy = 0;
    for (let i = 0; i < 1000; i++) {
      db.exec(`DELETE FROM rare_balls`);
      let first = true; // 첫 호출(3% 판정)만 통과시키고 나머지(칸·내용)는 시드 난수
      rollRareBall(db, world(), (n) => (first ? ((first = false), 0) : rng(n)), acc, "out", me, NOW);
      if ((db.prepare(`SELECT kind FROM rare_balls`).get() as { kind: string }).kind === "candy") candy++;
    }
    expect(candy).toBeGreaterThan(850);
    expect(candy).toBeLessThan(950);
  });
});
