import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import {
  RAREBALL_CANDY_PERCENT,
  RAREBALL_MAX_STEPS,
  RAREBALL_MIN_STEPS,
  RAREBALL_PERCENT,
  RAREBALL_RANGE,
  SHOP_ITEMS,
  kstDay,
  type RareBallPickResponse,
  type RareBallRollResponse,
} from "@kant/shared";
import { WildError } from "./wild.js";
import type { RandomInt } from "./starter.js";

export type RareBallForce = "candy" | "master";
const KIND_ITEM = { candy: "rare-candy", master: "master-ball" } as const;

interface WorldMap {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  indoor?: boolean;
}
/** 희귀 아이템볼이 서 수 있는 곳을 아는 월드(world.json 의 지도 직사각형·충돌 격자·높이·막는 물체). */
export interface RareBallWorld {
  maps: WorldMap[];
  collision: string[];
  heights: string[] | null;
  /** 나무·바위·열매나무·줍기 아이템·전설·트레이너·문·워프가 선 칸 (`x,y`) */
  blocked: Set<string>;
}

type Pt = { x: number; y: number };

/** fieldDir 의 world.json 을 읽는다. 없거나 깨졌으면 null(희귀 아이템볼은 나오지 않는다). */
export function loadRareBallWorld(fieldDir: string | null): RareBallWorld | null {
  if (!fieldDir) return null;
  try {
    const f = path.join(fieldDir, "world.json");
    if (!fs.existsSync(f)) return null;
    const j = JSON.parse(fs.readFileSync(f, "utf8")) as Record<string, unknown>;
    const maps = j.maps;
    const collision = j.collision;
    if (!Array.isArray(maps) || !Array.isArray(collision) || !collision.every((r) => typeof r === "string")) return null;
    const heights = Array.isArray(j.heights) && j.heights.every((r) => typeof r === "string") ? (j.heights as string[]) : null;
    const blocked = new Set<string>();
    for (const key of ["trees", "rocks", "boulders", "pickups", "berries", "legendaries", "trainers", "doors", "warps"]) {
      const list = j[key];
      if (!Array.isArray(list)) continue;
      for (const o of list as Partial<Pt>[]) if (Number.isInteger(o?.x) && Number.isInteger(o?.y)) blocked.add(`${o.x},${o.y}`);
    }
    return { maps: (maps as WorldMap[]).filter((m) => typeof m.id === "string" && Number.isInteger(m.x) && Number.isInteger(m.y) && Number.isInteger(m.w) && Number.isInteger(m.h)), collision: collision as string[], heights, blocked };
  } catch {
    return null;
  }
}

/** 칸이 든 바깥·동굴 구간(실내 지도는 제외). 없으면 null. */
export function outdoorMapAt(world: RareBallWorld, x: number, y: number): WorldMap | null {
  return world.maps.find((m) => !m.indoor && x >= m.x && x < m.x + m.w && y >= m.y && y < m.y + m.h) ?? null;
}

/**
 * 내 자리에서 걸어서 닿는(같은 구간 안, 같은 높이, 걷는 칸, 막는 물체 없음) 칸 중 MIN~MAX 걸음 떨어진 것.
 * 구간 테두리 한 칸은 출구일 수 있어 뺀다.
 */
export function rareBallCandidates(world: RareBallWorld, map: WorldMap, from: Pt): Pt[] {
  const walk = (x: number, y: number): boolean => ".g".includes(world.collision[y]?.[x] ?? "#") && !world.blocked.has(`${x},${y}`);
  const inner = (x: number, y: number): boolean => x > map.x && x < map.x + map.w - 1 && y > map.y && y < map.y + map.h - 1;
  const height = (x: number, y: number): string | null => world.heights?.[y]?.[x] ?? null;
  const dist = new Map<string, number>([[`${from.x},${from.y}`, 0]]);
  const queue: Pt[] = [from];
  const out: Pt[] = [];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!;
    const d = dist.get(`${p.x},${p.y}`)!;
    if (d >= RAREBALL_MIN_STEPS && inner(p.x, p.y)) out.push(p);
    if (d >= RAREBALL_MAX_STEPS) continue;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      const nx = p.x + dx;
      const ny = p.y + dy;
      const key = `${nx},${ny}`;
      if (dist.has(key) || !walk(nx, ny) || outdoorMapAt(world, nx, ny)?.id !== map.id || height(nx, ny) !== height(p.x, p.y)) continue;
      dist.set(key, d + 1);
      queue.push({ x: nx, y: ny });
    }
  }
  return out;
}

interface BallRow {
  id: string;
  map_id: string;
  x: number;
  y: number;
  kind: "candy" | "master";
  picked_at_ms: number | null;
  expired_at_ms: number | null;
}

/**
 * 구간에 들어설 때 앱이 부른다(`mapId` = 앱이 보는 지금 구간). 서버가 아는 내 위치의 구간과 같을 때만 판정한다(실내·다른 구간이면 볼 없음).
 * - 다른 구간에 있던 안 주운 볼은 여기서 사라진다(expired).
 * - 오늘(KST) 이미 볼이 나온 적이 있으면(주웠든 사라졌든) 다시 굴리지 않는다. 이 구간에 아직 남은 볼이면 그대로 돌려준다.
 * - 아니면 3% 로 볼 하나를 만든다: 칸은 내 자리에서 걸어서 닿는 2~5걸음 빈 칸, 내용은 이상한사탕 90% · 마스터볼 10%(저장만 하고 알리지 않는다).
 * `force` 는 시험용(KANT_FORCE_RAREBALL): 확률 100%·그 내용·하루 제한 무시.
 */
export function rollRareBall(
  db: Database.Database,
  world: RareBallWorld | null,
  rng: RandomInt,
  accountId: string,
  mapIdRaw: unknown,
  pos: Pt | null,
  nowMs: number,
  force?: RareBallForce | null,
): RareBallRollResponse {
  const none: RareBallRollResponse = { ball: null };
  if (!world || !pos || typeof mapIdRaw !== "string") return none;
  const map = outdoorMapAt(world, pos.x, pos.y);
  if (!map || map.id !== mapIdRaw) return none;
  const day = kstDay(nowMs);
  return db.transaction((): RareBallRollResponse => {
    // 다른 구간에 남은 볼은 나갔으니 사라진다
    db.prepare(`UPDATE rare_balls SET expired_at_ms = ? WHERE account_id = ? AND picked_at_ms IS NULL AND expired_at_ms IS NULL AND map_id != ?`).run(nowMs, accountId, map.id);
    const today = db.prepare(`SELECT * FROM rare_balls WHERE account_id = ? AND day = ?`).get(accountId, day) as BallRow | undefined;
    if (today && today.picked_at_ms === null && today.expired_at_ms === null && today.map_id === map.id) return { ball: { id: today.id, x: today.x, y: today.y } };
    if (today && !force) return none;
    if (!force && rng(100) >= RAREBALL_PERCENT) return none;
    const cells = rareBallCandidates(world, map, pos);
    if (cells.length === 0) return none;
    const cell = cells[rng(cells.length)]!;
    const kind: "candy" | "master" = force ?? (rng(100) < RAREBALL_CANDY_PERCENT ? "candy" : "master");
    if (today) db.prepare(`DELETE FROM rare_balls WHERE account_id = ? AND day = ?`).run(accountId, day);
    const id = randomUUID();
    db.prepare(`INSERT INTO rare_balls (id, account_id, day, map_id, x, y, kind, created_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, accountId, day, map.id, cell.x, cell.y, kind, nowMs);
    return { ball: { id, x: cell.x, y: cell.y } };
  })();
}

/**
 * 줍기: 서버가 발급한 id 로만(내 볼이 아니거나 없으면 404). 구간을 나가 사라진 볼은 410 gone, 위치는 서버가 아는 칸 보고로 확인(멀면 400 too_far).
 * 지급과 주운 표시가 한 트랜잭션이고, 이미 주웠으면 다시 주지 않고 `already: true` 로 같은 내용을 알린다(재전송 안전).
 */
export function pickRareBall(db: Database.Database, accountId: string, idRaw: unknown, pos: Pt | null, nowMs: number): RareBallPickResponse {
  if (typeof idRaw !== "string") throw new WildError(404, "not_found");
  return db.transaction((): RareBallPickResponse => {
    const row = db.prepare(`SELECT * FROM rare_balls WHERE id = ? AND account_id = ?`).get(idRaw, accountId) as BallRow | undefined;
    if (!row) throw new WildError(404, "not_found");
    const item = KIND_ITEM[row.kind];
    const nameKo = SHOP_ITEMS.find((i) => i.id === item)?.nameKo ?? item;
    if (row.picked_at_ms !== null) return { ok: true, item, nameKo, qty: 1, already: true };
    if (row.expired_at_ms !== null) throw new WildError(410, "gone");
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new WildError(409, "battle_active");
    if (!pos || Math.abs(pos.x - row.x) + Math.abs(pos.y - row.y) > RAREBALL_RANGE) throw new WildError(400, "too_far");
    db.prepare(`UPDATE rare_balls SET picked_at_ms = ? WHERE id = ?`).run(nowMs, row.id);
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, 1) ON CONFLICT(account_id, item) DO UPDATE SET qty = qty + 1`).run(accountId, item);
    return { ok: true, item, nameKo, qty: 1 };
  })();
}
