import type { TownMapData, TownNode } from "./types";
import { PLAZA_TOWNMAP } from "./plaza.gen";
import { TC_TOWNMAP } from "./tc.gen";
import { YD_TOWNMAP } from "./yd.gen";

export type { TownMapData, TownNode } from "./types";

/** 지역별 도식 타운맵. 데이터가 없는 지역은 null(예전 축소 지도로 보인다). */
const MAPS: Record<string, TownMapData> = { plaza: PLAZA_TOWNMAP, tc: TC_TOWNMAP, yd: YD_TOWNMAP };
export const townMapOf = (region: string): TownMapData | null => MAPS[region] ?? null;

export type Dir = "up" | "down" | "left" | "right";

export const nodeCenter = (n: TownNode): { x: number; y: number } => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });

/**
 * 커서를 방향키로 옮긴다(원작처럼 칸 단위가 아니라 장소 단위로 건너뛴다).
 * 그 방향으로 있으면서 너무 비스듬하지 않은 장소 중 가장 가까운 곳. 없으면 그대로 있는다. 순수 함수.
 */
export function moveNode(nodes: readonly TownNode[], fromId: string, dir: Dir): string {
  const from = nodes.find((n) => n.id === fromId);
  if (!from) return nodes[0]?.id ?? fromId;
  const a = nodeCenter(from);
  let best: { id: string; score: number } | null = null;
  for (const n of nodes) {
    if (n.id === fromId) continue;
    const c = nodeCenter(n);
    const dx = c.x - a.x;
    const dy = c.y - a.y;
    const main = dir === "right" ? dx : dir === "left" ? -dx : dir === "down" ? dy : -dy;
    const side = Math.abs(dir === "left" || dir === "right" ? dy : dx);
    if (main <= 0 || side > main * 2) continue; // 반대쪽이거나 너무 비스듬하다
    const score = main + 1.5 * side;
    if (!best || score < best.score) best = { id: n.id, score };
  }
  return best?.id ?? fromId;
}

/** 지도 id(연결 구간 조각 `-link` 는 본 지도로 본다)가 속한 장소. 없으면 null. */
export function nodeForArea(data: TownMapData, areaId: string | null | undefined): TownNode | null {
  if (!areaId) return null;
  const base = areaId.replace(/-link.*$/, "");
  return data.nodes.find((n) => n.maps.includes(base)) ?? null;
}

/** 처음 커서가 놓일 장소: 내 위치 장소 → 공중날기 마을 → 첫 장소. */
export function defaultNode(data: TownMapData, hereId: string | null): string {
  if (hereId && data.nodes.some((n) => n.id === hereId)) return hereId;
  return data.nodes.find((n) => n.fly)?.id ?? data.nodes[0]!.id;
}
