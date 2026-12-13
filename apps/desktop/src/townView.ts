// 타운맵("지금 구간 한 장 + 출구")의 순수 계산: 지금 위치 → 보여 줄 구간과 점, 구간의 출구 목록·방향, 동굴 안이면 바깥 구간.
// 지도 연결(exits·attach)은 world.json 이 준다(packages/field/src/maplinks.ts).
import type { MapAttach, MapExit, Spot } from "@kant/field";
import { areaMapAt, type AreaMap } from "./worldAreas";
import type { OutdoorHint } from "./fieldLoc";

export type Side = "up" | "right" | "down" | "left";
export const ARROW: Record<Side, string> = { up: "↑", right: "→", down: "↓", left: "←" };
const SIDE_ORDER: Record<Side, number> = { up: 0, right: 1, down: 2, left: 3 };
/** 가장자리에서 이 칸 수 안이면 그 방향 출구로 본다. */
const EDGE_NEAR = 6;

/** 타운맵에 적는 짧은 이름: "연두 ④ 42번도로" → "42번도로". */
export const shortName = (name: string | undefined, fallback = ""): string => (name ?? fallback).replace(/^\S+ [①-⑨] /, "");

/** 구간(w x h 칸) 안 출구 자리가 어느 가장자리에 가까운가. 어느 쪽도 EDGE_NEAR 칸보다 멀면 null(지도 한가운데의 동굴 입구 등). */
export function exitSide(spot: Spot, w: number, h: number): Side | null {
  const d: [Side, number][] = [
    ["up", spot.y],
    ["down", h - (spot.y + spot.h)],
    ["left", spot.x],
    ["right", w - (spot.x + spot.w)],
  ];
  let best: [Side, number] | null = null;
  for (const c of d) if (!best || c[1] < best[1]) best = c;
  return best && best[1] <= EDGE_NEAR ? best[0] : null;
}

/** 화면에 보이는 출구 하나: 이웃 구간으로 가는 길. 같은 이웃은 하나로 묶였다. */
export interface ViewExit {
  target: string;
  /** 짧은 이웃 이름 */
  name: string;
  side: Side | null;
  spots: Spot[];
  /** 이름표를 붙일 자리(spots 중 가장자리에 가장 가까운 것) */
  anchor: Spot;
  /** 이웃이 다른 지역(지도 `region:` 값이 다름)이면 true: 이름만 보이고 넘겨 보지 않는다. */
  cross: boolean;
  requirement?: MapExit["requirement"];
}

const nearEdge = (s: Spot, side: Side | null, w: number, h: number): number =>
  side === "up" ? s.y : side === "down" ? h - (s.y + s.h) : side === "left" ? s.x : side === "right" ? w - (s.x + s.w) : 0;

/** 구간 mapId 의 출구 목록: 위·오른쪽·아래·왼쪽 순으로, 같은 쪽은 가장자리를 따라 앞에서부터, 안쪽(방향 없음)은 마지막. */
export function exitsOf(exits: readonly MapExit[], maps: readonly AreaMap[], mapId: string): ViewExit[] {
  const self = maps.find((m) => m.id === mapId);
  if (!self) return [];
  const out: ViewExit[] = [];
  for (const e of exits) {
    if (e.map !== mapId || e.spots.length === 0) continue;
    const t = maps.find((m) => m.id === e.target);
    const sides = e.spots.map((s) => exitSide(s, self.w, self.h));
    // 가장자리에 가장 가까운 자리 하나를 이름표 자리로
    let ai = 0;
    e.spots.forEach((s, i) => {
      if (sides[i] !== null && (sides[ai] === null || nearEdge(s, sides[i]!, self.w, self.h) < nearEdge(e.spots[ai]!, sides[ai]!, self.w, self.h))) ai = i;
    });
    const cross = !!self.region && !!t?.region && self.region !== t.region;
    out.push({ target: e.target, name: shortName(t?.name, e.target), side: sides[ai]!, spots: e.spots, anchor: e.spots[ai]!, cross,
      ...(e.requirement ? { requirement: e.requirement } : {}),
    });
  }
  const key = (v: ViewExit) => (v.side === "up" || v.side === "down" ? v.anchor.x : v.side ? v.anchor.y : v.anchor.y * 1000 + v.anchor.x);
  return out.sort((a, b) => (a.side ? SIDE_ORDER[a.side] : 9) - (b.side ? SIDE_ORDER[b.side] : 9) || key(a) - key(b));
}

/** 출구 이름표 글자: "↑ 42번도로". 안쪽 출구는 "▸ 몰타르산 입구". */
export const exitLabel = (e: Pick<ViewExit, "side" | "name" | "requirement">): string =>
  `${e.side ? ARROW[e.side] : "▸"} ${e.name}${e.requirement === "surf" ? " · 파도타기 필요" : ""}`;

/** 이름표가 지도 가장자리에서 어느 쪽으로 뻗을지(CSS 변환용). 백분율 위치 pct(가장자리를 따르는 쪽)가 한쪽에 치우치면 안쪽으로 붙인다. */
export function tagAnchor(side: Side | null, leftPct: number, topPct: number): { x: "start" | "center" | "end"; y: "start" | "center" | "end" } {
  const pick = (p: number): "start" | "center" | "end" => (p < 18 ? "start" : p > 82 ? "end" : "center");
  if (side === "up") return { x: pick(leftPct), y: "start" };
  if (side === "down") return { x: pick(leftPct), y: "end" };
  if (side === "left") return { x: "start", y: pick(topPct) };
  if (side === "right") return { x: "end", y: pick(topPct) };
  return { x: pick(leftPct), y: "center" };
}

/** 건물 이름표 하나: 구간 안 칸 좌표(문 칸)와 이름. */
export interface ViewBuilding {
  name: string;
  x: number;
  y: number;
}
export type WorldDoor = { x: number; y: number; interior: string; name: string };
/** 이름표를 달지 않을 문 이름(이름만으로는 길 찾기에 도움이 안 되는 집·준비 중 방). */
const GENERIC_DOOR = /안쪽 방|주민 집/;

/**
 * 구간 mapId 안 건물 문(지도의 `door:` 줄)의 이름표 목록. 문 이름에서 "(준비 중)" 꼬리를 떼고, 출구 자리(동굴 입구 등)와 겹치는 문은 출구 이름표가 있으니 뺀다.
 */
export function buildingsOf(doors: readonly WorldDoor[] | undefined, maps: readonly AreaMap[], exits: readonly MapExit[] | undefined, mapId: string): ViewBuilding[] {
  const m = maps.find((q) => q.id === mapId);
  if (!m || !doors) return [];
  const spots = (exits ?? []).filter((e) => e.map === mapId).flatMap((e) => e.spots);
  const out: ViewBuilding[] = [];
  for (const d of doors) {
    if (d.x < m.x || d.x >= m.x + m.w || d.y < m.y || d.y >= m.y + m.h) continue;
    const name = d.name.replace(/\s*\(준비 중\)\s*$/, "").trim();
    if (!name || GENERIC_DOOR.test(name)) continue;
    const lx = d.x - m.x;
    const ly = d.y - m.y;
    if (spots.some((s) => lx >= s.x && lx < s.x + s.w && ly >= s.y && ly < s.y + s.h)) continue;
    out.push({ name, x: lx, y: ly });
  }
  return out;
}

const FACE_DEG: Record<Side, number> = { up: 0, right: 90, down: 180, left: 270 };
/** 바라보는 방향 화살표를 돌릴 각도. */
export const faceDeg = (side: Side): number => FACE_DEG[side];

const center = (s: Spot) => ({ x: s.x + Math.floor((s.w - 1) / 2), y: s.y + Math.floor((s.h - 1) / 2) });

/**
 * 동굴·지하층(indoor) 지도 mapId 에서 나갈 수 있는 바깥 구간과 입구 칸. 안쪽 지도끼리의 워프를 따라 가장 가까운 바깥 지도를 찾는다.
 * 거리가 같은 입구가 여럿이면 마지막으로 서 있던 바깥 칸(hint)이 속한 지도 쪽, 그다음은 지도 파일 순서(출구 목록 순서).
 * 입구 자리가 여럿이면 hint 에 가장 가까운 자리, 없으면 첫 자리. 바깥으로 이어지는 길이 없으면 null.
 */
export function outsideOf(maps: readonly AreaMap[], exits: readonly MapExit[], mapId: string, hint: OutdoorHint | null): { mapId: string; cell: { x: number; y: number } } | null {
  const indoor = (id: string) => maps.find((m) => m.id === id)?.indoor === true;
  const dist = new Map<string, number>([[mapId, 0]]);
  const queue = [mapId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const e of exits) if (e.map === cur && indoor(e.target) && !dist.has(e.target)) {
      dist.set(e.target, dist.get(cur)! + 1);
      queue.push(e.target);
    }
  }
  let best: { e: MapExit; d: number; hit: boolean } | null = null;
  for (const e of exits) {
    const d = dist.get(e.target);
    if (d === undefined || indoor(e.map)) continue;
    const hit = hint?.mapId === e.map;
    if (!best || d < best.d || (d === best.d && hit && !best.hit)) best = { e, d, hit };
  }
  if (!best) return null;
  let spot = best.e.spots[0]!;
  if (best.hit && hint) {
    const dd = (s: Spot) => Math.abs(center(s).x - hint.x) + Math.abs(center(s).y - hint.y);
    for (const s of best.e.spots) if (dd(s) < dd(spot)) spot = s;
  }
  return { mapId: best.e.map, cell: center(spot) };
}

/** 지금 위치로 보여 줄 구간과 내 위치 점(구간 안 칸 좌표, 없으면 null). 지도 밖이면 null. */
export interface HereView {
  mapId: string;
  dot: { x: number; y: number } | null;
}

export function hereView(
  maps: readonly AreaMap[],
  exits: readonly MapExit[] | undefined,
  attach: readonly MapAttach[] | undefined,
  x: number,
  y: number,
  hint: OutdoorHint | null,
): HereView | null {
  const m = areaMapAt(maps as AreaMap[], x, y);
  if (!m) return null;
  const local = { x: x - m.x, y: y - m.y };
  // 연결 구간 조각: 이웃 본 지도를 보이고, 조각이 붙은 가장자리에 점을 찍는다.
  const at = attach?.find((a) => a.id === m.id);
  if (at) return { mapId: at.map, dot: { x: at.x, y: at.y } };
  if (m.id.includes("-link")) {
    const base = m.id.replace(/-link.*$/, "");
    if (maps.some((q) => q.id === base)) return { mapId: base, dot: null };
  }
  if (m.indoor) {
    const out = outsideOf(maps, exits ?? [], m.id, hint);
    if (out) return { mapId: out.mapId, dot: out.cell };
  }
  return { mapId: m.id, dot: local };
}

/** 넘겨 본 구간에서 처음 고를 출구: 방금 온 쪽이 아닌 첫 출구(계속 앞으로 넘길 수 있게). 없으면 0. */
export function defaultExitIndex(list: readonly ViewExit[], cameFrom: string | null): number {
  const i = list.findIndex((e) => e.target !== cameFrom);
  return i < 0 ? 0 : i;
}

/** 선택 고리를 d(+1/-1)만큼 돌린다. */
export const stepIndex = (i: number, n: number, d: number): number => (n <= 0 ? 0 : (((i + d) % n) + n) % n);
