import { afterEach, describe, expect, it } from "vitest";
import { getOutdoorHint, setFieldLoc } from "./fieldLoc";

const maps = [
  { id: "tc-3", section: "3", x: 10, y: 10, w: 50, h: 30 },
  { id: "tc-3-link", section: "3", x: 10, y: 50, w: 4, h: 10 },
  { id: "tc-cave-1", section: "3", indoor: true, x: 100, y: 0, w: 20, h: 20 },
];
const loc = (x: number, y: number) => ({ x, y, w: 200, h: 200, maps });
afterEach(() => setFieldLoc(null));

describe("마지막 바깥 칸(동굴 입구 고르기용)", () => {
  it("바깥 지도에 서면 지도 안 좌표를 기억하고, 동굴·연결 조각·지도 밖에서는 그대로 둔다", () => {
    setFieldLoc(loc(20, 15));
    expect(getOutdoorHint()).toEqual({ mapId: "tc-3", x: 10, y: 5 });
    setFieldLoc(loc(105, 5));
    expect(getOutdoorHint()).toEqual({ mapId: "tc-3", x: 10, y: 5 });
    setFieldLoc(loc(11, 51));
    expect(getOutdoorHint()).toEqual({ mapId: "tc-3", x: 10, y: 5 });
    setFieldLoc(loc(0, 0));
    expect(getOutdoorHint()).toEqual({ mapId: "tc-3", x: 10, y: 5 });
  });
  it("위치를 비우면 잊는다", () => {
    setFieldLoc(loc(20, 15));
    setFieldLoc(null);
    expect(getOutdoorHint()).toBeNull();
  });
});
