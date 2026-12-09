import { expect, it } from "vitest";
import type { TimeResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { ENCOUNTERS, SEA_ENCOUNTERS, FISHING_ENCOUNTERS, TIME_ENCOUNTERS, encounterTable, fishingTable, seaTable, waterTimeExtra } from "../src/wild.js";

const mk = (opts = {}) => {
  const db = openDb(":memory:");
  runMigrations(db);
  return buildApp(db, opts);
};

it("GET /time 은 시간대와 서버 시각을 돌려준다(인증 없음)", async () => {
  const app = mk();
  const res = await app.inject({ method: "GET", url: "/time" });
  expect(res.statusCode).toBe(200);
  const b = res.json() as TimeResponse;
  expect(["morning", "day", "night"]).toContain(b.period);
  expect(typeof b.serverMs).toBe("number");
});

it("periodOverride 로 시간대를 고정할 수 있다", async () => {
  const app = mk({ periodOverride: "night" });
  expect((await app.inject({ method: "GET", url: "/time" })).json()).toMatchObject({ period: "night" });
});

it("encounterTable: 낮은 기본 표 그대로, 아침·밤은 전용 종이 더해진다", () => {
  for (const [k, t] of Object.entries(TIME_ENCOUNTERS)) {
    const s = Number(k);
    expect(encounterTable(s, "day")).toBe(ENCOUNTERS[s]);
    if (t.morning) expect(encounterTable(s, "morning")!.length).toBe(ENCOUNTERS[s]!.length + t.morning.length);
    if (t.night) expect(encounterTable(s, "night")!.length).toBe(ENCOUNTERS[s]!.length + t.night.length);
  }
  // 시간대 전용 종이 없는 구간(동굴 등)은 시간과 상관없이 같은 표
  expect(encounterTable(13, "night")).toBe(ENCOUNTERS[13]);
  expect(encounterTable(999, "night")).toBeUndefined();
});

it("물 표 전부: 낮은 기본 표 그대로, 밤엔 초라기·랜턴파, 아침엔 총어·대포무노가 바다·낚시에 더해진다", () => {
  for (const k of Object.keys(SEA_ENCOUNTERS)) {
    const s = Number(k);
    expect(seaTable(s, "day")).toBe(SEA_ENCOUNTERS[s]);
    for (const p of ["morning", "night"] as const) expect(seaTable(s, p)!.length).toBeGreaterThan(SEA_ENCOUNTERS[s]!.length);
  }
  for (const k of Object.keys(FISHING_ENCOUNTERS)) {
    expect(fishingTable(k, "day")).toBe(FISHING_ENCOUNTERS[k]);
    for (const p of ["morning", "night"] as const) expect(fishingTable(k, p)!.length).toBeGreaterThan(FISHING_ENCOUNTERS[k]!.length);
  }
});

it("waterTimeExtra: 진화 레벨(밤 27·아침 25) 앞은 기본형, 뒤는 진화형, 걸치면 둘 다", () => {
  const low = [{ id: 129, weight: 50, min: 5, max: 10 }];
  expect(waterTimeExtra(low, "night").map((e) => e.id)).toEqual([170]);
  expect(waterTimeExtra(low, "morning").map((e) => e.id)).toEqual([223]);
  const high = [{ id: 129, weight: 50, min: 36, max: 44 }];
  expect(waterTimeExtra(high, "night")).toMatchObject([{ id: 171, min: 36, max: 44 }]);
  expect(waterTimeExtra(high, "morning")).toMatchObject([{ id: 224, min: 36, max: 44 }]);
  const mid = [{ id: 129, weight: 50, min: 20, max: 30 }];
  expect(waterTimeExtra(mid, "night")).toMatchObject([{ id: 170, min: 20, max: 26 }, { id: 171, min: 27, max: 30 }]);
  expect(waterTimeExtra(mid, "day")).toEqual([]);
});
