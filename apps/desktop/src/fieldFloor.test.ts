import { describe, expect, it } from "vitest";
import { isFloorObject, PALETTE, type ObjectDef } from "@kant/field";
import { splitFloor } from "./fieldFloor";

describe("바닥 장식 분류", () => {
  it("걸을 수 있는 물체(계단)는 바닥 층", () => {
    expect(isFloorObject(PALETTE.woodenSteps as ObjectDef)).toBe(true);
    expect(isFloorObject(PALETTE.forestSteps as ObjectDef)).toBe(true);
  });
  it("막히는 물체와 gate 는 바닥 층이 아니다", () => {
    expect(isFloorObject(PALETTE.bench as ObjectDef)).toBe(false);
    expect(isFloorObject(PALETTE.routeGateBack as ObjectDef)).toBe(false);
    expect(isFloorObject({ kind: "gate", collision: "walk" })).toBe(false);
  });
  it("나눈 뒤에도 줄 안 물체 순서가 유지된다", () => {
    const objs = [
      { id: "a", b: 2 }, { id: "s", b: 1, floor: true }, { id: "b", b: 2 }, { id: "c", b: 0 },
    ];
    const { rows, floor } = splitFloor(objs, 4);
    expect(floor.map((o) => o.id)).toEqual(["s"]);
    expect(rows[2]!.map((o) => o.id)).toEqual(["a", "b"]);
    expect(rows[1]).toEqual([]);
    expect(rows[0]!.map((o) => o.id)).toEqual(["c"]);
  });
});
