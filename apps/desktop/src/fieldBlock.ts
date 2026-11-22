// 플레이어끼리 길을 막는다: 다른 플레이어가 서 있는(또는 걸어서 도착할) 칸으로는 들어갈 수 없다.
// 걷기 규칙(advance/stepOnGrid)은 충돌 지도 문자만 보므로, 상대가 있는 칸을 벽('#')으로 바꾼 사본을 넘겨서 막는다.
// 좌표는 모두 월드 칸 좌표라 다른 지도에 있는 플레이어와 헷갈리지 않는다.
// 내가 서 있는 칸(이동 중이면 도착 칸 포함)은 막지 않는다: 같은 칸에 겹쳤어도 어느 방향으로든 빠져나갈 수 있다.
import type { OtherWalker } from "@kant/field";

export type Cell = { x: number; y: number };

/** 상대가 차지한 칸: 서 있으면 그 칸, 걷는 중이면 도착할 칸. */
export function occupiedCells(others: Iterable<Pick<OtherWalker, "toX" | "toY">>): Cell[] {
  const out: Cell[] = [];
  for (const o of others) out.push({ x: o.toX, y: o.toY });
  return out;
}

/** 막을 칸 전체: 다른 플레이어 칸 + 아이템볼 칸(볼은 지나갈 수 없고 바라보고 줍는다) + 서 있는 풀베기 나무 칸. */
export function blockedCells(others: Iterable<Pick<OtherWalker, "toX" | "toY">>, balls: Iterable<Cell>, trees: Iterable<Cell> = []): Cell[] {
  const out = occupiedCells(others);
  for (const b of balls) out.push({ x: b.x, y: b.y });
  for (const t of trees) out.push({ x: t.x, y: t.y });
  return out;
}

/** 상대 칸을 벽으로 바꾼 충돌 지도 사본(원본은 그대로). `mine` 에 든 칸은 막지 않는다. 바뀐 줄만 새로 만든다. */
export function blockOccupied(collision: string[], occupied: Cell[], mine: Cell[]): string[] {
  let out = collision;
  for (const c of occupied) {
    if (mine.some((m) => m.x === c.x && m.y === c.y)) continue;
    const row = out[c.y];
    if (row === undefined || c.x < 0 || c.x >= row.length) continue;
    if (out === collision) out = collision.slice();
    out[c.y] = row.slice(0, c.x) + "#" + row.slice(c.x + 1);
  }
  return out;
}
