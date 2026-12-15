import { describe, expect, it } from "vitest";
import { initialWalk, STEP_MS, TURN_MS } from "@kant/field";
import { INTERIORS, interiorCollision } from "@kant/shared";
import { advanceInterior } from "./interiorWalk";

describe("실내 한 칸 도착 처리", () => {
  it("계속 걸어도 옆 칸으로 넘어가기 전에 라디오타워 계단에서 멈춘다", () => {
    const room = INTERIORS.radioTower2;
    const collision = interiorCollision(room);
    let frame = { next: initialWalk(10, 5, "down"), last: 0 };
    for (const now of [80, 160, 240]) frame = advanceInterior(frame.next, collision, "down", frame.last, now);
    expect(frame.next).toMatchObject({ x: 10, y: 6, move: null });
    expect(room.links?.find((l) => l.x === frame.next.x && l.y === frame.next.y)?.to).toBe("radioTower1");
    expect(frame.last).toBe(STEP_MS.walk);
  });

  it("알프 사다리는 가로로 지나갈 때도 도착을 확인하고 벽 앞에서 방향만 바꾼다", () => {
    const room = INTERIORS.alphEntrance;
    const collision = interiorCollision(room);
    let frame = { next: initialWalk(5, 7, "up"), last: 0 };
    for (const now of [70, 140, 210, 280, 350]) frame = advanceInterior(frame.next, collision, "right", frame.last, now);
    expect(frame.next).toMatchObject({ x: 6, y: 7, move: null, facing: "right" });
    expect(room.rows[frame.next.y]![frame.next.x]).toBe("D");
    expect(frame.last).toBe(TURN_MS + STEP_MS.walk);
    const from = initialWalk(8, 6, "right");
    expect(advanceInterior(from, collision, "right", 0, 50).next).toMatchObject({ x: 8, y: 6, move: null });
  });
});
