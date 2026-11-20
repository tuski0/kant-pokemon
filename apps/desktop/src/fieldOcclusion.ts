/** 통과형 건물의 지붕 아래에서는 플레이어가 보이도록 해당 건물만 반투명하게 그린다. */
export type OccludingPlacement = {
  x: number; y: number;
  passage?: { x: number; y: number; w: number; h: number };
};
export function objectOpacity(object: OccludingPlacement, playerX: number, playerY: number): number {
  const p = object.passage;
  if (!p) return 1;
  const x = playerX - object.x;
  const y = playerY - object.y;
  return x >= p.x - 0.5 && x < p.x + p.w - 0.5 && y >= p.y - 0.5 && y < p.y + p.h - 0.5 ? 0.35 : 1;
}
