import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MapSyntaxError, parseMap } from "../src/gridmap.js";

const dir = join(__dirname, "../maps");
const byId = new Map(readdirSync(dir).filter((f) => f.endsWith(".map")).map((f) => { const m = parseMap(readFileSync(join(dir, f), "utf8")); return [m.id, m] as const; }));

describe("날씨 지도 줄", () => {
  it("은빛산 바깥은 눈, 42번도로는 비 주기, 쌍둥이섬 바다는 안개", () => {
    for (const id of ["jh-5", "jh-5-up", "jh-5-top"]) expect(byId.get(id)!.weather).toBe("snow");
    expect(byId.get("jh-4")!.weather).toBe("rain-cycle");
    expect(byId.get("tc-5")!.weather).toBe("fog");
  });
  it("동굴·안쪽 지도와 다른 지도에는 날씨가 없다", () => {
    for (const m of byId.values()) if (m.indoor) expect(m.weather, m.id).toBeNull();
    expect(byId.get("tc-town")!.weather).toBeNull();
  });
  it("모르는 날씨 값은 문법 오류", () => {
    const src = readFileSync(join(dir, "jh-4.map"), "utf8").replace("weather: rain-cycle", "weather: hail");
    expect(() => parseMap(src)).toThrow(MapSyntaxError);
  });
});
