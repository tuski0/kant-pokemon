import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TRAINER_DEFS, teamFor, trainerDef } from "../src/trainers.js";

// 지도의 `trainer:` 줄(필드 트레이너)과 서버 TRAINER_DEFS 가 짝이 맞는지 본다.
const mapsDir = join(dirname(fileURLToPath(import.meta.url)), "../../../packages/field/maps");
const lines = readdirSync(mapsDir)
  .filter((f) => f.endsWith(".map"))
  .flatMap((f) => readFileSync(join(mapsDir, f), "utf8").split("\n").filter((l) => l.startsWith("trainer: ")).map((l) => ({ f, l })));

describe("필드 트레이너 지도 줄 ↔ 서버 정의", () => {
  const ids = lines.map(({ l }) => /^trainer: -?\d+,-?\d+ (?:up|down|left|right) (\S+) /.exec(l)![1]!);
  it("지도에 필드 트레이너가 있다", () => expect(ids.length).toBeGreaterThanOrEqual(7));
  it("id 가 모든 지도를 통틀어 겹치지 않는다", () => expect(new Set(ids).size).toBe(ids.length));
  it("싸우는 트레이너(npc- 아님)는 모두 서버 정의가 있고 팀이 비지 않으며 어떤 뱃지 수·레벨에서도 팀이 만들어진다", () => {
    for (const id of ids.filter((i) => !i.startsWith("npc-"))) {
      const def = trainerDef(id);
      expect(def, id).toBeDefined();
      expect(def!.teams.length).toBeGreaterThan(0);
      for (const b of [0, 1, 4, 9]) {
        const team = teamFor(def!, b, 40);
        expect(team.length).toBeGreaterThan(0);
        for (const [sp, lv] of team) {
          expect(sp).toBeGreaterThan(0);
          expect(sp).toBeLessThanOrEqual(649); // 게임에 열려 있는 1~5세대
          expect(lv).toBeLessThanOrEqual(99);
        }
      }
    }
  });
  it("서버의 field 트레이너 정의는 모두 지도에서 쓰인다", () => {
    for (const d of TRAINER_DEFS.filter((t) => t.gymId === "field")) expect(ids, d.id).toContain(d.id);
  });
});
