import { describe, expect, it } from "vitest";
import { followOther, canFollow, cellBehind, dirBetween, followCell, followReaction, followRect, followStep, lostOwner, placeFollower, FOLLOW_REACTIONS } from "./follower";

describe("데리고 걷기", () => {
  it("1~4세대(#1~493)만 따라온다, 5세대·없음은 안 따라온다", () => {
    expect(canFollow(1)).toBe(true);
    expect(canFollow(493)).toBe(true);
    expect(canFollow(494)).toBe(false);
    expect(canFollow(649)).toBe(false);
    expect(canFollow(0)).toBe(false);
    expect(canFollow(null)).toBe(false);
  });

  it("뒤 칸은 보는 방향의 반대쪽", () => {
    expect(cellBehind(10, 10, "down")).toEqual({ x: 10, y: 9 });
    expect(cellBehind(10, 10, "up")).toEqual({ x: 10, y: 11 });
    expect(cellBehind(10, 10, "left")).toEqual({ x: 11, y: 10 });
    expect(cellBehind(10, 10, "right")).toEqual({ x: 9, y: 10 });
  });

  it("뒤 칸이 막혀 있으면 주인 칸에 겹쳐 선다", () => {
    const f = placeFollower(5, 5, "down", 0, (x, y) => !(x === 5 && y === 4));
    expect([f.toX, f.toY]).toEqual([5, 5]);
    const g = placeFollower(5, 5, "down", 0);
    expect([g.toX, g.toY]).toEqual([5, 4]);
    expect(g.ms).toBe(0);
  });

  it("주인이 걸음을 시작하면 주인이 있던 칸으로 같은 시간 동안 걸어간다(방향은 그쪽)", () => {
    const f0 = placeFollower(5, 5, "right", 0); // 포켓몬 (4,5), 주인 (5,5)
    const f1 = followStep(f0, { x: 5, y: 5 }, 223, 1000);
    expect([f1.fromX, f1.fromY, f1.toX, f1.toY]).toEqual([4, 5, 5, 5]);
    expect(f1.dir).toBe("right");
    expect(f1.ms).toBe(223);
    expect(f1.t0).toBe(1000);
    // 한 칸 걷기가 끝난 뒤(주인은 (6,5) 에 있다) 다시 한 칸 따라간다
    const f2 = followStep(f1, { x: 6, y: 5 }, 223, 1300);
    expect([f2.toX, f2.toY]).toEqual([6, 5]);
    expect(f2.fromX).toBeCloseTo(5);
  });

  it("방향을 꺾으면 꺾은 쪽을 본다(모서리를 같이 돈다)", () => {
    const f0 = placeFollower(5, 5, "right", 0);
    const f1 = followStep(f0, { x: 5, y: 5 }, 100, 0);
    const f2 = followStep(f1, { x: 5, y: 4 }, 100, 500); // 주인이 위로 꺾었다
    expect(f2.dir).toBe("up");
  });

  it("이미 그 칸에 있으면 움직이지 않는다", () => {
    const f0 = placeFollower(5, 5, "down", 0);
    expect(followStep(f0, { x: 5, y: 4 }, 223, 10)).toBe(f0);
  });

  it("주인과 한 칸 넘게 떨어지면 길을 잃은 것(워프 등)", () => {
    const f0 = placeFollower(5, 5, "down", 0);
    expect(lostOwner(f0, 5, 5)).toBe(false);
    expect(lostOwner(f0, 5, 6)).toBe(true); // 두 칸 떨어짐
    expect(lostOwner(f0, 40, 60)).toBe(true);
  });

  it("그릴 칸: 방향별 열, 걷는 앞 절반은 걸음 자세(줄 1)", () => {
    let f = placeFollower(5, 5, "up", 0);
    expect(followCell(f, 0)).toMatchObject({ col: 1, row: 0 });
    f = followStep(f, { x: 5, y: 5 }, 200, 100);
    expect(followCell(f, 120)).toMatchObject({ col: 1, row: 1 });
    expect(followCell(f, 250)).toMatchObject({ col: 1, row: 0 });
    expect(followCell(placeFollower(5, 5, "left", 0), 0).col).toBe(2);
    expect(followCell(placeFollower(5, 5, "right", 0), 0).col).toBe(3);
    expect(followCell(placeFollower(5, 5, "down", 0), 0).col).toBe(0);
  });

  it("그림 크기는 칸의 1.5배(큰 포켓몬 64칸은 96), 발이 칸 아래에 닿는다", () => {
    expect(followRect(2, 3, 24, 32)).toMatchObject({ size: 48 });
    expect(followRect(2, 3, 24, 64).size).toBe(96);
    const r = followRect(2, 3, 24, 32);
    expect(r.dx + r.size / 2).toBeCloseTo(2.5 * 24);
    expect(r.dy + r.size * 0.94).toBeCloseTo(4 * 24);
  });

  it("dirBetween", () => {
    expect(dirBetween(0, 0, 0, 0, "left")).toBe("left");
    expect(dirBetween(0, 0, 3, 1, "up")).toBe("right");
    expect(dirBetween(0, 0, -1, 2, "up")).toBe("down");
  });

  it("반응 문장: 이름이 들어가고 조사가 맞다, 난수 끝값도 안전", () => {
    expect(FOLLOW_REACTIONS.length).toBeGreaterThanOrEqual(3);
    expect(followReaction("피카츄", 0)).toContain("피카츄는");
    expect(followReaction("이상해씨", 0.999)).toContain("이상해씨는");
    expect(followReaction("꼬렛", 0.5)).toContain("꼬렛은");
    expect(followReaction("꼬렛", 1)).toBeTruthy();
  });

  it("다른 플레이어: 처음 보이면 뒤 칸, 걸음이 시작되면 그 사람이 있던 칸으로 따라간다", () => {
    const first = followOther(undefined, undefined, { x: 10, y: 10, dir: "down", mode: "walk", ms: 0 }, 0, 100);
    expect([first.toX, first.toY]).toEqual([10, 9]);
    const step = followOther(first, { toX: 10, toY: 10, mode: "walk" }, { x: 10, y: 11, dir: "down", mode: "walk", ms: 223 }, 280, 200);
    expect([step.toX, step.toY, step.ms]).toEqual([10, 10, 280]);
    // 멈춤 알림(ms=0)은 그대로
    expect(followOther(step, { toX: 10, toY: 11, mode: "walk" }, { x: 10, y: 11, dir: "down", mode: "walk", ms: 0 }, 0, 500)).toBe(step);
  });

  it("다른 플레이어: 자전거·파도타기 중엔 뒤 칸에 다시 세우고, 멀리 순간이동해도 다시 세운다", () => {
    const f = followOther(undefined, undefined, { x: 10, y: 10, dir: "down", mode: "walk", ms: 0 }, 0, 0);
    const onBike = followOther(f, { toX: 10, toY: 10, mode: "walk" }, { x: 10, y: 11, dir: "down", mode: "bike", ms: 67 }, 80, 10);
    expect([onBike.toX, onBike.toY, onBike.ms]).toEqual([10, 10, 0]);
    const off = followOther(onBike, { toX: 10, toY: 11, mode: "bike" }, { x: 10, y: 12, dir: "down", mode: "walk", ms: 223 }, 280, 20);
    expect([off.toX, off.toY, off.ms]).toEqual([10, 11, 0]); // 내린 직후 새 뒤 칸
    const warped = followOther(f, { toX: 10, toY: 10, mode: "walk" }, { x: 90, y: 40, dir: "up", mode: "walk", ms: 0 }, 0, 30);
    expect([warped.toX, warped.toY]).toEqual([90, 41]);
  });
});
