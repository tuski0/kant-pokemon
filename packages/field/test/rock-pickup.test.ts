import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MapSyntaxError, parseMap, validateMap, validateWorld } from "../src/gridmap.js";
import { drawPickup, drawSmashRock, PICKUP_SIZE, ROCK_SIZE } from "../src/rock-smash.js";

const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../maps");

/** 가로 한 줄 길 한가운데 칸(3,1)·(4,1)이 열려 있는 방. 양쪽 끝은 exit 로 이어 도달 검사를 건다. */
const corridor = (extra: string, rows = ["fffffff", "......." , "fffffff"]) =>
  parseMap(`id: c\nname: 길\nregion: tc\nsection: 1\nstart: 0,1\n${extra}exit: 0,1-0,1 -> pending 왼쪽\nexit: 6,1-6,1 -> pending 오른쪽\nground:\n${rows.join("\n")}\nend\n`);

describe("rock 줄 (바위깨기 바위)", () => {
  it("칸을 읽는다(여러 줄 가능)", () => {
    expect(corridor("rock: 3,1\nrock: 4,1\n").rocks).toEqual([{ x: 3, y: 1 }, { x: 4, y: 1 }]);
  });
  it("형식이 틀리면 예외", () => {
    expect(() => corridor("rock: 3\n")).toThrow(MapSyntaxError);
  });
  it("걸을 수 있는 칸이면 오류가 없고, 통과 가능으로 보아 도달 검사도 통과한다", () => {
    expect(validateMap(corridor("rock: 3,1\n"))).toEqual([]);
  });
  it("걸을 수 없는 칸·지도 밖·중복·나무와 겹침은 오류", () => {
    expect(validateMap(corridor("rock: 3,0\n")).join("\n")).toContain("걸을 수 있는 땅 칸이어야 한다");
    expect(validateMap(corridor("rock: 9,9\n")).join("\n")).toContain("지도 밖");
    expect(validateMap(corridor("rock: 3,1\nrock: 3,1\n")).join("\n")).toContain("이미 있다");
    expect(validateMap(corridor("rock: 3,1\ntree: 3,1\n")).join("\n")).toContain("이미 있다");
  });
});

describe("pickup 줄 (고정 위치 줍기)", () => {
  it("칸·식별자·아이템·개수를 읽는다", () => {
    expect(corridor("pickup: 3,1 alph-potion potion 2\n").pickups).toEqual([{ x: 3, y: 1, id: "alph-potion", item: "potion", qty: 2 }]);
  });
  it("형식이 틀리면 예외", () => {
    expect(() => corridor("pickup: 3,1 potion\n")).toThrow(MapSyntaxError);
    expect(() => corridor("pickup: 3,1 Id potion 1\n")).toThrow(MapSyntaxError);
  });
  it("개수 0·같은 식별자 둘·바위와 같은 칸은 오류", () => {
    expect(validateMap(corridor("pickup: 3,1 a potion 0\n")).join("\n")).toContain("개수는 1~99");
    expect(validateMap(corridor("pickup: 3,1 a potion 1\npickup: 4,1 a potion 1\n")).join("\n")).toContain("식별자가 같은 지도 안에서 겹친다");
    expect(validateMap(corridor("pickup: 3,1 a potion 1\nrock: 3,1\n")).join("\n")).toContain("이미 있다");
  });
  it("지도 사이에서 식별자가 겹치면 월드 검증이 알린다", () => {
    const a = corridor("pickup: 3,1 same potion 1\n");
    const b = { ...corridor("pickup: 3,1 same potion 1\n"), id: "d" };
    expect(validateWorld([a, b]).join("\n")).toContain("다른 지도와 식별자가 겹친다");
  });
});

describe("연두 ③ 알프의 유적(jh-3)", () => {
  const m = parseMap(readFileSync(join(mapsDir, "jh-3.map"), "utf8"));
  it("바위 20개 이상과 줍기 아이템 5개가 있고 검증을 통과한다", () => {
    expect(m.rocks.length).toBeGreaterThanOrEqual(20);
    expect(m.pickups.map((q) => q.id).sort()).toEqual(["alph-full-heal", "alph-great-ball", "alph-hyper-potion", "alph-potion", "alph-super-potion"]);
    expect(validateMap(m)).toEqual([]);
  });
  it("줍기 아이템은 모두 이 게임에 있는 상점 아이템이다(체력·상태 회복약·볼)", () => {
    expect(m.pickups.every((q) => ["potion", "great-ball", "full-heal", "super-potion", "hyper-potion"].includes(q.item))).toBe(true);
  });
});

describe("바위·줍기 그림", () => {
  for (const [name, img, size] of [["바위", drawSmashRock(), ROCK_SIZE], ["줍기", drawPickup(), PICKUP_SIZE]] as const) {
    it(`${name}: 24x24 이고 투명 바탕에 불투명 픽셀이 있다`, () => {
      expect(img.w).toBe(size);
      expect(img.h).toBe(size);
      let opaque = 0;
      for (let i = 3; i < img.data.length; i += 4) if (img.data[i] === 255) opaque++;
      expect(opaque).toBeGreaterThan(100);
      expect(img.data[3]).toBe(0);
    });
  }
});
