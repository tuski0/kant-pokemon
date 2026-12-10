/**
 * 암벽오르기: 암벽 줄(직사각형 여럿이 닿아 이어진 계단 모양 포함)의 양 끝 계산. Node 모듈을 쓰지 않는다(앱도 가져다 쓴다).
 * 좌표는 지도든 월드든 같은 좌표계의 칸이면 된다.
 */
export interface RockClimbRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export type ClimbDir = "up" | "down" | "left" | "right";

/** 서로 닿는(변·모서리) 직사각형끼리 한 암벽 줄로 묶는다. 계단처럼 이어진 대각선 암벽도 한 줄이 된다. */
export function rockClimbLines(rects: readonly RockClimbRect[]): RockClimbRect[][] {
  const parent = rects.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i]!;
      const b = rects[j]!;
      if (a.x0 <= b.x1 + 1 && b.x0 <= a.x1 + 1 && a.y0 <= b.y1 + 1 && b.y0 <= a.y1 + 1) parent[find(i)] = find(j);
    }
  const groups = new Map<number, RockClimbRect[]>();
  rects.forEach((r, i) => {
    const g = groups.get(find(i)) ?? [];
    groups.set(find(i), g);
    g.push(r);
  });
  return [...groups.values()];
}

const inRect = (r: RockClimbRect, x: number, y: number): boolean => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

/**
 * 한 암벽 줄의 위쪽 끝·아래쪽 끝 걸을 수 있는 칸 후보. 위 끝은 가장 위 직사각형 바로 위 줄, 아래 끝은 가장 아래 직사각형 바로 아래 줄이다.
 * 후보가 없으면(둘레가 모두 막힘) 빈 배열.
 */
export function rockClimbEnds(line: readonly RockClimbRect[], walkable: (x: number, y: number) => boolean): { top: { x: number; y: number }[]; bottom: { x: number; y: number }[] } {
  const ymin = Math.min(...line.map((r) => r.y0));
  const ymax = Math.max(...line.map((r) => r.y1));
  const top: { x: number; y: number }[] = [];
  const bottom: { x: number; y: number }[] = [];
  for (const r of line) {
    for (let x = r.x0; x <= r.x1; x++) {
      if (r.y0 === ymin && walkable(x, ymin - 1)) top.push({ x, y: ymin - 1 });
      if (r.y1 === ymax && walkable(x, ymax + 1)) bottom.push({ x, y: ymax + 1 });
    }
  }
  return { top, bottom };
}

/** 줄 둘레(암벽 칸과 위·아래·옆으로 닿는)의 걸을 수 있는 칸. */
export function rockClimbRing(line: readonly RockClimbRect[], walkable: (x: number, y: number) => boolean): { x: number; y: number }[] {
  const seen = new Set<string>();
  const out: { x: number; y: number }[] = [];
  for (const f of line)
    for (let y = f.y0 - 1; y <= f.y1 + 1; y++)
      for (let x = f.x0 - 1; x <= f.x1 + 1; x++) {
        if (inRect(f, x, y) || !((x >= f.x0 && x <= f.x1) || (y >= f.y0 && y <= f.y1)) || !walkable(x, y)) continue;
        if (line.some((r) => inRect(r, x, y)) || seen.has(`${x},${y}`)) continue;
        seen.add(`${x},${y}`);
        out.push({ x, y });
      }
  return out;
}

const DELTA: Record<ClimbDir, { dx: number; dy: number }> = { up: { dx: 0, dy: -1 }, down: { dx: 0, dy: 1 }, left: { dx: -1, dy: 0 }, right: { dx: 1, dy: 0 } };

/**
 * 암벽 앞에서 A 를 눌렀을 때의 이동. 서 있는 칸 바로 앞이 암벽 칸이면, 줄의 위쪽 절반에서는 아래쪽 끝으로, 아래쪽 절반에서는 위쪽 끝으로 간다.
 * 도착 칸은 서 있는 칸에서 가장 가까운(같은 x 우선) 끝 칸이다. 암벽 앞이 아니거나 끝 칸이 막혀 있으면 null.
 */
export function rockClimbMove(
  rects: readonly RockClimbRect[] | undefined,
  walkable: (x: number, y: number) => boolean,
  me: { x: number; y: number; facing: ClimbDir },
): { kind: "up" | "down"; toX: number; toY: number; dir: "up" | "down" } | null {
  if (!rects || rects.length === 0) return null;
  const fx = me.x + DELTA[me.facing].dx;
  const fy = me.y + DELTA[me.facing].dy;
  for (const line of rockClimbLines(rects)) {
    if (!line.some((r) => inRect(r, fx, fy))) continue;
    const ymin = Math.min(...line.map((r) => r.y0));
    const ymax = Math.max(...line.map((r) => r.y1));
    const goDown = me.y <= (ymin + ymax) / 2; // 위쪽 절반에 서 있으면 아래로 내려간다
    const ends = rockClimbEnds(line, walkable);
    let to: { x: number; y: number } | undefined;
    let dir: "up" | "down" = goDown ? "down" : "up";
    if (ends.top.length > 0 && ends.bottom.length > 0) {
      // 위·아래 끝이 모두 열려 있다: 서 있는 칸과 같은 x 에 가까운 반대쪽 끝 칸
      to = [...(goDown ? ends.bottom : ends.top)].sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x) || a.x - b.x)[0];
    } else {
      // 끝 칸이 한쪽(또는 양쪽) 막힌 비스듬한 암벽이나 가로 암벽: 둘레에서 서 있는 칸과 가장 먼 칸(반대편 끝)으로 간다
      const ring = rockClimbRing(line, walkable).filter((c) => !(c.x === me.x && c.y === me.y));
      const dist = (c: { x: number; y: number }) => Math.abs(c.x - me.x) + Math.abs(c.y - me.y);
      to = ring.sort((a, b) => dist(b) - dist(a) || Math.abs(a.x - me.x) - Math.abs(b.x - me.x) || a.y - b.y)[0];
      if (to && dist(to) < 2) to = undefined;
      if (to) dir = to.y > me.y ? "down" : to.y < me.y ? "up" : goDown ? "down" : "up";
    }
    if (!to) return null;
    return { kind: dir, toX: to.x, toY: to.y, dir };
  }
  return null;
}
