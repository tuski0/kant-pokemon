import { describe, expect, it } from "vitest";
import { INTERIORS, interiorCollision, interiorKindOfDoor, npcInFront } from "./interiors";

describe("실내 지도", () => {
  it("모양이 맞고 spawn·매트·NPC 위치가 올바르다", () => {
    for (const def of Object.values(INTERIORS)) {
      expect(def.rows).toHaveLength(def.h);
      for (const r of def.rows) expect(r).toHaveLength(def.w);
      const col = interiorCollision(def);
      expect(col[def.spawn.y]![def.spawn.x]).toBe(".");
      expect(def.rows[def.spawn.y]![def.spawn.x]).not.toBe("m");
      expect(def.rows.some((r) => r.includes("m"))).toBe(true);
      for (const n of def.npcs) expect(col[n.y]![n.x]).toBe("#");
    }
  });
  it("출입 매트에서 spawn 까지 걸어갈 수 있다", () => {
    for (const def of Object.values(INTERIORS)) {
      const col = interiorCollision(def);
      const seen = new Set<string>();
      const q: [number, number][] = [[def.spawn.x, def.spawn.y]];
      while (q.length) {
        const [x, y] = q.pop()!;
        if (seen.has(`${x},${y}`) || col[y]?.[x] !== ".") continue;
        seen.add(`${x},${y}`);
        q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      const mats = def.rows.flatMap((r, y) => r.split("").flatMap((c, x) => (c === "m" ? [`${x},${y}`] : [])));
      for (const m of mats) expect(seen.has(m)).toBe(true);
    }
  });
  it("카운터 너머 NPC 에게도 말을 걸 수 있다", () => {
    const c = INTERIORS.center;
    expect(npcInFront(c, 4, 5, "up")?.opens).toBe("center");
    expect(npcInFront(INTERIORS.shop, 5, 5, "up")?.opens).toBe("shop");
    expect(npcInFront(c, 3, 5, "up")).toBeNull(); // 카운터 옆 빈 곳
    expect(npcInFront(c, 4, 5, "down")).toBeNull();
  });
  it("문 이름으로 실내를 정한다", () => {
    expect(interiorKindOfDoor("센터")).toBe("center");
    expect(interiorKindOfDoor("상점")).toBe("shop");
    expect(interiorKindOfDoor("연구소")).toBeNull();
  });
});
