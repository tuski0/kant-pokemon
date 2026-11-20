import { describe, expect, it } from "vitest";
import { applyItem } from "./index.js";

const mon = (hp: number, status: string | null = null) => ({ hp, maxHp: 100, status });

describe("회복 물건", () => {
  it("상처약은 20 회복하되 최대 체력을 넘지 않는다", () => {
    expect(applyItem("potion", mon(50))).toMatchObject({ ok: true, hp: 70, healed: 20 });
    expect(applyItem("potion", mon(95))).toMatchObject({ ok: true, hp: 100, healed: 5 });
    expect(applyItem("max-potion", mon(1))).toMatchObject({ ok: true, hp: 100 });
  });
  it("체력이 가득이거나 쓰러졌으면 쓸 수 없다", () => {
    expect(applyItem("potion", mon(100))).toEqual({ ok: false, reason: "full" });
    expect(applyItem("potion", mon(0))).toEqual({ ok: false, reason: "fainted" });
  });
  it("기력의조각은 쓰러진 포켓몬만 체력 절반으로 되살린다", () => {
    expect(applyItem("revive", mon(0, "par"))).toMatchObject({ ok: true, hp: 50, status: null, revived: true });
    expect(applyItem("revive", mon(10))).toEqual({ ok: false, reason: "no_effect" });
  });
  it("상태 회복: 맞는 상태만 낫고, 만병통치제는 전부", () => {
    expect(applyItem("antidote", mon(50, "psn"))).toMatchObject({ ok: true, status: null, cured: true });
    expect(applyItem("antidote", mon(50, "tox"))).toMatchObject({ ok: true, cured: true });
    expect(applyItem("antidote", mon(50, "par"))).toEqual({ ok: false, reason: "no_effect" });
    expect(applyItem("antidote", mon(50))).toEqual({ ok: false, reason: "no_effect" });
    expect(applyItem("full-heal", mon(50, "frz"))).toMatchObject({ ok: true, cured: true });
  });
  it("볼·중요한 물건·모르는 물건은 쓸 수 없다", () => {
    expect(applyItem("poke-ball", mon(50))).toEqual({ ok: false, reason: "not_usable" });
    expect(applyItem("bicycle", mon(50))).toEqual({ ok: false, reason: "not_usable" });
    expect(applyItem("nope", mon(50))).toEqual({ ok: false, reason: "not_usable" });
  });
});
