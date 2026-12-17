import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REGION_ART, artDot, placeMaps, regionArtOf } from "./regionArt";
import { neighborMap, shortName } from "../townView";

// 실제 지도 파일에서 tc·yd 의 바깥 구간(실내·연결 조각 제외)을 읽는다.
const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../../../../packages/field/maps");
const outdoor: { id: string; name: string; region: string }[] = [];
for (const f of readdirSync(mapsDir).filter((n) => n.endsWith(".map"))) {
  const t = readFileSync(join(mapsDir, f), "utf8");
  const g = (k: string) => new RegExp(`^${k}: (.*)$`, "m").exec(t)?.[1]?.trim();
  const region = g("region");
  if ((region !== "tc" && region !== "yd") || /^indoor:/m.test(t) || f.includes("-link")) continue;
  outdoor.push({ id: g("id")!, name: g("name") ?? f, region });
}

describe("지역 지도 그림 자리표", () => {
  it("연두·태초의 바깥 구간이 모두 그림 위에 놓인다", () => {
    expect(outdoor.length).toBeGreaterThan(10);
    for (const r of ["tc", "yd"]) {
      const art = regionArtOf(r)!;
      const { unplaced } = placeMaps(outdoor.filter((m) => m.region === r), art, (m) => shortName(m.name, m.id));
      expect(unplaced, r).toEqual([]);
    }
  });
  it("자리표는 모두 실제 구간·지역과 맞고 그림 안에 있다", () => {
    for (const [region, art] of Object.entries(REGION_ART)) {
      for (const [id, r] of Object.entries(art.rects)) {
        expect(outdoor.find((m) => m.id === id)?.region, `${region}/${id}`).toBe(region);
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(art.w);
        expect(r.y + r.h).toBeLessThanOrEqual(art.h);
      }
    }
  });
  it("표에 없는 구간은 목록으로 간다", () => {
    const art = regionArtOf("yd")!;
    const { placed, unplaced } = placeMaps([{ id: "jh-town", name: "도라지시티" }, { id: "jh-union-1f", name: "연두 ② 유니온동굴 1층" }], art, (m) => m.name ?? m.id);
    expect(placed.map((m) => m.id)).toEqual(["jh-town"]);
    expect(unplaced.map((m) => m.id)).toEqual(["jh-union-1f"]);
  });
  it("그림이 없는 지역(광장)은 null", () => {
    expect(regionArtOf("plaza")).toBeUndefined();
    expect(regionArtOf(undefined)).toBeUndefined();
  });
  it("내 위치 점은 구간 사각형 안에서 칸 비율로 놓인다", () => {
    const art = regionArtOf("yd")!;
    const r = art.rects["jh-town"]!;
    const d = artDot(art, "jh-town", { w: 64, h: 72 }, { x: 0, y: 0 })!;
    expect(d.x).toBeGreaterThan(r.x);
    expect(d.x).toBeLessThan(r.x + r.w / 32);
    const e = artDot(art, "jh-town", { w: 64, h: 72 }, { x: 63, y: 71 })!;
    expect(e.x).toBeLessThan(r.x + r.w);
    expect(e.y).toBeLessThan(r.y + r.h);
    expect(e.y).toBeGreaterThan(r.y + r.h * 0.9);
    expect(artDot(art, "nope", { w: 1, h: 1 }, { x: 0, y: 0 })).toBeNull();
  });
  it("방향키 이웃은 그림 위 사각형 중심 기준이다", () => {
    const art = regionArtOf("yd")!;
    const { placed } = placeMaps(Object.keys(art.rects).map((id) => ({ id, name: id })), art, (m) => m.id);
    // 금빛시티 오른쪽 = 가장 가까운 오른쪽 구간(도라지·알프 쪽), 맨 오른쪽 은빛산이 아니다. 위쪽은 위에 있는 구간.
    expect(neighborMap(placed, "jh-goldenrod", "right")).not.toMatch(/^jh-5/);
    expect(neighborMap(placed, "jh-goldenrod", "up")).toBe("jh-r35");
    expect(neighborMap(placed, "jh-r35", "down")).toBe("jh-goldenrod");
    expect(neighborMap(placed, "jh-5", "up")).toBe("jh-5-up");
    expect(neighborMap(placed, "jh-5", "left")).not.toBeNull();
  });
});
