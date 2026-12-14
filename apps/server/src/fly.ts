import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { REGIONS, type FlyResponse, type FlyTownId } from "@kant/shared";
import type { LoadedGameData } from "@kant/gamedata";

export class FlyError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

/** 공중날기 기술 번호(PokéAPI) */
export const FLY_MOVE_ID = 19;
/** 공중날기로 갈 수 있는 마을. 구간 id 는 world.json 의 maps[].id 와 같다. */
export const FLY_TOWNS: { id: FlyTownId; nameKo: string }[] = [
  { id: "plaza", nameKo: "광장" },
  { id: "tc-town", nameKo: "태초마을" },
  { id: "jh-town", nameKo: "도라지시티" },
  { id: "jh-goldenrod", nameKo: "금빛시티" },
  { id: "indigo-plateau", nameKo: "석영고원" },
];
export const isFlyTown = (v: unknown): v is FlyTownId => FLY_TOWNS.some((t) => t.id === v);

type Rect = { id: string; region?: string; x: number; y: number; w: number; h: number };
export interface FlyWorld {
  maps: Rect[];
  doors: { x: number; y: number; name: string }[];
}

/** fieldDir 의 world.json 에서 마을 구간과 문만 읽는다. 없거나 깨졌으면 null. */
export function loadFlyWorld(fieldDir: string | null): FlyWorld | null {
  if (!fieldDir) return null;
  try {
    const f = path.join(fieldDir, "world.json");
    if (!fs.existsSync(f)) return null;
    const j = JSON.parse(fs.readFileSync(f, "utf8")) as Partial<FlyWorld>;
    return { maps: j.maps ?? [], doors: j.doors ?? [] };
  } catch {
    return null;
  }
}

/** 칸이 마을 구간(광장·태초마을·도라지시티·금빛시티·석영고원) 안이면 그 마을 id, 아니면 null. 구간은 world.json 의 직사각형이다. */
export function townAt(world: FlyWorld | null, x: number, y: number): FlyTownId | null {
  if (!world) return null;
  for (const t of FLY_TOWNS) {
    const m = world.maps.find((r) => r.id === t.id);
    if (m && x >= m.x && x < m.x + m.w && y >= m.y && y < m.y + m.h) return t.id;
  }
  return null;
}

/** 칸이 든 지도의 `region:` 값(world.json maps[].region. 옛 파일이거나 지도 밖이면 null). */
export function regionAt(world: FlyWorld | null, x: number, y: number): string | null {
  const m = world?.maps.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  return m?.region ?? null;
}

/** 월드 지역 id → 세대(광장·모르는 지역은 null). 상자 보상은 지금 있는 지역의 세대 후보에서 뽑는다. */
export function generationOfRegion(region: string | null): number | null {
  return REGIONS.find((r) => r.id === region)?.generation ?? null;
}

/** 마을의 센터 문 앞 칸(문 칸의 아래). 그 마을 구간 안의 "센터" 문을 쓴다. */
export function centerFront(world: FlyWorld | null, town: FlyTownId): { x: number; y: number } | null {
  const m = world?.maps.find((r) => r.id === town);
  if (!world || !m) return null;
  const door = world.doors.find((d) => d.name.includes("센터") && d.x >= m.x && d.x < m.x + m.w && d.y >= m.y && d.y < m.y + m.h);
  return door ? { x: door.x, y: door.y + 1 } : null;
}

/** 가 본 마을 기록. 칸 보고마다 DB 를 건드리지 않게 메모리 집합으로 먼저 거른다(처음일 때만 INSERT). */
export class VisitTracker {
  private seen = new Map<string, Set<string>>();
  /** 계정별로 마지막으로 저장한 상자용 마을 세대(칸 보고마다 DB 를 건드리지 않게) */
  private town = new Map<string, number>();

  constructor(
    private db: Database.Database,
    private world: FlyWorld | null,
    private now: () => number = Date.now,
  ) {}

  private load(accountId: string): Set<string> {
    let s = this.seen.get(accountId);
    if (!s) {
      s = new Set((this.db.prepare(`SELECT town_id FROM visited_towns WHERE account_id = ?`).all(accountId) as { town_id: string }[]).map((r) => r.town_id));
      this.seen.set(accountId, s);
    }
    return s;
  }

  /**
   * 상자 보상을 뽑을 마을(세대)은 트레이너가 지금 있는 지역으로 정한다(요구사항 "마을은 위 화면 필드에서 트레이너가 있는 곳으로 정해진다").
   * 광장·지도 밖·옛 월드 파일은 바꾸지 않는다(마지막 지역 유지). 세대가 바뀔 때만 저장한다.
   */
  private syncTown(accountId: string, x: number, y: number): void {
    const gen = generationOfRegion(regionAt(this.world, x, y));
    if (gen === null || this.town.get(accountId) === gen) return;
    const r = this.db.prepare(`UPDATE players SET selected_town = ? WHERE id = ? AND selected_town <> ?`).run(gen, accountId, gen);
    if (r.changes > 0 || this.db.prepare(`SELECT 1 FROM players WHERE id = ? AND selected_town = ?`).get(accountId, gen)) this.town.set(accountId, gen);
  }

  /** 필드 칸 보고. 지금 있는 지역의 세대를 상자용 마을로 저장하고, 마을 안이고 처음이면 가 본 마을로 기록한다. */
  record(accountId: string, x: number, y: number): void {
    this.syncTown(accountId, x, y);
    const town = townAt(this.world, x, y);
    if (!town) return;
    const s = this.load(accountId);
    if (s.has(town)) return;
    this.db.prepare(`INSERT OR IGNORE INTO visited_towns (account_id, town_id, first_at_ms) VALUES (?, ?, ?)`).run(accountId, town, this.now());
    s.add(town);
  }

  has(accountId: string, town: FlyTownId): boolean {
    return town === "plaza" || this.load(accountId).has(town); // 광장은 시작 지점이라 항상 가 본 것으로 본다
  }

  /** 계정을 지울 때 메모리 기록도 버린다. */
  forget(accountId: string): void {
    this.seen.delete(accountId);
    this.town.delete(accountId);
  }
}

/** 파티에서 슬롯 순서상 첫 번째로 moveId 기술을 아는 포켓몬의 종 id(기절 여부는 보지 않는다). 없으면 null. 공중날기·필드 기술(풀베기 등)이 함께 쓴다. */
export function partyMoveUserSpecies(db: Database.Database, accountId: string, moveId: number): number | null {
  const rows = db.prepare(`SELECT species_id, moves_json FROM creatures WHERE account_id = ? AND party_slot IS NOT NULL ORDER BY party_slot`).all(accountId) as { species_id: number; moves_json: string | null }[];
  const user = rows.find((r) => {
    try {
      return r.moves_json !== null && (JSON.parse(r.moves_json) as { moveId: number }[]).some((m) => m.moveId === moveId);
    } catch {
      return false;
    }
  });
  return user ? user.species_id : null;
}

/**
 * 조건을 확인하고 위치를 옮긴다. 전투·대전·교환 중 확인은 호출한 쪽(라우트)이 한다.
 * pos 는 지금 필드 위치(중계 중인 칸). 이미 가려는 마을 구간 안이면 409 already_here — 트레이너의 고향 마을이 아니라 실제 위치로 판정한다.
 */
export function flyTo(
  db: Database.Database,
  data: LoadedGameData,
  world: FlyWorld | null,
  visits: VisitTracker,
  accountId: string,
  townRaw: unknown,
  pos: { x: number; y: number } | null = null,
): FlyResponse {
  if (!isFlyTown(townRaw)) throw new FlyError(400, "invalid_town");
  if (pos && townAt(world, pos.x, pos.y) === townRaw) throw new FlyError(409, "already_here");
  return db.transaction(() => {
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new FlyError(409, "battle_active");
    if (!db.prepare(`SELECT 1 FROM badges WHERE account_id = ? LIMIT 1`).get(accountId)) throw new FlyError(403, "no_badge");
    const userSpecies = partyMoveUserSpecies(db, accountId, FLY_MOVE_ID);
    if (userSpecies === null) throw new FlyError(403, "no_fly_pokemon");
    const front = centerFront(world, townRaw);
    if (!front) throw new FlyError(404, "town_not_found");
    if (!visits.has(accountId, townRaw)) throw new FlyError(403, "not_visited");
    db.prepare(`UPDATE players SET last_x = ?, last_y = ? WHERE id = ?`).run(front.x, front.y, accountId);
    return {
      ok: true as const,
      x: front.x,
      y: front.y,
      nameKo: FLY_TOWNS.find((t) => t.id === townRaw)!.nameKo,
      byNameKo: data.speciesById.get(userSpecies)?.nameKo ?? "?",
    };
  })();
}
