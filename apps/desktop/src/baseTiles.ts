// 필드 바닥 그림 조각(world-base-<열>-<줄>.png)을 받는 순서(2026-12-08).
// 전부(70조각, 145MB) 받은 뒤에 그리면 필드가 한참 비어 있었다. 주인공 둘레 조각만 먼저 받아 바로 그리고 나머지는 가까운 것부터 뒤에서 받는다.

/** 칸 (x, y) 가 들어 있는 조각 [열, 줄] */
export function tileOf(x: number, y: number, size: number): [number, number] {
  return [Math.floor(x / size), Math.floor(y / size)];
}

/** 처음에 기다릴 조각: 주인공 조각과 그 둘레 한 겹(3x3, 지도 밖은 뺀다). 화면이 한 조각보다 훨씬 작아 이것으로 첫 화면이 덮인다. */
export function nearTiles(x: number, y: number, size: number, cols: number, rows: number): [number, number][] {
  const [cx, cy] = tileOf(x, y, size);
  const out: [number, number][] = [];
  for (let ty = cy - 1; ty <= cy + 1; ty++)
    for (let tx = cx - 1; tx <= cx + 1; tx++) if (tx >= 0 && ty >= 0 && tx < cols && ty < rows) out.push([tx, ty]);
  return out;
}

/** 아직 안 받은 조각 중 칸 (x, y) 에서 가장 가까운 것(조각 거리, 같으면 줄·열 순). 없으면 null. */
export function nextTile(pending: Iterable<[number, number]>, x: number, y: number, size: number): [number, number] | null {
  const [cx, cy] = tileOf(x, y, size);
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (const t of pending) {
    const d = Math.max(Math.abs(t[0] - cx), Math.abs(t[1] - cy)) * 1000 + Math.abs(t[0] - cx) + Math.abs(t[1] - cy);
    if (d < bestD) [best, bestD] = [t, d];
  }
  return best;
}
