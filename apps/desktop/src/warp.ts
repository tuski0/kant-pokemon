/** 지도 사이 순간 이동(워프) 판정과 화면 어두워짐 타이밍. 순수 함수(상태를 갖지 않는다). */
import { stepOnBridge, type Dir, type WalkWorld } from "@kant/field";
import { areaMapAt, areaNameAt, type AreaMap } from "./worldAreas";

/** world.json 의 워프: 월드 칸 (x,y)에 도착하면 (toX,toY)로 옮겨 서고 dir 쪽을 본다. */
export type WarpCell = { x: number; y: number; toX: number; toY: number; dir: Dir; fall?: boolean; via?: "gateNorth" };

/** 키를 놓지 않고 맵을 넘으면 화면 기준으로 같은 방향만 이어 간다.
 * 도착 칸에서 그 방향 다음 칸이 막혀 있거나 워프·문이면 null(정지). 누른 방향을 다른 방향으로 바꾸지 않는다. */
export function warpContinuation(
  world: WalkWorld,
  warps: readonly WarpCell[] | undefined,
  arrival: WarpCell,
  held: Dir,
  isDoor: (x: number, y: number) => boolean,
): Dir | null {
  if (arrival.fall) return null; // 구멍에 떨어진 뒤에는 저절로 걷지 않는다
  const next = stepOnBridge(world.collision, arrival.toX, arrival.toY, 0, held, world.heights, world.surf, world.bridges);
  if (!next || warpAt(warps, next.x, next.y) || isDoor(next.x, next.y)) return null; // 되돌아가는 워프나 새 문으로 자동 진입 금지
  return held;
}

/** 어두워지는 시간과 밝아지는 시간(ms). 합쳐 약 0.4초. */
export const WARP_OUT_MS = 200;
export const WARP_IN_MS = 200;

/** 구멍에 떨어질 때는 더 천천히(어두워지는 데 0.35초, 밝아지는 데 0.5초). */
export const FALL_OUT_MS = 350;
export const FALL_IN_MS = 500;

/** (x,y)에 도착했을 때 적용할 워프. 없으면 null. */
export function warpAt(warps: readonly WarpCell[] | undefined, x: number, y: number): WarpCell | null {
  return warps?.find((w) => w.x === x && w.y === y) ?? null;
}

/** 동굴의 인접 출구와 바람못들길·금빛 남문 방향 안내. 도착 직후 뒤쪽 워프로 되돌아가라고 표시하지 않는다. */
export function fieldExitHint(maps: AreaMap[], warps: readonly WarpCell[] | undefined, x: number, y: number, facing?: Dir): string | null {
  const area = areaMapAt(maps, x, y);
  if (!area) return null;
  const cave = ["jh-4-low", "jh-union-b1f", "jh-5-cave-2f"].includes(area.id);
  const trail = "jh-windpond-trail";
  if (!cave && ![trail, "plaza", "jh-windpond", "jh-goldenrod"].includes(area.id)) return null;
  const warp = warps?.find((w) => {
    if (cave) return Math.abs(w.x - x) + Math.abs(w.y - y) === 1;
    if (w.x !== x || (facing !== "up" && facing !== "down") || w.y !== y + (facing === "up" ? -1 : 1)) return false;
    const target = areaMapAt(maps, w.toX, w.toY)?.id;
    return area.id === trail || target === trail
      || (area.id === "plaza" && target === "jh-goldenrod" && facing === "up")
      || (area.id === "jh-goldenrod" && target === "plaza" && facing === "down");
  });
  if (!warp) return null;
  const name = areaNameAt(maps, warp.toX, warp.toY);
  if (!name) return null;
  const arrow = warp.x > x ? "→" : warp.x < x ? "←" : warp.y > y ? "↓" : "↑";
  const southGate = area.id === "plaza" && areaMapAt(maps, warp.toX, warp.toY)?.id === "jh-goldenrod";
  return `${arrow} ${name}${southGate ? " 남문" : ""}`;
}

export type WarpFrame = {
  /** out = 어두워지는 중(입력 막음), in = 밝아지는 중(이미 옮겨 섬), done = 끝 */
  stage: "out" | "in" | "done";
  /** 검은 덮개의 불투명도 0~1 */
  opacity: number;
  /** true 가 되는 첫 프레임에 위치를 옮긴다(어두워진 가장 어두운 때) */
  teleport: boolean;
};

/** 워프를 시작한 뒤 elapsedMs 가 지났을 때의 프레임. */
export function warpFrame(elapsedMs: number, fall = false): WarpFrame {
  const t = Math.max(0, elapsedMs);
  const out = fall ? FALL_OUT_MS : WARP_OUT_MS;
  const inn = fall ? FALL_IN_MS : WARP_IN_MS;
  if (t < out) return { stage: "out", opacity: t / out, teleport: false };
  if (t < out + inn) return { stage: "in", opacity: 1 - (t - out) / inn, teleport: true };
  return { stage: "done", opacity: 0, teleport: true };
}
