/** 지도 사이 순간 이동(워프) 판정과 화면 어두워짐 타이밍. 순수 함수(상태를 갖지 않는다). */
import { stepOnBridge, type Dir, type WalkWorld } from "@kant/field";
import { areaMapAt, areaNameAt, type AreaMap } from "./worldAreas";

/** world.json 의 워프: 월드 칸 (x,y)에 도착하면 (toX,toY)로 옮겨 서고 dir 쪽을 본다. */
export type WarpCell = { x: number; y: number; toX: number; toY: number; dir: Dir; fall?: boolean };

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

/** 통로를 건너기 전부터 누르고 있던 방향만 새 지도 안쪽으로 잇는다.
 * 도착한 곳에서 원래 방향의 다음 칸이 다른 워프라면, 도착 방향이나 그 반대쪽의 실제 바닥만 쓴다.
 * 떨어지는 구멍이나 막다른 도착점에서는 자동으로 걷지 않는다. */
export function warpContinuation(
  world: WalkWorld,
  warps: readonly WarpCell[] | undefined,
  arrival: WarpCell,
  held: Dir,
  isDoor: (x: number, y: number) => boolean,
): Dir | null {
  if (arrival.fall) return null;
  const step = (dir: Dir) => stepOnBridge(world.collision, arrival.toX, arrival.toY, 0, dir, world.heights, world.surf, world.bridges);
  const isExit = (p: { x: number; y: number }) => !!warpAt(warps, p.x, p.y) || isDoor(p.x, p.y);
  const next = step(held);
  if (next && !isExit(next)) return held;
  if (!next || !warpAt(warps, next.x, next.y)) return null;
  const opposite: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };
  for (const dir of [arrival.dir, opposite[held]]) {
    const p = step(dir);
    if (p && !isExit(p)) return dir;
  }
  return null;
}

/** 점검한 동굴에서 한 칸 옆 실제 출구의 방향과 도착지 이름을 보인다. */
export function caveExitHint(maps: AreaMap[], warps: readonly WarpCell[] | undefined, x: number, y: number): string | null {
  const area = areaMapAt(maps, x, y);
  if (!area || !["jh-4-low", "jh-union-b1f", "jh-5-cave-2f"].includes(area.id)) return null;
  const warp = warps?.find((w) => Math.abs(w.x - x) + Math.abs(w.y - y) === 1);
  if (!warp) return null;
  const name = areaNameAt(maps, warp.toX, warp.toY);
  if (!name) return null;
  const arrow = warp.x > x ? "→" : warp.x < x ? "←" : warp.y > y ? "↓" : "↑";
  return `${arrow} ${name}`;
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
