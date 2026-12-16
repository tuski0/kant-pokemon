import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bridgeCellAt, bridgeLayerOf, rockClimbMove, stepOnBridge, type Dir, type Layer, type RockClimbRect, type WalkWorld } from "@kant/field";
import type { PresencePos } from "@kant/shared";

export interface PresenceWorld extends WalkWorld {
  warps?: { x: number; y: number; toX: number; toY: number; dir: Dir }[];
  doors?: { x: number; y: number; name: string }[];
  waterfalls?: RockClimbRect[];
  rockClimbs?: RockClimbRect[];
}

/** 앱이 읽는 world.json을 쓴다. 필드 자료 없는 개발·시험 서버는 기존 위치 중계만 한다. */
export function loadPresenceWorld(dir: string | null): PresenceWorld | null {
  if (!dir) return null;
  try {
    const raw = JSON.parse(readFileSync(join(dir, "world.json"), "utf8"));
    if (!Array.isArray(raw.collision) || !raw.collision.every((row: unknown) => typeof row === "string")) return null;
    const { collision, bridges, warps, doors, waterfalls, rockClimbs } = raw;
    const heights = raw.heights?.map((row: string) => Array.from(row, Number));
    return { collision, heights, bridges, warps, doors, waterfalls, rockClimbs };
  } catch {
    return null;
  }
}

type SavedCell = { x: number; y: number };
type FieldRect = SavedCell & { id: string; w: number; h: number };

/** 새로 수면이 된 B4F 칸에 예전 저장 위치가 있고 파도타기를 못 하면 입구 바닥에서 복귀한다. */
export function resumeSeafoamShore(
  position: SavedCell | null,
  maps: readonly FieldRect[],
  collision: readonly string[],
  canSurf: () => boolean,
): SavedCell | null {
  if (!position || collision[position.y]?.[position.x] !== "~") return position;
  const floor = maps.find((m) => m.id === "tc-5-cave-b4" &&
    position.x >= m.x && position.x < m.x + m.w &&
    position.y >= m.y && position.y < m.y + m.h);
  if (!floor) return position;
  const shore = { x: floor.x + 10, y: floor.y + 9 }; // B4F 시작점, 첫 사다리로 걸어 돌아갈 수 있다.
  if (!".g".includes(collision[shore.y]?.[shore.x] ?? "#") || canSurf()) return position;
  return shore;
}

export type Traversal = "rockclimb" | "waterfall";
type From = PresencePos & { layer: Layer; traversal?: Traversal };

/**
 * pos는 이동을 시작할 때 이미 도착 칸을 보낸다. 방향만 바꿔도 층을 유지한다.
 * 재접속의 첫 패킷에는 출발 칸이 없으므로 도착 지형만 검사한다.
 * 일시적인 장애물(다른 플레이어·베어 낸 나무 등)은 앱의 blockOccupied에서 처리한다.
 */
export function arrivalLayer(world: PresenceWorld, from: From | undefined, pos: PresencePos, surfing: boolean): Layer | null {
  const { collision, heights, bridges } = world;
  const cell = collision[pos.y]?.[pos.x] ?? "#";
  if (!".gD^~".includes(cell)) return null;
  if (!from) {
    // 다리 밑이 물이면, 제자리에서 방향을 바꾼 뒤 재연결해도 파도타기 여부로 층을 알 수 있다.
    if (cell === "~" && bridgeCellAt(bridges, pos.x, pos.y)?.kind === "deck") return pos.mode === "surf" ? 0 : 1;
    return pos.ms === 0 ? 0 : bridgeLayerOf(bridges, pos.x, pos.y, pos.dir);
  }
  if (from.x === pos.x && from.y === pos.y) return from.layer;

  if (pos.ms === 0) {
    // 워프는 출발 칸·도착 칸·도착 시 바라볼 방향이 모두 일치해야 한다.
    const matches = (w: { toX: number; toY: number; dir: Dir }) => w.toX === pos.x && w.toY === pos.y && w.dir === pos.dir;
    if (world.warps?.some(w => w.x === from.x && w.y === from.y && matches(w))) return 0;
    // 공중날기 및 전멸 뒤의 센터 앞 복귀.
    if (pos.dir === "down" && world.doors?.some(d => d.name.includes("센터") && d.x === pos.x && d.y + 1 === pos.y)) return 0;
    if (from.traversal === "rockclimb") {
      const climb = rockClimbMove(world.rockClimbs, (x, y) => ".g".includes(collision[y]?.[x] ?? "#"), { ...from, facing: from.dir });
      if (climb && matches(climb)) return 0;
    }
    if (surfing && cell === "~" && from.x === pos.x && from.dir === pos.dir) {
      for (const f of world.waterfalls ?? []) {
        if (from.x < f.x0 || from.x > f.x1) continue;
        if (pos.dir === "down" && from.y === f.y0 - 1 && pos.y === f.y1 + 1) return 0;
        if (from.traversal === "waterfall" && pos.dir === "up" && from.y === f.y1 + 1 && pos.y === f.y0 - 1) return 0;
      }
    }
  }

  // 일반 걸음과 턱 점프. 출발 보고가 생략된 구버전의 정지 보고도 똑같이 확인한다.
  const step = stepOnBridge(collision, from.x, from.y, from.layer, pos.dir, heights, surfing && pos.mode === "surf", bridges);
  return step && step.x === pos.x && step.y === pos.y ? step.layer : null;
}
