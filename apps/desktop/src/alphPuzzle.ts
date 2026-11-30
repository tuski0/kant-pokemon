// 알프의 유적 슬라이드 퍼즐 규칙(원작 HGSS 방식). 화면(AlphPuzzleScreen.tsx)과 따로 두어 테스트한다.
// - 판은 6x6칸. 가운데 4x4(x·y 1~4)가 그림 자리이고, 모서리 4칸은 쓸 수 없다.
// - 조각 16개(0~15, 왼쪽 위부터 가로로)는 처음에 테두리 칸(모서리 제외 = 정확히 16칸)에 흩어져 있다.
// - A: 커서 칸의 조각을 집는다 / 들고 있으면 빈 칸에 내려놓는다(조각이 있는 칸·모서리에는 못 놓는다).
// - B: 들고 있으면 집었던 칸에 되돌린다. 들고 있지 않으면 그만둔다(화면이 처리).
// - 16조각이 모두 제자리에 있으면 완성.

export const SIZE = 6;
export type Cell = number | null;
export interface PuzzleState {
  /** 칸마다 조각 번호(없으면 null). 길이 36, 인덱스 = y*6 + x */
  board: Cell[];
  cursor: { x: number; y: number };
  /** 들고 있는 조각과 집었던 칸 */
  held: { piece: number; from: number } | null;
}

export const isCorner = (x: number, y: number): boolean => (x === 0 || x === SIZE - 1) && (y === 0 || y === SIZE - 1);
const idx = (x: number, y: number): number => y * SIZE + x;

/** 조각의 제자리 칸 */
export const homeOf = (piece: number): { x: number; y: number } => ({ x: 1 + (piece % 4), y: 1 + Math.floor(piece / 4) });

/** 테두리 칸(모서리 제외) 16개: 위 줄 → 오른쪽 → 아래 줄 → 왼쪽 순서 */
export function borderCells(): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let x = 1; x <= 4; x++) out.push({ x, y: 0 });
  for (let y = 1; y <= 4; y++) out.push({ x: 5, y });
  for (let x = 4; x >= 1; x--) out.push({ x, y: 5 });
  for (let y = 4; y >= 1; y--) out.push({ x: 0, y });
  return out;
}

/** 새 판: 조각 16개를 테두리 칸에 섞어 둔다. rand(n) 은 0..n-1 정수. */
export function newPuzzle(rand: (n: number) => number = (n) => Math.floor(Math.random() * n)): PuzzleState {
  const pieces = Array.from({ length: 16 }, (_, i) => i);
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [pieces[i], pieces[j]] = [pieces[j]!, pieces[i]!];
  }
  const board: Cell[] = Array(SIZE * SIZE).fill(null);
  borderCells().forEach((c, i) => (board[idx(c.x, c.y)] = pieces[i]!));
  return { board, cursor: { x: 1, y: 0 }, held: null };
}

export function pieceAt(s: PuzzleState, x: number, y: number): Cell {
  return s.board[idx(x, y)] ?? null;
}

/** 커서 이동(판 밖·모서리로는 가지 않는다: 모서리 쪽이면 한 칸 더 건너뛰지 않고 멈춘다) */
export function moveCursor(s: PuzzleState, dx: number, dy: number): PuzzleState {
  const x = s.cursor.x + dx;
  const y = s.cursor.y + dy;
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || isCorner(x, y)) return s;
  return { ...s, cursor: { x, y } };
}

/** A 키. 바뀐 것이 없으면 같은 객체를 돌려준다(효과음 구분용). */
export function pressA(s: PuzzleState): PuzzleState {
  const { x, y } = s.cursor;
  const i = idx(x, y);
  const here = s.board[i] ?? null;
  if (!s.held) {
    if (here === null) return s;
    const board = s.board.slice();
    board[i] = null;
    return { ...s, board, held: { piece: here, from: i } };
  }
  if (here !== null || isCorner(x, y)) return s;
  const board = s.board.slice();
  board[i] = s.held.piece;
  return { ...s, board, held: null };
}

/** B 키로 들고 있던 조각을 집었던 칸에 되돌린다. 들고 있지 않으면 그대로. */
export function cancelHeld(s: PuzzleState): PuzzleState {
  if (!s.held) return s;
  const board = s.board.slice();
  board[s.held.from] = s.held.piece;
  return { ...s, board, held: null };
}

export function isSolved(s: PuzzleState): boolean {
  if (s.held) return false;
  for (let p = 0; p < 16; p++) {
    const h = homeOf(p);
    if (s.board[idx(h.x, h.y)] !== p) return false;
  }
  return true;
}
