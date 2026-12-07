import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadGameData, loadMoveData } from "@kant/gamedata";
import { makeMon, newBattle, runTurn, type BattleData } from "@kant/battle";

// 5세대를 연 뒤: 3~5세대 기술(전투 엔진이 효과를 모르는 기술 포함)을 써도 전투가 죽지 않는지, 실제 데이터의 모든 기술로 한 턴씩 돌려 본다.
const gdPath = fileURLToPath(new URL("../../../data/generated/gamedata.json", import.meta.url));
const mdPath = fileURLToPath(new URL("../../../data/generated/movedata.json", import.meta.url));
const has = existsSync(gdPath) && existsSync(mdPath);

describe.skipIf(!has)("전투 엔진 × 1~5세대 기술(실제 데이터)", () => {
  it("모든 기술을 한 번씩 써도(여러 난수로) 오류 없이 턴이 끝난다", () => {
    const data = loadGameData(gdPath);
    const moves = loadMoveData(mdPath);
    const bd: BattleData = { move: (id) => moves.moveById.get(id), typeChart: moves.typeChart };
    const stats = { hp: 200, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 };
    let n = 0;
    for (const m of moves.moves) {
      for (const r of [0, 50, 99]) {
        const rng = { int: (k: number) => Math.min(r, k - 1) };
        const mk = (id: number) => makeMon({ speciesId: id, nameKo: data.speciesById.get(id)!.nameKo, level: 50, types: data.speciesById.get(id)!.types, stats, moves: [{ moveId: m.id, pp: 30, maxPp: 30 }] });
        const st = newBattle([mk(649)], [mk(1)]);
        const ev = runTurn(st, [{ kind: "move", slot: 0 }, { kind: "move", slot: 0 }], bd, rng);
        expect(ev.length).toBeGreaterThan(0);
      }
      n++;
    }
    expect(n).toBe(moves.moves.length);
    expect(n).toBeGreaterThan(500);
  });
});
