import { describe, expect, it } from "vitest";
import { calcStats } from "../src/stats.js";

const zero = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

describe("calcStats", () => {
  // 알려진 예: 레벨 78, 종족값 108/130/95/80/85/102, 개체값 24/12/30/16/23/5, 노력값 74/190/91/48/84/23, 고집(공격+, 특공-)
  const base = { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 };
  const iv = { hp: 24, atk: 12, def: 30, spa: 16, spd: 23, spe: 5 };
  const ev = { hp: 74, atk: 190, def: 91, spa: 48, spd: 84, spe: 23 };
  const r = calcStats(base, iv, ev, 78, { increasedStat: "atk", decreasedStat: "spa" });
  it("HP는 레벨과 10을 더한다", () => expect(r.hp).toBe(289));
  it("올리는 능력치 x1.1", () => expect(r.atk).toBe(278));
  it("내리는 능력치 x0.9", () => expect(r.spa).toBe(135));
  it("보정 없는 능력치", () => {
    expect(r.def).toBe(193);
    expect(r.spd).toBe(171);
    expect(r.spe).toBe(171);
  });
  it("레벨 1, 개체값 0, 노력값 0, 종족값 45", () => {
    const s = calcStats({ hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 }, zero, zero, 1, undefined);
    expect(s.hp).toBe(11);
    expect(s.atk).toBe(5);
  });
  it("종족값 HP 1이면 HP 1", () => {
    expect(calcStats({ ...base, hp: 1 }, iv, ev, 100, undefined).hp).toBe(1);
  });
});
