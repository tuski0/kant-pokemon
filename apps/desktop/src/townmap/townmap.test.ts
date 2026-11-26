import { describe, expect, it } from "vitest";
import { defaultNode, moveNode, nodeForArea, townMapOf, type Dir } from "./index";

const yd = townMapOf("yd")!;
const DIRS: Dir[] = ["up", "down", "left", "right"];

describe("도식 타운맵(연두)", () => {
  it("그림 크기와 장소 목록이 있고 id 가 겹치지 않는다", () => {
    expect(yd.png.startsWith("data:image/png;base64,")).toBe(true);
    expect(yd.w).toBe(240);
    expect(yd.h).toBe(168);
    expect(new Set(yd.nodes.map((n) => n.id)).size).toBe(yd.nodes.length);
    for (const n of yd.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.x + n.w).toBeLessThanOrEqual(yd.w);
      expect(n.y + n.h).toBeLessThanOrEqual(yd.h);
    }
  });
  it("공중날기 마을은 도라지시티 하나다", () => {
    expect(yd.nodes.filter((n) => n.fly).map((n) => n.name)).toEqual(["도라지시티"]);
  });
  it("방향키로 모든 장소를 돌아다닐 수 있다(갇힌 장소가 없다)", () => {
    const seen = new Set<string>([yd.nodes[0]!.id]);
    const queue = [yd.nodes[0]!.id];
    while (queue.length) {
      const id = queue.shift()!;
      for (const d of DIRS) {
        const next = moveNode(yd.nodes, id, d);
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    expect([...seen].sort()).toEqual(yd.nodes.map((n) => n.id).sort());
  });
  it("도라지시티에서 오른쪽은 31번도로, 아래쪽은 32번도로", () => {
    expect(moveNode(yd.nodes, "town", "right")).toBe("r31");
    expect(moveNode(yd.nodes, "town", "down")).toBe("r32");
  });
  it("갈 곳이 없는 방향이면 그대로 있다", () => {
    expect(moveNode(yd.nodes, "union", "down")).toBe("union");
  });
  it("지도 id 로 내 위치 장소를 찾는다(연결 구간 조각은 본 지도)", () => {
    expect(nodeForArea(yd, "jh-town")?.id).toBe("town");
    expect(nodeForArea(yd, "jh-2")?.id).toBe("r32");
    expect(nodeForArea(yd, "jh-2-link")?.id).toBe("r32");
    expect(nodeForArea(yd, "jh-5-top")?.id).toBe("silver");
    expect(nodeForArea(yd, "plaza")).toBeNull();
    expect(nodeForArea(yd, null)).toBeNull();
  });
  it("처음 커서: 내 위치 장소 → 공중날기 마을", () => {
    expect(defaultNode(yd, "alph")).toBe("alph");
    expect(defaultNode(yd, null)).toBe("town");
    expect(defaultNode(yd, "없는곳")).toBe("town");
  });
  it("태초·광장은 아직 도식 지도가 없다(예전 축소 지도로 보인다)", () => {
    expect(townMapOf("tc")).toBeNull();
    expect(townMapOf("plaza")).toBeNull();
  });
});
