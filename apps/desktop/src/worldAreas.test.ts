import { describe, expect, it } from "vitest";
import { areaNameAt, bannerFor, cellDebugText, landmarks, landmarksIn, miniPos, miniPosIn, regionAt, type AreaMap, type MiniLayout } from "./worldAreas";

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

describe("지역별 타운맵", () => {
  const rm: AreaMap[] = [
    { id: "plaza", name: "광장", region: "plaza", section: "none", x: 10, y: 0, w: 10, h: 10 },
    { id: "tc-town", name: "태초마을", region: "tc", section: "town", x: 0, y: 20, w: 10, h: 10 },
    { id: "tc-1", name: "태초 ① 1번도로", region: "tc", section: "1", x: 0, y: 30, w: 10, h: 10 },
    { id: "jh-town", name: "도라지시티", region: "yd", section: "town", x: 30, y: 20, w: 20, h: 10 },
  ];
  it("칸이 속한 지도의 지역 값, 옛 서버 파일이나 지도 밖은 null", () => {
    expect(regionAt(rm, 12, 3)).toBe("plaza");
    expect(regionAt(rm, 5, 35)).toBe("tc");
    expect(regionAt(rm, 40, 25)).toBe("yd");
    expect(regionAt(rm, 25, 25)).toBeNull();
    expect(regionAt(maps, 12, 3)).toBeNull();
  });
  // 연두: 도시(월드 x30,y20 20x10)가 축소 지도 (0,0) 에, 길(월드 x0,y30 10x10)이 (30,0) 에 놓였다. 축소 지도는 40x10 칸.
  const layout: MiniLayout = {
    w: 40,
    h: 10,
    maps: [
      { id: "jh-town", x: 30, y: 20, w: 20, h: 10, dx: 0, dy: 0 },
      { id: "tc-1", x: 0, y: 30, w: 10, h: 10, dx: 30, dy: 0 },
    ],
  };
  it("월드 칸 → 축소 지도 백분율(지도별 자리 이동 반영), 그 지역 지도 밖이면 null", () => {
    const near = (p: { left: number; top: number } | null, left: number, top: number) => {
      expect(p!.left).toBeCloseTo(left);
      expect(p!.top).toBeCloseTo(top);
    };
    near(miniPosIn(30, 20, layout), 1.25, 5);
    near(miniPosIn(40, 25, layout), 26.25, 55);
    near(miniPosIn(0, 30, layout), 76.25, 5);
    expect(miniPosIn(25, 25, layout)).toBeNull();
  });
  it("지명은 광장·마을 지도만, 가운데 위치는 축소 지도 기준", () => {
    expect(landmarksIn(rm, layout)).toEqual([{ name: "도라지시티", left: 25, top: 50 }]);
    expect(landmarksIn(rm, { w: 10, h: 10, maps: [] })).toEqual([]);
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
