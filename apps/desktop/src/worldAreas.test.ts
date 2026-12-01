import { describe, expect, it } from "vitest";
import { areaNameAt, bannerFor, cellDebugText, type AreaMap } from "./worldAreas";

const maps: AreaMap[] = [
  { id: "plaza", name: "광장", section: "none", x: 10, y: 0, w: 10, h: 10 },
  { id: "tc-2", name: "2번도로", section: "2", x: 0, y: 10, w: 20, h: 20 },
  { id: "tc-2-link-h", name: "서쪽 길", section: "2", x: 20, y: 10, w: 5, h: 3 },
  { id: "tc-9-link", name: "홀로 조각", section: "9", x: 30, y: 0, w: 2, h: 2 },
];

describe("areaNameAt", () => {
  it("칸이 든 지도 이름", () => {
    expect(areaNameAt(maps, 12, 3)).toBe("광장");
    expect(areaNameAt(maps, 0, 10)).toBe("2번도로");
    expect(areaNameAt(maps, 9, 3)).toBeNull();
  });
  it("연결 조각은 본 지도 이름, 본 지도가 없으면 자기 이름", () => {
    expect(areaNameAt(maps, 22, 11)).toBe("2번도로");
    expect(areaNameAt(maps, 30, 0)).toBe("홀로 조각");
  });
});

describe("bannerFor", () => {
  it("새 이름이면 띄우고 같은 곳이나 지도 밖이면 띄우지 않는다", () => {
    expect(bannerFor(null, "광장")).toEqual({ show: "광장", last: "광장" });
    expect(bannerFor("광장", "광장")).toEqual({ show: null, last: "광장" });
    expect(bannerFor("광장", null)).toEqual({ show: null, last: "광장" });
    expect(bannerFor("광장", "2번도로")).toEqual({ show: "2번도로", last: "2번도로" });
  });
});

describe("cellDebugText(충돌 표시 머리줄)", () => {
  const dbgMaps: AreaMap[] = [{ id: "jh-2", section: "8", x: 10, y: 20, w: 34, h: 125 }];
  it("지도 id 와 지도 안 좌표·월드 좌표·높이를 적는다", () => {
    expect(cellDebugText(dbgMaps, 15, 30, 1)).toBe("jh-2 (5,10) · 월드 (15,30) · 높이 1");
  });
  it("지도 밖이면 그렇게 적는다", () => {
    expect(cellDebugText(dbgMaps, 0, 0, 0)).toBe("지도 밖 · 월드 (0,0) · 높이 0");
  });
});
