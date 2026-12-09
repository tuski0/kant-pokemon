import { withTopicParticle } from "./josa";
import { otherRender, type Dir, type MoveMode, type OtherWalker } from "@kant/field";

/**
 * 데리고 걷기(HGSS 방식): 대표 포켓몬이 주인(나 또는 다른 플레이어)의 한 칸 뒤를 따라 걷는다.
 * 주인이 한 칸 걸음을 시작하면 포켓몬은 주인이 서 있던 칸으로 같은 시간 동안 걸어간다(방향은 그쪽으로).
 * 순수 함수만 둔다. 포켓몬은 길을 막지 않고, 겹쳐도 그냥 지나간다. 서버가 하는 일은 없다(화면에서만 그린다).
 */

/** 따라오는 포켓몬이 필드 그림을 가진 마지막 도감 번호(1~4세대). 5세대(#494~)는 원작에 필드 그림이 없어 따라오지 않는다. */
export const FOLLOW_MAX_SPECIES = 493;
export const canFollow = (speciesId: number | null | undefined): speciesId is number =>
  typeof speciesId === "number" && Number.isInteger(speciesId) && speciesId >= 1 && speciesId <= FOLLOW_MAX_SPECIES;

const STEP: Record<Dir, { dx: number; dy: number }> = { up: { dx: 0, dy: -1 }, down: { dx: 0, dy: 1 }, left: { dx: -1, dy: 0 }, right: { dx: 1, dy: 0 } };

/** 주인 칸 (x, y) 에서 dir 쪽을 보고 있을 때 그 한 칸 뒤. */
export const cellBehind = (x: number, y: number, dir: Dir): { x: number; y: number } => ({ x: x - STEP[dir].dx, y: y - STEP[dir].dy });

/** 서 있는 포켓몬(주인 뒤 칸, 주인과 같은 쪽을 본다). 주인이 선 칸이 막혀 있어도 겹치게 두는 것은 호출하는 쪽이 정한다(여기서는 항상 뒤 칸). */
export function placeFollower(x: number, y: number, dir: Dir, now: number, free?: (x: number, y: number) => boolean): OtherWalker {
  const b = cellBehind(x, y, dir);
  const cell = !free || free(b.x, b.y) ? b : { x, y }; // 뒤가 벽이면 주인 칸에 겹쳐 선다
  return { fromX: cell.x, fromY: cell.y, toX: cell.x, toY: cell.y, dir, mode: "walk", t0: now, ms: 0, leg: 0 };
}

/** 두 칸 사이를 향하는 방향(축이 더 먼 쪽). 같은 칸이면 fallback. */
export function dirBetween(fx: number, fy: number, tx: number, ty: number, fallback: Dir): Dir {
  const dx = tx - fx;
  const dy = ty - fy;
  if (dx === 0 && dy === 0) return fallback;
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}

/**
 * 주인이 `ownerFrom` 칸에서 걸음(ms 동안)을 시작했다. 포켓몬은 그 칸으로 걸어간다.
 * 이미 그 칸에 있으면 그대로 둔다. 앞 걸음이 안 끝났으면 지금 그려지는 위치에서 이어서 간다.
 */
export function followStep(f: OtherWalker, ownerFrom: { x: number; y: number }, ms: number, now: number, mode: MoveMode = "walk"): OtherWalker {
  if (f.toX === ownerFrom.x && f.toY === ownerFrom.y) return f;
  const cur = otherRender(f, now);
  return {
    fromX: cur.x,
    fromY: cur.y,
    toX: ownerFrom.x,
    toY: ownerFrom.y,
    dir: dirBetween(f.toX, f.toY, ownerFrom.x, ownerFrom.y, f.dir),
    mode,
    t0: now,
    ms: Math.max(1, ms),
    leg: f.leg === 0 ? 1 : 0,
  };
}

/** 포켓몬이 주인에게서 멀어졌다(순간이동·워프 뒤 등): 다시 뒤 칸에 세워야 하나. 마지막 목표 칸이 주인 칸에서 한 칸을 넘게 떨어졌을 때. */
export const lostOwner = (f: OtherWalker, ownerX: number, ownerY: number): boolean => Math.max(Math.abs(f.toX - ownerX), Math.abs(f.toY - ownerY)) > 1;

/** 걷기 시트(열 아래·위·왼쪽·오른쪽, 줄 서 있음·걸음)에서 그릴 칸. 걷는 중엔 걸음 앞 절반은 걸음 자세, 뒤 절반은 서 있는 자세. */
const COL: Record<Dir, number> = { down: 0, up: 1, left: 2, right: 3 };
export function followCell(f: OtherWalker, now: number): { col: number; row: number; x: number; y: number } {
  const r = otherRender(f, now);
  const p = f.ms > 0 ? Math.min(1, Math.max(0, (now - f.t0) / f.ms)) : 1;
  const stepping = r.moving && p < 0.5;
  return { col: COL[f.dir], row: stepping ? 1 : 0, x: r.x, y: r.y };
}

/** 그림 그리는 크기·위치: 칸 한 변(px) T 와 시트 한 칸 크기(32 또는 64)로 그림 왼쪽 위 좌표(칸 단위 위치 x,y 기준)와 크기를 구한다. 주인공(48px 칸)과 같은 1.5배, 발이 칸 아래에 닿는다. */
export function followRect(x: number, y: number, T: number, cell: number): { dx: number; dy: number; size: number } {
  const size = cell * 1.5;
  return { dx: (x + 0.5) * T - size / 2, dy: (y + 1) * T - size * 0.94, size };
}

/** 바라보고 A 를 눌렀을 때 나오는 짧은 반응(몇 가지 중 하나). pick 은 0 이상 1 미만 난수. */
export const FOLLOW_REACTIONS: ((name: string) => string)[] = [
  (n) => `${withTopicParticle(n)} 기분이 좋아 보인다!`,
  (n) => `${withTopicParticle(n)} 주인을 올려다보고 있다.`,
  (n) => `${withTopicParticle(n)} 신나게 뛰어다니고 싶은 것 같다!`,
  (n) => `${withTopicParticle(n)} 주위를 두리번거리고 있다.`,
  (n) => `${withTopicParticle(n)} 힘이 넘치는 것 같다!`,
  (n) => `${withTopicParticle(n)} 나란히 걷는 것이 즐거운 듯하다.`,
];
export const followReaction = (name: string, pick: number): string => {
  const f = FOLLOW_REACTIONS[Math.min(FOLLOW_REACTIONS.length - 1, Math.floor(pick * FOLLOW_REACTIONS.length))]!;
  return f(name);
};

/**
 * 다른 플레이어의 위치 알림(ev)을 받았을 때 그 사람의 포켓몬을 갱신한다. prevOwner = 이전 알림에서 그 사람이 서게 된 칸·방식(처음 보면 없음), shownMs = 화면에 그리는 걸음 시간.
 * 걸음을 시작했으면 그 사람이 있던 칸으로 따라가고, 처음 보이거나 자전거·파도타기 중(또는 막 내렸다)이거나 멀리 순간이동했으면 뒤 칸에 다시 세운다.
 */
export function followOther(
  prev: OtherWalker | undefined,
  prevOwner: { toX: number; toY: number; mode: MoveMode } | undefined,
  ev: { x: number; y: number; dir: Dir; mode: MoveMode; ms: number },
  shownMs: number,
  now: number,
): OtherWalker {
  const away = (m: MoveMode) => m === "bike" || m === "surf";
  if (!prev || !prevOwner || away(ev.mode) || away(prevOwner.mode)) return placeFollower(ev.x, ev.y, ev.dir, now);
  if (ev.ms > 0) return followStep(prev, { x: prevOwner.toX, y: prevOwner.toY }, shownMs, now, ev.mode);
  return lostOwner(prev, ev.x, ev.y) ? placeFollower(ev.x, ev.y, ev.dir, now) : prev;
}
