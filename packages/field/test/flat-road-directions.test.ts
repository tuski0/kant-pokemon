import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapToScene, parseMap, stepOnGrid, type Dir } from "../src/gridmap";
import { buildCollision } from "../src/town";

const map = (id: string) => parseMap(readFileSync(new URL(`../maps/${id}.map`, import.meta.url), "utf8"));
type P = [x: number, y: number];
const cases: { from: string; before: P; gate: P; to: string; dir: Dir; after: P }[] = [
  { from: "plaza", before: [24,1], gate: [24,0], to: "jh-goldenrod", dir: "up", after: [57,51] },
  { from: "plaza", before: [25,1], gate: [25,0], to: "jh-goldenrod", dir: "up", after: [58,51] },
  { from: "jh-goldenrod", before: [57,52], gate: [57,53], to: "plaza", dir: "down", after: [24,2] },
  { from: "jh-goldenrod", before: [58,52], gate: [58,53], to: "plaza", dir: "down", after: [25,2] },
  { from: "tc-3", before: [39,8], gate: [40,8], to: "jh-r28", dir: "right", after: [2,15] },
  { from: "tc-3", before: [39,9], gate: [40,9], to: "jh-r28", dir: "right", after: [3,15] },
  { from: "jh-r28", before: [1,11], gate: [0,11], to: "tc-3", dir: "left", after: [38,8] },
  { from: "jh-r28", before: [1,12], gate: [0,12], to: "tc-3", dir: "left", after: [38,9] },
  { from: "jh-r28", before: [1,13], gate: [0,13], to: "tc-3", dir: "left", after: [38,9] },
  { from: "plaza", before: [26,1], gate: [26,0], to: "jh-windpond", dir: "up", after: [10,11] },
];
describe("마을과 평지의 연결은 화면 기준으로 같은 방향에 이어진다", () => {
  for (const c of cases) {
    it(`${c.from} ${c.gate.join(",")} → ${c.to} (${c.dir})`, () => {
      const a = map(c.from), b = map(c.to);
      const from = mapToScene(a), to = mapToScene(b);
      expect(stepOnGrid(buildCollision(from), ...c.before, c.dir, from.heights)).toEqual({ x: c.gate[0], y: c.gate[1] });
      const w = a.warps.find(w => w.x === c.gate[0] && w.y === c.gate[1]);
      expect(w?.target).toBe(c.to);
      expect(w?.dir).toBe(c.dir);
      const collision = buildCollision(to);
      expect(stepOnGrid(collision, w!.to.x, w!.to.y, c.dir, to.heights)).toEqual({ x: c.after[0], y: c.after[1] });
      expect(b.warps.some(w => w.x === c.after[0] && w.y === c.after[1])).toBe(false);
      const second = stepOnGrid(collision, ...c.after, c.dir, to.heights);
      expect(second).not.toBeNull();
      expect(b.warps.some(w => w.x === second?.x && w.y === second?.y)).toBe(false);
    });
  }
});
