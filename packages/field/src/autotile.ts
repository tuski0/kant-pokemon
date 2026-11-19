// RPG Maker XP 오토타일(96x128 = 16px 조각 6열 x 8줄, 칸 32px 기준)에서
// 이웃 칸을 보고 모서리 조각 4개를 고르는 순수 함수.
//
// 조각 번호는 1~48(왼쪽 위부터 가로로). 조각 (번호-1) -> 열 = (n-1)%6, 줄 = floor((n-1)/6).
// 이미지는 2x2 조각 덩어리 3x4개다. 줄 1~3의 3x3 덩어리가 9조각 모양이고
// (왼쪽 위 모서리 13, 위쪽 15, 오른쪽 위 17 / 왼쪽 25, 가운데 27, 오른쪽 29 / 왼쪽 아래 37, 아래 39, 오른쪽 아래 41),
// 5/6/11/12는 안쪽 모서리(대각선만 비어 있을 때) 조각이다. 첫 줄의 1~4번대는 쓰지 않는다.

/** 같은 종류의 칸이 이웃에 있는지. true = 이웃도 같은 땅. */
export interface Neighbors {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  upLeft: boolean;
  upRight: boolean;
  downLeft: boolean;
  downRight: boolean;
}

export type Quarters = [tl: number, tr: number, bl: number, br: number];

/** same(dx, dy): 기준 칸에서 (dx, dy)만큼 떨어진 칸이 같은 땅이면 true. */
export function neighborsFrom(same: (dx: number, dy: number) => boolean): Neighbors {
  return {
    up: same(0, -1),
    down: same(0, 1),
    left: same(-1, 0),
    right: same(1, 0),
    upLeft: same(-1, -1),
    upRight: same(1, -1),
    downLeft: same(-1, 1),
    downRight: same(1, 1),
  };
}

function corner(v: boolean, h: boolean, diag: boolean, both: number, vOnly: number, hOnly: number, inner: number, full: number): number {
  // v: 세로 이웃이 같은 땅, h: 가로 이웃이 같은 땅
  if (!v && !h) return both;
  if (!v) return vOnly; // 세로 이웃이 없다 = 위/아래 가장자리
  if (!h) return hOnly;
  return diag ? full : inner;
}

/** 칸 하나를 그릴 조각 4개(왼쪽 위, 오른쪽 위, 왼쪽 아래, 오른쪽 아래)의 번호. */
export function autotileQuarters(n: Neighbors): Quarters {
  return [
    corner(n.up, n.left, n.upLeft, 13, 15, 25, 5, 27),
    corner(n.up, n.right, n.upRight, 18, 16, 30, 6, 28),
    corner(n.down, n.left, n.downLeft, 43, 45, 31, 11, 33),
    corner(n.down, n.right, n.downRight, 48, 46, 36, 12, 34),
  ];
}

/** 조각 번호의 원본 위치(조각 단위 열·줄). */
export function quarterCell(q: number): { col: number; row: number } {
  return { col: (q - 1) % 6, row: Math.floor((q - 1) / 6) };
}
