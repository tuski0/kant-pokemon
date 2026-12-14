// 타운맵("지금 구간 한 장 + 출구")의 순수 계산: 지금 위치 → 보여 줄 구간과 점, 구간의 출구 목록·방향. 동굴 안이면 지금 층 지도(2026-12-14 사용자 결정, 이전에는 바깥 구간).
// 지도 연결(exits·attach)은 world.json 이 준다(packages/field/src/maplinks.ts).
import type { MapAttach, MapExit, Spot } from "@kant/field";
import { areaMapAt, type AreaMap } from "./worldAreas";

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

/** 지금 위치로 보여 줄 구간과 내 위치 점(구간 안 칸 좌표, 없으면 null). 동굴·지하층도 그 층 지도 자신. 지도 밖이면 null. */
export interface HereView {
  mapId: string;
  dot: { x: number; y: number } | null;
}

export function hereView(
  maps: readonly AreaMap[],
  _exits: readonly MapExit[] | undefined,
  attach: readonly MapAttach[] | undefined,
  x: number,
  y: number,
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
  return { mapId: m.id, dot: local };
}

/** 넘겨 본 구간에서 처음 고를 출구: 방금 온 쪽이 아닌 첫 출구(계속 앞으로 넘길 수 있게). 없으면 0. */
export function defaultExitIndex(list: readonly ViewExit[], cameFrom: string | null): number {
  const i = list.findIndex((e) => e.target !== cameFrom);
  return i < 0 ? 0 : i;
}

/** 선택 고리를 d(+1/-1)만큼 돌린다. */
export const stepIndex = (i: number, n: number, d: number): number => (n <= 0 ? 0 : (((i + d) % n) + n) % n);

const SIDE_VEC: Record<Side, [number, number]> = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
/** (dx,dy) 가 방향 dir 쪽인가(그 방향 성분이 양수이고 다른 축 성분 이상). */
const inDir = (dir: Side, dx: number, dy: number): boolean => {
  const [vx, vy] = SIDE_VEC[dir];
  const main = dx * vx + dy * vy;
  const perp = Math.abs(dx * vy) + Math.abs(dy * vx);
  return main > 0 && main >= perp;
};

/**
 * 방향키 한 번의 결과(2026-12-14 사용자 피드백: 방향키는 고르기만 하고 절대 지도를 넘기지 않는다, 넘기기는 A).
 * 출발점 = 지금 고른 출구 가운데(없으면 내 위치 점 from, 그것도 없으면 구간 가운데)에서 dir 쪽으로 가장 가까운 다른 출구:
 * 45° 안(그 방향 성분이 다른 축 이상)을 먼저, 없으면 그 쪽(성분 양수) 아무거나. 그 쪽에 없으면 null(그대로).
 * exits 는 넘겨 볼 수 있는 출구(다른 지역 이름표는 뺀 것)다.
 */
export function pickExit(exits: readonly ViewExit[], cur: ViewExit | null, from: { x: number; y: number } | null, dir: Side, w: number, h: number): ViewExit | null {
  const ox = cur ? cur.anchor.x + cur.anchor.w / 2 : from ? from.x + 0.5 : w / 2;
  const oy = cur ? cur.anchor.y + cur.anchor.h / 2 : from ? from.y + 0.5 : h / 2;
  const [vx, vy] = SIDE_VEC[dir];
  let best: { e: ViewExit; score: number } | null = null;
  let loose: { e: ViewExit; score: number } | null = null;
  for (const e of exits) {
    if (e === cur) continue;
    const dx = e.anchor.x + e.anchor.w / 2 - ox;
    const dy = e.anchor.y + e.anchor.h / 2 - oy;
    const main = dx * vx + dy * vy;
    if (main <= 0) continue;
    const score = main + 2 * (Math.abs(dx * vy) + Math.abs(dy * vx));
    if (inDir(dir, dx, dy)) {
      if (!best || score < best.score) best = { e, score };
    } else if (!loose || score < loose.score) loose = { e, score };
  }
  return (best ?? loose)?.e ?? null;
}

/** 지역 전체 보기에 넣을 구간: 같은 지역(region)의 바깥 지도. 동굴·실내(indoor)와 연결 조각(-link)은 뺀다. 지역이 없으면 빈 목록. */
export function regionMaps(maps: readonly AreaMap[], region: string | undefined): AreaMap[] {
  if (!region) return [];
  return maps.filter((m) => m.region === region && !m.indoor && !m.id.includes("-link"));
}

/** 구간들을 모두 감싸는 월드 칸 사각형. */
export function regionBounds(list: readonly AreaMap[]): { x: number; y: number; w: number; h: number } | null {
  if (list.length === 0) return null;
  const x = Math.min(...list.map((m) => m.x));
  const y = Math.min(...list.map((m) => m.y));
  const r = Math.max(...list.map((m) => m.x + m.w));
  const b = Math.max(...list.map((m) => m.y + m.h));
  return { x, y, w: r - x, h: b - y };
}

/** 지역 전체 보기에서 from 구간 기준 dir 쪽으로 가장 가까운 이웃 구간 id(중심 기준, 45° 안을 먼저, 없으면 그 쪽 아무거나). 없으면 null. */
export function neighborMap(list: readonly { id: string; x: number; y: number; w: number; h: number }[], fromId: string, dir: Side): string | null {
  const f = list.find((m) => m.id === fromId);
  if (!f) return null;
  const fx = f.x + f.w / 2;
  const fy = f.y + f.h / 2;
  const [vx, vy] = SIDE_VEC[dir];
  let best: { id: string; score: number } | null = null;
  let loose: { id: string; score: number } | null = null;
  for (const m of list) {
    if (m.id === f.id) continue;
    const dx = m.x + m.w / 2 - fx;
    const dy = m.y + m.h / 2 - fy;
    const main = dx * vx + dy * vy;
    if (main <= 0) continue;
    const score = main + 2 * (Math.abs(dx * vy) + Math.abs(dy * vx));
    if (inDir(dir, dx, dy)) {
      if (!best || score < best.score) best = { id: m.id, score };
    } else if (!loose || score < loose.score) loose = { id: m.id, score };
  }
  return (best ?? loose)?.id ?? null;
}

export interface MapEntry {
  id: string;
  /** 지역 이름("태초"·"연두"·"광장") */
  group: string;
  name: string;
  indoor: boolean;
}
const GROUP_ORDER = ["plaza", "tc", "yd"];
const GROUP_NAME: Record<string, string> = { plaza: "광장", tc: "태초", yd: "연두" };

/** "모든 지도" 목록(2026-12-14 사용자 결정): 바깥·동굴·지하층 가리지 않고 모든 지도. 연결 조각(-link)과 시험 지도(_)만 뺀다. 지역(광장·태초·연두) 순, 같은 지역은 바깥 먼저 동굴·지하층은 뒤(파일 순서 유지). */
export function allMapEntries(maps: readonly AreaMap[]): MapEntry[] {
  const rank = (r: string | undefined) => {
    const i = GROUP_ORDER.indexOf(r ?? "");
    return i < 0 ? GROUP_ORDER.length : i;
  };
  return maps
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => !m.id.includes("-link") && !m.id.startsWith("_"))
    .sort((a, b) => rank(a.m.region) - rank(b.m.region) || Number(!!a.m.indoor) - Number(!!b.m.indoor) || a.i - b.i)
    .map(({ m }) => ({ id: m.id, group: GROUP_NAME[m.region ?? ""] ?? m.region ?? "기타", name: shortName(m.name, m.id), indoor: !!m.indoor }));
}

/** 목록에서 한 번에 보일 줄 창: 고른 줄이 가운데 오게(끝에서는 붙여서) size 줄. [시작, 끝) */
export function listWindow(n: number, sel: number, size: number): [number, number] {
  if (n <= size) return [0, n];
  const start = Math.max(0, Math.min(n - size, sel - Math.floor(size / 2)));
  return [start, start + size];
}
