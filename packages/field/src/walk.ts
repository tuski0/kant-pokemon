// 필드 걷기 규칙(순수 함수): 키 입력 -> 칸 단위 이동, 속도, 방향만 바꾸기, 턱 점프, 카메라, 그림 칸 고르기.
// 막힘·턱 판정은 stepOnGrid 를 쓴다. 시간(ms)을 인자로 받아서 테스트하기 쉽다.
import { stepOnBridge, stepOnGrid, type BridgeDef, type Dir, type Layer } from "./gridmap.js";

export type MoveMode = "walk" | "run" | "bike" | "surf";

/** 한 칸 가는 시간(ms): 걷기 0.27초, 달리기 0.13초, 자전거 0.067초(4세대). */
/** 속도 비율은 걷기 3 : 달리기 7 : 자전거 10(2026-11-20 결정). 자전거 한 칸 67ms 를 기준으로 나눴다. */
export const STEP_MS: Record<MoveMode, number> = { walk: 223, run: 96, bike: 67, surf: 223 };
/** 턱을 뛰어넘는 시간(두 칸). */
export const JUMP_MS = 340;
/** 멈춘 자리에서 방향만 바꿀 때, 이 시간 넘게 누르고 있어야 걷기 시작한다. */
export const TURN_MS = 110;
/** 걸음이 끝난 뒤 이 시간 안에 방향을 바꿔 누르면 멈칫 없이 바로 간다. */
export const CHAIN_MS = 60;

export interface Move {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  dir: Dir;
  mode: MoveMode;
  elapsed: number;
  duration: number;
  jump: boolean;
  /** 이 걸음에서 내딛는 발(0/1). 걸을 때마다 번갈아 바뀐다. */
  leg: 0 | 1;
  /** 걸음이 끝났을 때 서는 층(다리 위 1). 없으면 0 */
  toLayer?: Layer;
}

export interface WalkState {
  x: number;
  y: number;
  facing: Dir;
  move: Move | null;
  /** 방향만 바꾸는 중 남은 시간(ms) */
  turn: number;
  /** 멈춰 있던 시간(ms) */
  idleMs: number;
  leg: 0 | 1;
  /** 서 있는 층: 0 = 땅(다리 아래 포함), 1 = 다리 위. 없으면 0 */
  layer?: Layer;
}

export interface WalkInput {
  /** 지금 눌려 있는 방향(여럿이면 가장 나중에 누른 것). 없으면 null */
  dir: Dir | null;
  run: boolean;
  bike: boolean;
}

export interface WalkWorld {
  /** buildCollision 문자 격자(월드 좌표) */
  collision: string[];
  heights?: number[][];
  /** 파도타기 중이면 물 칸('~')도 걷는다(땅으로 나가면 그냥 땅을 걷는다). 내림은 호출하는 쪽이 칸을 보고 정한다. */
  surf?: boolean;
  /** 다리(월드 칸 좌표). 없으면 다리 없는 월드 */
  bridges?: readonly BridgeDef[];
}

export function initialWalk(x: number, y: number, facing: Dir = "down"): WalkState {
  return { x, y, facing, move: null, turn: 0, idleMs: 1000, leg: 0 };
}

/** 계단도 저장 가능한 바닥이다. 실내 진입 때 저장되는 문 칸은 통상 퇴장 위치인 문 앞으로 돌려준다. */
export function resumeFieldCell(
  collision: string[],
  saved: { x: number; y: number } | null,
  options?: { occupied: (p: { x: number; y: number }) => boolean; heights?: number[][] },
): { x: number; y: number } | null {
  if (!saved) return null;
  const { x, y } = saved;
  const cell = collision[y]?.[x] ?? "#";
  const preferred = cell === "D" ? { x, y: y + 1 } : saved;
  if (!(cell === "D" ? ".g^" : ".g^~").includes(collision[preferred.y]?.[preferred.x] ?? "#")) return null;
  if (!options?.occupied(preferred)) return preferred;
  // 밀었던 바위는 재접속하면 돌아온다. 같은 단의 바로 옆 바닥을 사용하고
  // 턱을 뛰거나 새로운 워프로 들어가지는 않는다.
  for (const dir of ["left", "right", "down", "up"] as const) {
    const point = stepOnGrid(collision, preferred.x, preferred.y, dir, options.heights);
    if (!point || Math.abs(point.x - preferred.x) + Math.abs(point.y - preferred.y) !== 1) continue;
    if (!".g^".includes(collision[point.y]?.[point.x] ?? "#") || options.occupied(point)) continue;
    return point;
  }
  return null;
}

export function modeOf(input: Pick<WalkInput, "run" | "bike">): MoveMode {
  return input.bike ? "bike" : input.run ? "run" : "walk";
}

/** dtMs 만큼 시간이 흐른 뒤의 상태(원래 상태는 바꾸지 않는다). 한 번에 여러 칸을 지날 수도 있다. */
export function advance(prev: WalkState, world: WalkWorld, input: WalkInput, dtMs: number): WalkState {
  let st: WalkState = { ...prev };
  let left = Math.max(0, dtMs);
  for (let guard = 0; left > 0 && guard < 256; guard++) {
    if (st.move) {
      const m = st.move;
      const need = m.duration - m.elapsed;
      if (left < need) {
        st = { ...st, move: { ...m, elapsed: m.elapsed + left } };
        left = 0;
        break;
      }
      left -= need;
      st = { x: m.toX, y: m.toY, facing: m.dir, move: null, turn: 0, idleMs: 0, leg: m.leg === 0 ? 1 : 0, layer: m.toLayer ?? 0 };
      continue;
    }
    if (!input.dir) {
      st = { ...st, turn: 0, idleMs: st.idleMs + left };
      left = 0;
      break;
    }
    if (input.dir !== st.facing) {
      st = { ...st, facing: input.dir, turn: st.idleMs >= CHAIN_MS ? TURN_MS : 0 };
    }
    if (st.turn > 0) {
      const use = Math.min(left, st.turn);
      st = { ...st, turn: st.turn - use, idleMs: st.idleMs + use };
      left -= use;
      continue;
    }
    const to = stepOnBridge(world.collision, st.x, st.y, st.layer ?? 0, input.dir, world.heights, world.surf === true, world.bridges);
    if (!to) {
      st = { ...st, idleMs: st.idleMs + left };
      left = 0;
      break;
    }
    const jump = Math.abs(to.x - st.x) + Math.abs(to.y - st.y) > 1;
    const mode: MoveMode = world.surf === true ? "surf" : modeOf(input);
    st = {
      ...st,
      idleMs: 0,
      move: { fromX: st.x, fromY: st.y, toX: to.x, toY: to.y, dir: input.dir, mode, elapsed: 0, duration: jump ? JUMP_MS : STEP_MS[mode], jump, leg: st.leg, toLayer: to.layer },
    };
  }
  return st;
}

/**
 * 필드 화면은 한 프레임에 하나의 출발과 하나의 도착만 처리한다.
 * 프레임이 길어도 새로 시작한 걸음은 다음 프레임에서 끝내고, 점프·하차·워프 등은
 * 해당 칸의 처리가 끝나기 전에 다음 걸음을 시작하지 않는다. 남은 시간은 다음 프레임에 쓴다.
 */
export function advanceFrame(
  st: WalkState, world: WalkWorld, input: WalkInput, dt: number,
  pauseAt: (x: number, y: number) => boolean,
): { state: WalkState; carry: number } {
  const m = st.move;
  const remaining = m ? m.duration - m.elapsed : 0;
  const stop = m && dt >= remaining && (
    m.jump || (m.mode === "surf" && world.collision[m.toY]?.[m.toX] !== "~") || pauseAt(m.toX, m.toY)
  );
  const used = Math.min(dt, remaining + (stop ? 0 : STEP_MS.bike - 1));
  return { state: advance(st, world, input, used), carry: dt - used };
}

/** 승선은 바라보던 물 칸이 현재도 비어 있고 다리 아래층까지 걸을 수 있을 때만 시작한다. */
export function boardSurfStep(st: WalkState, world: WalkWorld, water: { x: number; y: number }): WalkState | null {
  if (st.move || st.layer === 1 || world.collision[water.y]?.[water.x] !== "~") return null;
  const next = advance({ ...st, turn: 0 }, { ...world, surf: true }, { dir: st.facing, run: false, bike: false }, 1);
  const m = next.move;
  return m && !m.jump && m.toX === water.x && m.toY === water.y && m.toLayer === 0 ? next : null;
}

/** 그릴 위치(칸 단위 소수)와 점프 높이(칸 단위). */
export function renderPos(s: WalkState): { x: number; y: number; hop: number } {
  const m = s.move;
  if (!m) return { x: s.x, y: s.y, hop: 0 };
  const p = Math.min(1, m.elapsed / m.duration);
  return { x: m.fromX + (m.toX - m.fromX) * p, y: m.fromY + (m.toY - m.fromY) * p, hop: m.jump ? Math.sin(Math.PI * p) * 0.7 : 0 };
}

/** 그릴 때의 층: 걷는 중이면 걸음의 절반을 지난 뒤부터 도착 층으로 본다(다리에 오르내리는 순간 그림 순서가 바뀐다). */
export function renderLayer(s: WalkState): Layer {
  const m = s.move;
  if (!m) return s.layer ?? 0;
  return m.elapsed / m.duration >= 0.5 ? (m.toLayer ?? 0) : (s.layer ?? 0);
}

const DIR_ROW: Record<Dir, number> = { down: 0, left: 1, right: 2, up: 3 };

/** 주인공 시트(4방향 x 4프레임)에서 그릴 칸. 행: 아래·왼쪽·오른쪽·위. 열 0 = 선 자세, 1·3 = 발을 내딛는 자세, 2 = 선 자세. */
export function heroCell(s: WalkState): { row: number; col: number } {
  const row = DIR_ROW[s.facing];
  const m = s.move;
  if (!m || m.jump) return { row, col: 0 };
  const p = m.elapsed / m.duration;
  return { row, col: p < 0.5 ? (m.leg === 0 ? 1 : 3) : m.leg === 0 ? 0 : 2 };
}

/** 지금 쓸 시트: 이동 중이면 그 걸음의 방식, 멈춰 있으면 눌린 키가 정한 방식(자전거는 서 있어도 자전거). */
export function sheetMode(s: WalkState, input: Pick<WalkInput, "bike"> & { surf?: boolean }): MoveMode {
  return s.move ? s.move.mode : input.surf ? "surf" : input.bike ? "bike" : "walk";
}

/** 주인공이 화면 가운데에 오는 카메라 왼쪽 위 픽셀(월드 픽셀 좌표). px, py 는 칸 단위. */
export function cameraOrigin(px: number, py: number, tilePx: number, viewW: number, viewH: number): { x: number; y: number } {
  return { x: (px + 0.5) * tilePx - viewW / 2, y: (py + 0.5) * tilePx - viewH / 2 };
}

/** 오브젝트 그리기 순서: 발밑 칸이 플레이어 줄 이하이면 플레이어보다 먼저(뒤에) 그린다. bottom = 발 영역 바로 아래 줄. */
export function drawnBeforePlayer(bottom: number, playerRow: number): boolean {
  return bottom <= playerRow;
}

/** 눌린 방향 목록 다루기(가장 나중에 누른 방향이 이긴다). */
export function pressDir(stack: Dir[], d: Dir): Dir[] {
  return [...stack.filter((x) => x !== d), d];
}
export function releaseDir(stack: Dir[], d: Dir): Dir[] {
  return stack.filter((x) => x !== d);
}
export function currentDir(stack: Dir[]): Dir | null {
  return stack.length > 0 ? stack[stack.length - 1]! : null;
}

/** 지도 둘레에 margin 칸을 더한 장면 좌표 계산용: 덮인 칸 격자(covered)를 margin 만큼 바깥으로 넓힌다. */
export function padCovered(covered: boolean[][], margin: number): boolean[][] {
  const H = covered.length;
  const W = H > 0 ? covered[0]!.length : 0;
  return Array.from({ length: H + margin * 2 }, (_, y) =>
    Array.from({ length: W + margin * 2 }, (_, x) => covered[y - margin]?.[x - margin] ?? false),
  );
}

/** 다른 플레이어가 한 칸 걷는 동안의 그림 계산(서버가 알려 준 도착 칸과 걸리는 시간으로 부드럽게 이어 그린다). */
export interface OtherWalker {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  dir: Dir;
  mode: MoveMode;
  /** 걸음을 시작한 시각(ms, 화면 시계) */
  t0: number;
  /** 한 칸에 걸리는 시간. 0 이면 서 있다. */
  ms: number;
  leg: 0 | 1;
}

export function otherRender(o: OtherWalker, nowMs: number): { x: number; y: number; row: number; col: number; moving: boolean; row0: number } {
  const moving = o.ms > 0 && nowMs - o.t0 < o.ms;
  const p = o.ms > 0 ? Math.min(1, Math.max(0, (nowMs - o.t0) / o.ms)) : 1;
  const x = o.fromX + (o.toX - o.fromX) * p;
  const y = o.fromY + (o.toY - o.fromY) * p;
  const col = moving ? (p < 0.5 ? (o.leg === 0 ? 1 : 3) : o.leg === 0 ? 0 : 2) : 0;
  return { x, y, row: DIR_ROW[o.dir], col, moving, row0: Math.round(y) };
}
