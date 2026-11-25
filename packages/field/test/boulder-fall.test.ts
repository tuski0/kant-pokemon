import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap } from "../src/gridmap.js";
import { drawBoulder, ROCK_SIZE } from "../src/rock-smash.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");
const text = (id: string) => readFileSync(join(mapsDir, `${id}.map`), "utf8");

describe("폭포(waterfall:)", () => {
  const cave = parseMap(text("jh-4-cave"));
  it("몰타르산 입구 방에 폭포 직사각형이 있고 검증을 통과한다", () => {
    expect(cave.waterfalls).toEqual([{ x0: 33, y0: 21, x1: 47, y1: 27 }]);
    expect(validateMap(cave)).toEqual([]);
  });
  it("아래 줄이 물이 아니면 오류", () => {
    const bad = parseMap(text("jh-4-cave").replace("waterfall: 33,21-47,27", "waterfall: 33,21-47,26"));
    expect(validateMap(bad).join()).toContain("아래 줄");
  });
  it("폭포 칸이 걸을 수 있으면 오류", () => {
    const bad = parseMap(text("jh-4-cave").replace("waterfall: 33,21-47,27", "waterfall: 33,15-47,17"));
    expect(validateMap(bad).join()).toContain("막힌 칸이어야 한다");
  });
  it("형식이 틀리면 구문 오류", () => {
    expect(() => parseMap(text("jh-4-cave").replace("waterfall: 33,21-47,27", "waterfall: 33,21"))).toThrow(/waterfall 형식/);
  });
});

/** 가로 한 줄 길 방(양쪽 끝 exit). 괴력 바위·눈 바위 지시어를 시험한다. */
const room = (extra: string) =>
  parseMap(`id: r\nname: 방\nregion: tc\nsection: 1\nstart: 0,1\nlegend: q = rockFloorSnow\n${extra}exit: 0,1-0,1 -> pending 왼쪽\nexit: 6,1-6,1 -> pending 오른쪽\nground:\nfffffff\n.......\nfffffff\nend\n`);

describe("괴력 바위(boulder:)", () => {
  it("지도 줄을 읽고 걸을 수 있는 칸이면 검증을 통과한다", () => {
    const m = room("boulder: 3,1\nboulder: 4,1\n");
    expect(m.boulders).toEqual([{ x: 3, y: 1 }, { x: 4, y: 1 }]);
    expect(validateMap(m)).toEqual([]);
  });
  it("걸을 수 없는 칸에 놓으면 오류", () => {
    expect(validateMap(room("boulder: 3,0\n")).join()).toContain("boulder (3,0)");
  });
  it("그림은 24x24 이고 투명 배경이 있다", () => {
    const img = drawBoulder();
    expect([img.w, img.h]).toEqual([ROCK_SIZE, ROCK_SIZE]);
    expect(img.data[3]).toBe(0);
    expect(img.data.some((_, i) => i % 4 === 3 && img.data[i] === 255)).toBe(true);
  });
});

describe("눈 바위(rockFloorSnow)", () => {
  it("legend 로 쓸 수 있다(높이가 있어도 흙바닥으로 바뀌지 않는 글자)", () => {
    const m = room("");
    expect(m.legend["q"]).toBe("rockFloorSnow");
    expect(validateMap(m)).toEqual([]);
  });
});
