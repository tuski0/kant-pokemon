import { describe, expect, it } from "vitest";
import { SIZE, borderCells, cancelHeld, homeOf, isCorner, isSolved, moveCursor, newPuzzle, pieceAt, pressA, type PuzzleState } from "./alphPuzzle";

/** 모든 조각을 제자리로 옮긴다(커서 이동 + A 두 번) */
function solve(s: PuzzleState): PuzzleState {
  const goto = (st: PuzzleState, x: number, y: number) => {
    let t = st;
    for (let guard = 0; t.cursor.x !== x || t.cursor.y !== y; guard++) {
      if (guard > 40) throw new Error(`커서가 (${x},${y}) 에 못 간다`); // 무한 반복 방지
      const dx = Math.sign(x - t.cursor.x);
      const dy = dx === 0 ? Math.sign(y - t.cursor.y) : 0;
      const n = moveCursor(t, dx, dy);
      // 모서리에 막히면 다른 축으로 먼저 간다
      t = n === t ? moveCursor(t, 0, Math.sign(y - t.cursor.y) || 1) : n;
    }
    return t;
  };
  let t = s;
  for (let p = 0; p < 16; p++) {
    const from = t.board.indexOf(p);
    t = goto(t, from % SIZE, Math.floor(from / SIZE));
    t = pressA(t);
    const h = homeOf(p);
    t = goto(t, h.x, h.y);
    t = pressA(t);
  }
  return t;
}

describe("알프 슬라이드 퍼즐", () => {
  it("새 판: 조각 16개가 모서리 아닌 테두리 칸에 하나씩, 가운데는 비어 있다", () => {
    const s = newPuzzle(() => 0);
    expect(borderCells()).toHaveLength(16);
    for (const c of borderCells()) expect(pieceAt(s, c.x, c.y)).not.toBeNull();
    for (let y = 1; y <= 4; y++) for (let x = 1; x <= 4; x++) expect(pieceAt(s, x, y)).toBeNull();
    expect([...s.board].filter((c) => c !== null).sort((a, b) => a! - b!)).toEqual(Array.from({ length: 16 }, (_, i) => i));
    expect(isSolved(s)).toBe(false);
  });
  it("커서는 판 밖과 모서리로 가지 않는다", () => {
    const s = newPuzzle(() => 0); // 커서 (1,0)
    expect(moveCursor(s, -1, 0)).toBe(s); // (0,0) 모서리
    expect(moveCursor(s, 0, -1)).toBe(s); // 판 밖
    expect(moveCursor(s, 0, 1).cursor).toEqual({ x: 1, y: 1 });
    expect(isCorner(5, 5)).toBe(true);
  });
  it("집기·내려놓기: 빈 칸에만 놓고, B 는 집었던 칸으로 되돌린다", () => {
    let s = newPuzzle(() => 0);
    const first = pieceAt(s, 1, 0);
    s = pressA(s);
    expect(s.held?.piece).toBe(first);
    expect(pieceAt(s, 1, 0)).toBeNull();
    const onPiece = moveCursor(s, 1, 0); // (2,0) 에는 다른 조각
    expect(pressA(onPiece)).toBe(onPiece);
    const back = cancelHeld(onPiece);
    expect(back.held).toBeNull();
    expect(pieceAt(back, 1, 0)).toBe(first);
    s = pressA(moveCursor(s, 0, 1)); // (1,1) 빈 칸에 놓기
    expect(pieceAt(s, 1, 1)).toBe(first);
    expect(s.held).toBeNull();
  });
  it("16조각을 모두 제자리에 두면 완성", () => {
    const seeds = [0, 1, 2, 5];
    for (const k of seeds) {
      let n = k;
      const s = solve(newPuzzle((m) => (n = (n * 7 + 3) % 97) % m));
      expect(isSolved(s)).toBe(true);
      for (const c of borderCells()) expect(pieceAt(s, c.x, c.y)).toBeNull();
    }
  });
});
