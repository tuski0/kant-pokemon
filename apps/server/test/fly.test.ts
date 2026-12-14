import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData } from "@kant/gamedata";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { Presence } from "../src/presence.js";
import { FLY_MOVE_ID, FlyError, VisitTracker, centerFront, flyTo, generationOfRegion, regionAt, townAt, type FlyWorld } from "../src/fly.js";
import type { WsRegistry } from "../src/ws-registry.js";

const world: FlyWorld = {
  maps: [
    { id: "plaza", region: "plaza", x: 68, y: 58, w: 40, h: 30 },
    { id: "tc-1", region: "tc", x: 68, y: 88, w: 29, h: 55 },
    { id: "tc-town", region: "tc", x: 67, y: 143, w: 42, h: 28 },
    { id: "jh-town", region: "yd", x: 10, y: 191, w: 64, h: 72 },
  ],
  doors: [
    { x: 76, y: 67, name: "센터" },
    { x: 98, y: 67, name: "상점" },
    { x: 95, y: 21, name: "산기슭 센터" },
    { x: 97, y: 153, name: "센터" },
    { x: 59, y: 246, name: "도라지 센터" },
  ],
};
const data = { speciesById: new Map([[7, { nameKo: "나는이" }]]) } as unknown as LoadedGameData;

let db: ReturnType<typeof openDb>;
let acc: string;
let t: number;
let visits: VisitTracker;

const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof FlyError ? `${e.status} ${e.code}` : String(e);
  }
  return "ok";
};
const addCreature = (id: string, slot: number | null, moves: { moveId: number }[] | null) =>
  db
    .prepare(
      `INSERT INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms, party_slot, moves_json)
       VALUES (?, ?, 7, 10, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 'starter', 0, ?, ?)`,
    )
    .run(id, acc, slot, moves ? JSON.stringify(moves.map((m) => ({ ...m, pp: 5, maxPp: 5 }))) : null);
const addBadge = () => db.prepare(`INSERT INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, 'boulder', 0)`).run(acc);
const fly = (town: unknown) => flyTo(db, data, world, visits, acc, town);
const pos = () => db.prepare(`SELECT last_x AS x, last_y AS y FROM players WHERE id = ?`).get(acc) as { x: number | null; y: number | null };

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  t = 5;
  await createAccount(db, "alice", "password123", "player", 0);
  acc = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, 0)`).run(acc);
  visits = new VisitTracker(db, world, () => t);
});

describe("마을 구간 판정", () => {
  it("광장·태초마을 직사각형 안이면 그 마을, 길·밖이면 null", () => {
    expect(townAt(world, 80, 70)).toBe("plaza");
    expect(townAt(world, 68, 58)).toBe("plaza");
    expect(townAt(world, 108, 70)).toBeNull(); // 오른쪽 바깥
    expect(townAt(world, 80, 100)).toBeNull(); // 태초 ① 길
    expect(townAt(world, 90, 150)).toBe("tc-town");
    expect(townAt(world, 30, 200)).toBe("jh-town");
    expect(townAt(null, 90, 150)).toBeNull();
  });
  it("센터 문 앞 칸은 그 마을 구간의 센터 문 (x, y+1)", () => {
    expect(centerFront(world, "plaza")).toEqual({ x: 76, y: 68 });
    expect(centerFront(world, "tc-town")).toEqual({ x: 97, y: 154 }); // 산기슭 센터는 다른 구간이라 고르지 않는다
    expect(centerFront(world, "jh-town")).toEqual({ x: 59, y: 247 });
    expect(centerFront({ maps: world.maps, doors: [] }, "plaza")).toBeNull();
  });
});

describe("가 본 마을 기록", () => {
  const rows = () => db.prepare(`SELECT town_id FROM visited_towns WHERE account_id = ? ORDER BY town_id`).all(acc).map((r) => (r as { town_id: string }).town_id);
  it("마을 안 칸을 보고하면 한 번만 기록하고, 길은 기록하지 않는다", () => {
    visits.record(acc, 80, 100);
    expect(rows()).toEqual([]);
    visits.record(acc, 90, 150);
    visits.record(acc, 91, 150);
    expect(rows()).toEqual(["tc-town"]);
    expect(visits.has(acc, "tc-town")).toBe(true);
  });
  it("광장은 기록이 없어도 가 본 것으로 본다", () => {
    expect(visits.has(acc, "plaza")).toBe(true);
    expect(visits.has(acc, "tc-town")).toBe(false);
  });
  it("Presence 의 위치 보고가 마을 안이면 기록한다", () => {
    const reg = { sendToAccount: () => {} } as unknown as WsRegistry;
    const p = new Presence(db, reg, () => t, (id, x, y) => visits.record(id, x, y));
    p.update(acc, { x: 80, y: 150, dir: "down", mode: "walk", ms: 0 });
    expect(rows()).toEqual(["tc-town"]);
  });
  it("이미 기록된 마을은 새 트래커도 DB 에서 읽어 인식한다", () => {
    db.prepare(`INSERT INTO visited_towns (account_id, town_id, first_at_ms) VALUES (?, 'tc-town', 1)`).run(acc);
    expect(new VisitTracker(db, world).has(acc, "tc-town")).toBe(true);
  });
});

describe("상자 마을(세대)은 지금 있는 지역으로 정해진다", () => {
  const town = () => (db.prepare(`SELECT selected_town AS s FROM players WHERE id = ?`).get(acc) as { s: number }).s;
  it("지역 id → 세대, 광장·모르는 지역은 null", () => {
    expect(generationOfRegion("tc")).toBe(1);
    expect(generationOfRegion("yd")).toBe(2);
    expect(generationOfRegion("plaza")).toBeNull();
    expect(generationOfRegion(null)).toBeNull();
    expect(regionAt(world, 30, 200)).toBe("yd");
    expect(regionAt(world, 80, 70)).toBe("plaza");
    expect(regionAt({ maps: [{ id: "x", x: 0, y: 0, w: 5, h: 5 }], doors: [] }, 1, 1)).toBeNull(); // 옛 월드 파일(지역 없음)
  });
  it("연두 지도에 들어서면 2, 태초로 돌아오면 1, 광장·길 밖은 그대로", () => {
    expect(town()).toBe(1);
    visits.record(acc, 80, 70); // 광장
    expect(town()).toBe(1);
    visits.record(acc, 30, 200); // 도라지시티(연두)
    expect(town()).toBe(2);
    visits.record(acc, 80, 70); // 광장: 그대로
    expect(town()).toBe(2);
    visits.record(acc, 5, 5); // 지도 밖: 그대로
    expect(town()).toBe(2);
    visits.record(acc, 80, 100); // 태초 ①
    expect(town()).toBe(1);
  });
  it("같은 세대를 계속 보고해도 DB 를 다시 쓰지 않고, 새 트래커는 DB 값을 보고 다시 맞춘다", () => {
    visits.record(acc, 30, 200);
    db.prepare(`UPDATE players SET selected_town = 1 WHERE id = ?`).run(acc); // 외부 변경(PUT /town 등)
    visits.record(acc, 31, 200); // 같은 세대라 캐시가 막는다
    expect(town()).toBe(1);
    visits.forget(acc);
    visits.record(acc, 31, 200);
    expect(town()).toBe(2);
  });
});

describe("flyTo", () => {
  it("모르는 마을 400", () => {
    expect(code(() => fly("nowhere"))).toBe("400 invalid_town");
    expect(code(() => fly(undefined))).toBe("400 invalid_town");
  });
  it("야생·트레이너 전투 중 409 battle_active", () => {
    addBadge();
    addCreature("c1", 1, [{ moveId: FLY_MOVE_ID }]);
    db.prepare(`INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, '{}', '{}', 0)`).run(acc);
    expect(code(() => fly("plaza"))).toBe("409 battle_active");
  });
  it("뱃지 없으면 403 no_badge", () => {
    addCreature("c1", 1, [{ moveId: FLY_MOVE_ID }]);
    expect(code(() => fly("plaza"))).toBe("403 no_badge");
  });
  it("공중날기를 아는 파티 포켓몬이 없으면 403 no_fly_pokemon(박스·기술 없음·기본 기술은 해당 없음)", () => {
    addBadge();
    addCreature("c1", 1, [{ moveId: 1 }]);
    addCreature("c2", 2, null);
    addCreature("c3", null, [{ moveId: FLY_MOVE_ID }]); // 박스에 있는 것은 쓸 수 없다
    expect(code(() => fly("plaza"))).toBe("403 no_fly_pokemon");
  });
  it("세계 데이터에서 센터 문을 못 찾으면 404 town_not_found", () => {
    addBadge();
    addCreature("c1", 1, [{ moveId: FLY_MOVE_ID }]);
    expect(code(() => flyTo(db, data, null, visits, acc, "plaza"))).toBe("404 town_not_found");
  });
  it("가 본 적 없는 태초마을은 403 not_visited", () => {
    addBadge();
    addCreature("c1", 1, [{ moveId: FLY_MOVE_ID }]);
    expect(code(() => fly("tc-town"))).toBe("403 not_visited");
    expect(pos()).toEqual({ x: null, y: null });
  });
  it("도라지시티도 가 본 적 없으면 403 not_visited, 가 봤으면 센터 앞으로 간다", () => {
    addBadge();
    addCreature("c1", 1, [{ moveId: FLY_MOVE_ID }]);
    expect(code(() => fly("jh-town"))).toBe("403 not_visited");
    visits.record(acc, 30, 200);
    expect(fly("jh-town")).toEqual({ ok: true, x: 59, y: 247, nameKo: "도라지시티", byNameKo: "나는이" });
  });
  it("금빛시티도 가 본 적 없으면 403 not_visited, 가 봤으면 센터 앞(문 칸 아래)으로 간다", () => {
    const w2: FlyWorld = {
      maps: [...world.maps, { id: "jh-goldenrod", region: "yd", x: 130, y: 70, w: 82, h: 54 }],
      doors: [...world.doors, { x: 181, y: 109, name: "금빛 포켓몬센터" }],
    };
    const v2 = new VisitTracker(db, w2, () => t);
    addBadge();
    addCreature("c1", 1, [{ moveId: FLY_MOVE_ID }]);
    expect(code(() => flyTo(db, data, w2, v2, acc, "jh-goldenrod"))).toBe("403 not_visited");
    expect(townAt(w2, 150, 90)).toBe("jh-goldenrod");
    expect(centerFront(w2, "jh-goldenrod")).toEqual({ x: 181, y: 110 });
    v2.record(acc, 150, 90);
    expect(flyTo(db, data, w2, v2, acc, "jh-goldenrod")).toEqual({ ok: true, x: 181, y: 110, nameKo: "금빛시티", byNameKo: "나는이" });
    // 이미 금빛시티 안이면 옮기지 않는다
    expect(code(() => flyTo(db, data, w2, v2, acc, "jh-goldenrod", { x: 150, y: 90 }))).toBe("409 already_here");
  });
  it("석영고원도 가 본 적 없으면 403 not_visited, 가 봤으면 포켓몬리그 로비 문 앞(문 칸 아래)으로 간다", () => {
    const w2: FlyWorld = {
      maps: [...world.maps, { id: "indigo-plateau", region: "plaza", x: 176, y: 46, w: 30, h: 24 }],
      doors: [...world.doors, { x: 190, y: 51, name: "포켓몬리그 로비 (포켓몬센터)" }],
    };
    const v2 = new VisitTracker(db, w2, () => t);
    addBadge();
    addCreature("c1", 1, [{ moveId: FLY_MOVE_ID }]);
    expect(code(() => flyTo(db, data, w2, v2, acc, "indigo-plateau"))).toBe("403 not_visited");
    expect(townAt(w2, 190, 60)).toBe("indigo-plateau");
    expect(centerFront(w2, "indigo-plateau")).toEqual({ x: 190, y: 52 });
    v2.record(acc, 190, 60);
    expect(flyTo(db, data, w2, v2, acc, "indigo-plateau")).toEqual({ ok: true, x: 190, y: 52, nameKo: "석영고원", byNameKo: "나는이" });
    expect(code(() => flyTo(db, data, w2, v2, acc, "indigo-plateau", { x: 190, y: 60 }))).toBe("409 already_here");
  });
  it("광장은 기록 없이 허용하고 센터 앞 좌표와 저장 위치를 돌려준다(기절해도 됨)", () => {
    addBadge();
    addCreature("c1", 3, [{ moveId: 1 }]);
    addCreature("c2", 1, [{ moveId: FLY_MOVE_ID }, { moveId: 1 }]);
    db.prepare(`UPDATE creatures SET cur_hp = 0 WHERE id = 'c2'`).run();
    expect(fly("plaza")).toEqual({ ok: true, x: 76, y: 68, nameKo: "광장", byNameKo: "나는이" });
    expect(pos()).toEqual({ x: 76, y: 68 });
  });
  it("지금 위치가 이미 그 마을 구간 안이면 409 already_here(옮기지 않는다), 다른 마을·길에 있으면 허용", () => {
    addBadge();
    addCreature("c1", 1, [{ moveId: FLY_MOVE_ID }]);
    visits.record(acc, 90, 150); // 태초마을을 가 봄
    expect(code(() => flyTo(db, data, world, visits, acc, "plaza", { x: 80, y: 70 }))).toBe("409 already_here");
    expect(code(() => flyTo(db, data, world, visits, acc, "tc-town", { x: 90, y: 150 }))).toBe("409 already_here");
    expect(pos()).toEqual({ x: null, y: null });
    // 광장에 서 있으면서 태초마을로: 허용(트레이너의 고향 마을과는 상관없다)
    expect(flyTo(db, data, world, visits, acc, "tc-town", { x: 80, y: 70 })).toMatchObject({ ok: true, nameKo: "태초마을" });
    // 길(마을 밖)에서 광장으로, 위치를 모를 때도 허용
    expect(flyTo(db, data, world, visits, acc, "plaza", { x: 80, y: 100 })).toMatchObject({ ok: true, nameKo: "광장" });
    expect(flyTo(db, data, world, visits, acc, "plaza", null)).toMatchObject({ ok: true });
  });
  it("태초마을은 가 본 뒤에 허용한다", () => {
    addBadge();
    addCreature("c1", 1, [{ moveId: FLY_MOVE_ID }]);
    expect(code(() => fly("tc-town"))).toBe("403 not_visited");
    visits.record(acc, 90, 150);
    expect(fly("tc-town")).toMatchObject({ ok: true, x: 97, y: 154, nameKo: "태초마을" });
    expect(pos()).toEqual({ x: 97, y: 154 });
  });
});
