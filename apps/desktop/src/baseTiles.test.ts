import { describe, expect, it } from "vitest";
import { nearTiles, nextTile, tileOf } from "./baseTiles";

describe("바닥 그림 조각 받는 순서", () => {
  it("칸이 들어 있는 조각을 찾는다", () => {
    expect(tileOf(0, 0, 72)).toEqual([0, 0]);
    expect(tileOf(71, 72, 72)).toEqual([0, 1]);
    expect(tileOf(150, 300, 72)).toEqual([2, 4]);
  });
  it("처음에는 주인공 조각과 둘레 한 겹만 기다리고 지도 밖은 뺀다", () => {
    expect(nearTiles(10, 10, 72, 5, 14)).toEqual([[0, 0], [1, 0], [0, 1], [1, 1]]);
    expect(nearTiles(150, 300, 72, 5, 14)).toHaveLength(9);
    expect(nearTiles(4 * 72 + 5, 13 * 72 + 5, 72, 5, 14)).toEqual([[3, 12], [4, 12], [3, 13], [4, 13]]);
  });
  it("나머지는 지금 주인공에서 가까운 조각부터", () => {
    const pending: [number, number][] = [[4, 13], [0, 0], [2, 3], [3, 5]];
    expect(nextTile(pending, 150, 300, 72)).toEqual([2, 3]);
    expect(nextTile(pending, 0, 0, 72)).toEqual([0, 0]);
    expect(nextTile([], 0, 0, 72)).toBeNull();
  });
});
