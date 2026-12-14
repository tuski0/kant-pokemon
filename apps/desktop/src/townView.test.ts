import { describe, expect, it } from "vitest";
import type { MapAttach, MapExit } from "@kant/field";
import type { AreaMap } from "./worldAreas";
import { allMapEntries, listWindow, ARROW, buildingsOf, defaultExitIndex, exitLabel, exitSide, exitsOf, pickExit, hereView, neighborMap, regionBounds, regionMaps, shortName, stepIndex, tagAnchor } from "./townView";

const maps: AreaMap[] = [
  { id: "jh-2", name: "연두 ② 32번도로", section: "8", x: 0, y: 100, w: 34, h: 125 },
  { id: "jh-3", name: "연두 ③ 알프의 유적", section: "9", x: 50, y: 0, w: 50, h: 52 },
  { id: "jh-4", name: "연두 ④ 42번도로", section: "10", x: 200, y: 0, w: 95, h: 24 },
  { id: "jh-4-cave", name: "연두 ④ 몰타르산 입구", section: "11", indoor: true, x: 300, y: 0, w: 88, h: 51 },
  { id: "tc-3", name: "태초 ③ 산기슭", section: "3", x: 400, y: 0, w: 102, h: 32 },
  { id: "tc-4", name: "태초 ④ 해안", section: "4", x: 400, y: 100, w: 64, h: 128 },
  { id: "tc-cave-1", name: "태초 동굴", section: "3", indoor: true, x: 600, y: 0, w: 56, h: 44 },
  { id: "tc-4-link-a", name: "산 동굴 통로", section: "4", x: 700, y: 0, w: 3, h: 3 },
];
const sp = (x: number, y: number, w = 1, h = 1) => ({ x, y, w, h });
const exits: MapExit[] = [
  { map: "jh-3", target: "jh-4", kind: "warp", spots: [sp(17, 4, 2)] },
  { map: "jh-3", target: "jh-2", kind: "warp", spots: [sp(43, 30, 1, 2)] },
  { map: "jh-4", target: "jh-3", kind: "warp", spots: [sp(3, 13, 1, 2)] },
  { map: "jh-4", target: "jh-4-cave", kind: "warp", spots: [sp(17, 9), sp(45, 13), sp(74, 9)] },
  { map: "jh-4-cave", target: "jh-4", kind: "warp", spots: [sp(29, 32), sp(51, 32), sp(76, 29)] },
  { map: "tc-3", target: "tc-cave-1", kind: "warp", spots: [sp(90, 5)] },
  { map: "tc-4", target: "tc-cave-1", kind: "connect", spots: [sp(18, 0, 2)] },
  { map: "tc-cave-1", target: "tc-3", kind: "warp", spots: [sp(6, 43, 3)] },
  { map: "tc-cave-1", target: "tc-4", kind: "warp", spots: [sp(49, 0, 3)] },
];
const attach: MapAttach[] = [{ id: "tc-4-link-a", map: "tc-4", x: 18, y: 0 }];

describe("이름·방향", () => {
  it("지역 번호 머리를 떼고 짧게", () => {
    expect(shortName("연두 ③ 알프의 유적")).toBe("알프의 유적");
    expect(shortName("태초 ① 1번도로")).toBe("1번도로");
    expect(shortName("도라지시티")).toBe("도라지시티");
    expect(shortName(undefined, "x")).toBe("x");
  });
  it("가장자리 6칸 안이면 그 방향, 한가운데면 null", () => {
    expect(exitSide(sp(17, 4, 2), 50, 52)).toBe("up");
    expect(exitSide(sp(43, 30, 1, 2), 50, 52)).toBe("right");
    expect(exitSide(sp(24, 0, 4), 34, 125)).toBe("up");
    expect(exitSide(sp(10, 122, 2), 34, 125)).toBe("down");
    expect(exitSide(sp(1, 40), 34, 125)).toBe("left");
    expect(exitSide(sp(17, 9), 95, 24)).toBeNull();
  });
  it("이름표 글자와 붙는 쪽", () => {
    expect(exitLabel({ side: "up", name: "42번도로" })).toBe(`${ARROW.up} 42번도로`);
    expect(exitLabel({ side: null, name: "몰타르산 입구" })).toBe("▸ 몰타르산 입구");
    expect(exitLabel({ side: "down", name: "먼 바다 섬", requirement: "surf" })).toBe("↓ 먼 바다 섬 · 파도타기 필요");
    expect(tagAnchor("up", 5, 0)).toEqual({ x: "start", y: "start" });
    expect(tagAnchor("down", 50, 100)).toEqual({ x: "center", y: "end" });
    expect(tagAnchor("right", 100, 90)).toEqual({ x: "end", y: "end" });
    expect(tagAnchor(null, 50, 50)).toEqual({ x: "center", y: "center" });
  });
});

describe("exitsOf", () => {
  it("위·오른쪽·아래·왼쪽 순, 안쪽 출구는 마지막, 짧은 이웃 이름", () => {
    const l = exitsOf(exits, maps, "jh-3");
    expect(l.map((e) => exitLabel(e))).toEqual(["↑ 42번도로", "→ 32번도로"]);
    const l4 = exitsOf(exits, maps, "jh-4");
    expect(l4.map((e) => e.target)).toEqual(["jh-3", "jh-4-cave"]);
    expect(l4[1]!.side).toBeNull();
    expect(l4[1]!.spots).toHaveLength(3);
  });
  it("없는 구간·출구 없는 구간은 빈 목록", () => {
    expect(exitsOf(exits, maps, "nope")).toEqual([]);
    expect(exitsOf(exits, maps, "jh-2")).toEqual([]);
  });
});

describe("hereView", () => {
  it("바깥 지도에 서 있으면 그 지도와 지도 안 칸", () => {
    expect(hereView(maps, exits, attach, 60, 10)).toEqual({ mapId: "jh-3", dot: { x: 10, y: 10 } });
  });
  it("지도 밖이면 null", () => {
    expect(hereView(maps, exits, attach, 150, 10)).toBeNull();
  });
  it("동굴 안이면 그 층 지도와 지도 안 칸", () => {
    expect(hereView(maps, exits, attach, 310, 10)).toEqual({ mapId: "jh-4-cave", dot: { x: 10, y: 10 } });
  });
  it("연결 조각 위면 붙은 가장자리에 점, 자리 정보가 없으면 본 지도만", () => {
    expect(hereView(maps, exits, attach, 701, 1)).toEqual({ mapId: "tc-4", dot: { x: 18, y: 0 } });
    expect(hereView(maps, exits, [], 701, 1)).toEqual({ mapId: "tc-4", dot: null });
  });
});

describe("선택 고리", () => {
  it("방금 온 쪽이 아닌 첫 출구를 처음 고른다", () => {
    const l = exitsOf(exits, maps, "jh-4");
    expect(defaultExitIndex(l, "jh-3")).toBe(1);
    expect(defaultExitIndex(l, null)).toBe(0);
    expect(defaultExitIndex(exitsOf(exits, maps, "jh-3").slice(0, 1), "jh-4")).toBe(0);
  });
  it("끝에서 처음으로 돈다", () => {
    expect(stepIndex(2, 3, 1)).toBe(0);
    expect(stepIndex(0, 3, -1)).toBe(2);
    expect(stepIndex(0, 0, 1)).toBe(0);
  });
});

describe("지역 판정·건물 이름표(지도 파일에서 자동)", () => {
  const rm: AreaMap[] = [
    { id: "a", name: "루네 ① 28번도로", region: "rn", section: "1", x: 0, y: 0, w: 30, h: 30 },
    { id: "b", name: "루네 ② 33번도로", region: "rn", section: "2", x: 100, y: 0, w: 30, h: 30 },
    { id: "p", name: "광장", region: "plaza", section: "none", x: 200, y: 0, w: 30, h: 30 },
  ];
  const ex: MapExit[] = [
    { map: "a", target: "b", kind: "warp", spots: [sp(29, 10, 1, 2)] },
    { map: "a", target: "p", kind: "warp", spots: [sp(0, 10, 1, 2)] },
  ];
  it("shortName 은 새 지역 접두어도 뗀다", () => {
    expect(shortName("루네 ② 33번도로")).toBe("33번도로");
    expect(shortName("광장")).toBe("광장");
  });
  it("region 이 다른 이웃 출구만 cross", () => {
    expect(exitsOf(ex, rm, "a").map((e) => [e.name, e.cross])).toEqual([["33번도로", false], ["광장", true]]);
  });
  it("buildingsOf: 이 구간 문만, 준비 중 꼬리·집·출구 자리는 뺀다", () => {
    const doors = [
      { x: 5, y: 8, interior: "x", name: "루네 센터" },
      { x: 6, y: 9, interior: "x", name: "새싹탑(준비 중)" },
      { x: 7, y: 9, interior: "x", name: "주민 집" },
      { x: 29, y: 10, interior: "x", name: "동굴 입구" },
      { x: 105, y: 5, interior: "x", name: "다른 구간 상점" },
    ];
    expect(buildingsOf(doors, rm, ex, "a")).toEqual([{ name: "루네 센터", x: 5, y: 8 }, { name: "새싹탑", x: 6, y: 9 }]);
    expect(buildingsOf(undefined, rm, ex, "a")).toEqual([]);
  });
});

describe("방향키·지역 전체 보기 계산", () => {
  const ex = (side: any, x: number, y: number, target = "t"): any => ({ target, name: target, side, spots: [{ x, y, w: 1, h: 1 }], anchor: { x, y, w: 1, h: 1 }, cross: false });
  it("방향키는 고르기만: 고른 출구(없으면 내 점·가운데)에서 그 방향 가장 가까운 출구, 없으면 null(그대로)", () => {
    const a = ex("up", 3, 0, "a");
    const b = ex("up", 20, 0, "b");
    const c = ex("right", 29, 10, "c");
    expect(pickExit([a, b, c], null, null, "right", 30, 30)).toBe(c);
    expect(pickExit([a, b, c], null, null, "up", 30, 30)).toBe(b); // 가운데(15,15) 기준 위쪽 둘 중 가까운 쪽(b 가 가운데에 더 가까움)
    expect(pickExit([a, b, c], a, null, "right", 30, 30)).toBe(b);
    expect(pickExit([a, b, c], b, null, "left", 30, 30)).toBe(a);
    expect(pickExit([a, b, c], c, null, "right", 30, 30)).toBeNull();
    expect(pickExit([a, b, c], null, null, "left", 30, 30)).toBe(a); // 45° 밖이라도 그 쪽(성분 양수)이면 고른다
    expect(pickExit([a, b, c], null, { x: 25, y: 10 }, "right", 30, 30)).toBe(c);
  });
  it("가장자리가 아닌 출구도 고른다", () => {
    const cave = ex(null, 10, 22, "cave");
    expect(pickExit([cave], null, null, "down", 30, 30)).toBe(cave);
    expect(pickExit([cave], null, null, "up", 30, 30)).toBeNull();
  });
  const m = (id: string, x: number, y: number, w: number, h: number, extra: any = {}): any => ({ id, region: "r", section: "1", x, y, w, h, ...extra });
  it("지역 구간은 같은 지역의 바깥 지도만, 감싸는 사각형을 구한다", () => {
    const list = [m("a", 0, 0, 10, 10), m("b", 20, 0, 10, 10), m("a-link", 10, 0, 2, 2), m("cave", 0, 50, 5, 5, { indoor: true }), m("z", 100, 100, 5, 5, { region: "other" })];
    const r = regionMaps(list, "r");
    expect(r.map((x) => x.id)).toEqual(["a", "b"]);
    expect(regionBounds(r)).toEqual({ x: 0, y: 0, w: 30, h: 10 });
    expect(regionMaps(list, undefined)).toEqual([]);
    expect(regionBounds([])).toBeNull();
  });
  it("방향의 가장 가까운 이웃 구간을 고른다(그 쪽에 없으면 null)", () => {
    const list = [m("c", 20, 20, 10, 10), m("e", 40, 20, 10, 10), m("e2", 70, 20, 10, 10), m("n", 20, 0, 10, 10), m("s", 20, 40, 10, 10)];
    expect(neighborMap(list, "c", "right")).toBe("e");
    expect(neighborMap(list, "e", "right")).toBe("e2");
    expect(neighborMap(list, "c", "up")).toBe("n");
    expect(neighborMap(list, "c", "down")).toBe("s");
    expect(neighborMap(list, "c", "left")).toBeNull();
  });
});

describe("모든 지도 목록", () => {
  const m = (id: string, region: string, extra: any = {}): any => ({ id, name: id, region, section: "1", x: 0, y: 0, w: 5, h: 5, ...extra });
  it("지역 순(광장·태초·연두), 바깥 먼저 동굴 뒤, 연결 조각·시험 지도는 뺀다", () => {
    const r = allMapEntries([m("jh-a", "yd"), m("tc-cave", "tc", { indoor: true }), m("tc-x-link-h", "tc"), m("tc-1", "tc"), m("plaza", "plaza"), m("_t", "test"), m("jh-cave", "yd", { indoor: true })]);
    expect(r.map((e) => e.id)).toEqual(["plaza", "tc-1", "tc-cave", "jh-a", "jh-cave"]);
    expect(r.map((e) => e.group)).toEqual(["광장", "태초", "태초", "연두", "연두"]);
    expect(r[2]!.indoor).toBe(true);
  });
  it("줄 창은 고른 줄을 가운데에 두고 끝에서는 붙인다", () => {
    expect(listWindow(5, 2, 9)).toEqual([0, 5]);
    expect(listWindow(40, 0, 9)).toEqual([0, 9]);
    expect(listWindow(40, 20, 9)).toEqual([16, 25]);
    expect(listWindow(40, 39, 9)).toEqual([31, 40]);
  });
});
