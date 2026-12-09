import { expect, it } from "vitest";
import type { TimeResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { ENCOUNTERS, TIME_ENCOUNTERS, encounterTable } from "../src/wild.js";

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
