// 타운맵용 지도 연결 정보: 지도마다 "이웃 구간으로 나가는 출구"를 계산한다(순수 함수). pnpm field:walk 가 world.json 의 exits·attach 로 내보낸다.
//   - 출구 = 끊김 없는 연결(connect)과 워프(warp). 건물 문(door)·준비 중 출구(exit)는 세지 않는다.
//   - 연결 구간 조각(id 에 `-link` 가 든 지도, 본 지도가 있을 때)은 이웃 본 지도의 일부로 본다: 조각 너머로 이어진 지도까지 건너가 센다.
//   - 같은 이웃으로 가는 출구는 하나로 묶고, 그 출구가 놓인 자리(spots)는 칸 범위 여러 개다.
import { connectionCells, type GridMap } from "./gridmap.js";

/** 지도 안 칸 범위(지도 왼쪽 위가 (0,0)) */
export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapExit {
  /** 이 출구가 있는 지도(본 지도 id) */
  map: string;
  /** 이웃 지도(본 지도 id) */
  target: string;
  /** 끊김 없는 연결이 하나라도 있으면 connect, 워프뿐이면 warp */
  kind: "connect" | "warp";
  spots: Spot[];
  /** 모든 출구 칸이 물인 직접 연결만 표기한다. */
  requirement?: "surf";
}

/** 연결 구간 조각이 서 있는 자리: 타운맵에서 조각 위에 서면 본 지도 map 의 (x,y) 칸 근처에 점을 찍는다. */
export interface MapAttach {
  id: string;
  map: string;
  x: number;
  y: number;
}

/** 본 지도 id: 연결 구간 조각(`-link…`)은 본 지도 id, 그 밖은 그대로. maps 에 본 지도가 없으면 자기 id. */
export function baseMapId(id: string, ids: ReadonlySet<string>): string {
  if (!id.includes("-link")) return id;
  const base = id.replace(/-link.*$/, "");
  return ids.has(base) ? base : id;
}

const touches = (a: Spot, b: Spot): boolean => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
const union = (a: Spot, b: Spot): Spot => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** 맞닿은(변이 닿는) 칸 범위를 하나로 합친다. 합친 순서는 입력 순서를 따른다. */
export function mergeSpots(spots: Spot[]): Spot[] {
  const out = spots.map((s) => ({ ...s }));
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < out.length && !changed; i++)
      for (let k = i + 1; k < out.length; k++)
        if (touches(out[i]!, out[k]!)) {
          out[i] = union(out[i]!, out[k]!);
          out.splice(k, 1);
          changed = true;
          break;
        }
  }
  return out;
}

const bbox = (cells: { x: number; y: number }[]): Spot => {
  const x = Math.min(...cells.map((c) => c.x));
  const y = Math.min(...cells.map((c) => c.y));
  return { x, y, w: Math.max(...cells.map((c) => c.x)) - x + 1, h: Math.max(...cells.map((c) => c.y)) - y + 1 };
};

export function computeLinks(
  maps: readonly GridMap[],
  isWater?: (mapId: string, point: { x: number; y: number }) => boolean,
): { exits: MapExit[]; attach: MapAttach[] } {
  const ids = new Set(maps.map((m) => m.id));
  const byId = new Map(maps.map((m) => [m.id, m]));
  const isFrag = (id: string) => baseMapId(id, ids) !== id;
  const baseOf = (id: string) => baseMapId(id, ids);
  const exits: MapExit[] = [];
  const attach = new Map<string, MapAttach>();

  /** 연결 조각 frag 에서 시작해 조각들만 지나 닿는 본 지도(origin 자신은 뺀다)와, 지나온 조각들. */
  const chain = (frag: string, origin: string): { terminals: string[]; frags: string[] } => {
    const seen = new Set<string>([frag]);
    const queue = [frag];
    const terminals: string[] = [];
    while (queue.length > 0) {
      const cur = byId.get(queue.shift()!)!;
      for (const next of [...cur.connects.map((c) => c.target), ...cur.warps.map((w) => w.target)]) {
        if (!ids.has(next)) continue;
        if (isFrag(next)) {
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        } else if (next !== origin && !terminals.includes(next)) terminals.push(next);
      }
    }
    return { terminals, frags: [...seen] };
  };

  for (const m of maps) {
    if (isFrag(m.id)) continue;
    const W = m.rows[0]?.length ?? 0;
    const H = m.rows.length;
    const found = new Map<string, { kind: "connect" | "warp"; spots: Spot[]; waterOnly: boolean }>();
    const add = (target: string, kind: "connect" | "warp", spot: Spot, waterOnly = false) => {
      const e = found.get(target) ?? { kind, spots: [], waterOnly };
      if (kind === "connect") e.kind = "connect";
      e.waterOnly &&= waterOnly;
      e.spots.push(spot);
      found.set(target, e);
    };
    for (const c of m.connects) {
      if (!ids.has(c.target)) continue;
      const cells = connectionCells(c, W, H);
      const spot = bbox(cells);
      if (!isFrag(c.target)) {
        const waterOnly = m.surf && !!isWater && cells.length > 0 && cells.every((cell) => isWater(m.id, cell));
        if (c.target !== m.id) add(c.target, "connect", spot, waterOnly);
        continue;
      }
      const { terminals, frags } = chain(c.target, m.id);
      for (const t of terminals) add(t, "connect", spot);
      const mid = { x: spot.x + Math.floor((spot.w - 1) / 2), y: spot.y + Math.floor((spot.h - 1) / 2) };
      for (const f of frags) {
        const cur = attach.get(f);
        // 조각은 자기 본 지도(이름이 같은 지도) 쪽 자리를 우선한다.
        if (!cur || (cur.map !== baseOf(f) && baseOf(f) === m.id)) attach.set(f, { id: f, map: m.id, ...mid });
      }
    }
    for (const w of m.warps) {
      if (!ids.has(w.target)) continue;
      const t = baseOf(w.target);
      if (t !== m.id) add(t, "warp", { x: w.x, y: w.y, w: 1, h: 1 });
    }
    for (const [target, e] of found) {
      exits.push({
        map: m.id, target, kind: e.kind, spots: mergeSpots(e.spots),
        ...(e.waterOnly ? { requirement: "surf" as const } : {}),
      });
    }
  }
  return { exits, attach: [...attach.values()].sort((a, b) => a.id.localeCompare(b.id)) };
}
