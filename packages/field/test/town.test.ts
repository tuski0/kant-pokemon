import { describe, expect, it } from "vitest";
import { buildCollision, sampleTown } from "../src/town.js";
import { PALETTE, type ObjectDef } from "../src/palette.js";

describe("샘플 마을 충돌 지도", () => {
  const rows = buildCollision(sampleTown());
  const flat = rows.join("");
  it("크기와 문 5개", () => {
    expect(rows.length).toBe(24);
    expect(rows.every((r) => r.length === 38)).toBe(true);
    expect([...flat].filter((c) => c === "D").length).toBe(5);
  });
  it("문 바로 아래 칸은 걸을 수 있다", () => {
    const sc = sampleTown();
    for (const p of sc.objects) {
      const d = PALETTE[p.id];
      if (d.type !== "object") continue;
      const door = (d as ObjectDef).door;
      if (!door) continue;
      const below = rows[p.y + door.y + 1]![p.x + door.x]!;
      expect(".D".includes(below), `${p.id} 문 아래 '${below}'`).toBe(true);
    }
  });
  it("연못은 물, 풀숲은 g", () => {
    expect(rows[17]![5]).toBe("~");
    expect(rows[17]![25]).toBe("g");
    expect(rows[14]![20]).toBe(".");
  });
  it("건물 몸체는 막힘", () => {
    expect(rows[8]![9]).toBe("#"); // 센터 벽
  });
});
