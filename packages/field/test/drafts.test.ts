import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseMap, validateMap } from "../src/gridmap.js";

const dir = fileURLToPath(new URL("../maps-drafts/", import.meta.url));
// 시안이 하나도 없거나 폴더가 없어도 통과한다(시안은 지도가 되면 maps/ 로 옮긴다).
const drafts = (existsSync(dir) ? readdirSync(dir) : []).filter((n) => n.endsWith(".map"));

describe("지도 시안(maps-drafts)", () => {
  for (const f of drafts) {
    it(`${f} 는 지도 단독 검증을 통과한다(시작 칸에서 출구까지 걸어서 이어짐)`, () => {
      expect(validateMap(parseMap(readFileSync(dir + f, "utf8")))).toEqual([]);
    });
  }
  it("시안은 월드 조립 폴더(maps/)에 들어 있지 않다", () => {
    const maps = readdirSync(fileURLToPath(new URL("../maps/", import.meta.url)));
    expect(maps.some((n) => n.includes("draft"))).toBe(false);
  });
});
