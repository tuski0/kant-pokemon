import { describe, expect, it } from "vitest";
import { areaNameAt, bannerFor, landmarks, miniPos, type AreaMap } from "./worldAreas";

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

describe("miniPos / landmarks", () => {
  it("칸 가운데를 백분율로 바꾼다", () => {
    expect(miniPos(0, 0, 100, 50)).toEqual({ left: 0.5, top: 1 });
    expect(miniPos(49.5, 24.5, 100, 50)).toEqual({ left: 50, top: 50 });
  });
  it("광장·마을만 지명으로 적는다", () => {
    const l = landmarks(maps, 100, 100);
    expect(l.map((x) => x.name)).toEqual(["광장"]);
    expect(l[0]!.left).toBeCloseTo(15, 5);
  });
});
