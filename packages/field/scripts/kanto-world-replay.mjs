// Three independent outdoor regions: keep the same WalkState between steps within each region.
// From packages/field: node --import tsx scripts/kanto-world-replay.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { parseMap, layoutAll, mapToScene, mergeScenes, stepOnGrid, stepAcross,
  connectionCells, validateMap, OPPOSITE, DIR_VEC } from "../src/gridmap.ts";
import { buildCollision } from "../src/town.ts";
import { advanceFrame, boardSurfStep, initialWalk } from "../src/walk.ts";
import { blockOccupied } from "../../../apps/desktop/src/fieldBlock.ts";

const ids = ["plaza", "tc-1", "tc-town", "tc-2-link-h", "tc-2-link-v", "tc-2", "tc-3-link",
  "tc-3", "tc-4-link-a", "tc-4-link-h", "tc-4-link-b", "tc-4", "tc-5", "indigo-plateau"];
const dir = new URL("../maps/", import.meta.url);
const maps = readdirSync(dir).filter(f => f.endsWith(".map") && !f.startsWith("_")).sort()
  .map(f => parseMap(readFileSync(new URL(f, dir), "utf8")));
const byId = new Map(maps.map(m => [m.id, m]));
const layout = layoutAll(maps, "tc-town");
assert.deepEqual(layout.errors, []);
const { scene, covered, offset } = mergeScenes(maps.filter(m => layout.origins.has(m.id))
  .map(m => ({ scene: mapToScene(m), origin: layout.origins.get(m.id) })));
const point = (id, { x, y }) => {
  const o = layout.origins.get(id);
  return { x: o.x - offset.x + x, y: o.y - offset.y + y };
};
const key = p => p.x + "," + p.y;
const vec = (p, d) => ({ x: p.x + DIR_VEC[d].x, y: p.y + DIR_VEC[d].y });
const base = buildCollision(scene).map((r, y) => [...r].map((c, x) => covered[y][x] ? c : "#").join(""));
const points = prop => ids.flatMap(id => byId.get(id)[prop].map(p => point(id, p)));
const endpoints = new Set([...points("doors"), ...points("warps")].map(key));
// Simulate Cut already used. Berry trees still occupy their square even after picking.
const collision = blockOccupied(base, [...points("berries"), ...points("trainers"), ...points("legendaries"),
  ...points("pickups"), ...points("rocks"), ...points("boulders")], []);
const { heights } = scene;
const glyph = p => collision[p.y]?.[p.x];
const canStand = p => [".", "g", "^", "D", "~"].includes(glyph(p));
const isEndpoint = (x, y) => endpoints.has(key({ x, y }));
const release = { dir: null, run: false, bike: false };

function step(state, d) {
  const world = { collision, heights, surf: glyph(state) === "~" };
  const input = { ...release, dir: d };
  const target = vec(state, d);
  let cur = state;
  // Finish facing the new direction before a Surf action. Do not reposition the player.
  if (state.facing !== d) {
    cur = advanceFrame(cur, world, input, 1, isEndpoint).state;
    while (cur.turn > 0) cur = advanceFrame(cur, world, input, Math.min(60, cur.turn), isEndpoint).state;
  }
  const board = !world.surf && glyph(target) === "~";
  if (board) {
    assert(!cur.move);
    cur = boardSurfStep(cur, world, target);
  } else if (!cur.move) cur = advanceFrame(cur, world, input, 16, isEndpoint).state;
  if (!cur?.move) return null;
  const remaining = cur.move.duration - cur.move.elapsed;
  const next = advanceFrame(cur, world, release, remaining, isEndpoint).state;
  assert(!next.move);
  return next;
}

const seen = new Set();
const regions = [];
for (const id of ["tc-town", "tc-4", "indigo-plateau"]) {
  const start = point(id, byId.get(id).start);
  let state = initialWalk(start.x, start.y), steps = 0;
  const size = seen.size, returns = [];
  seen.add(key(state));
  while (true) {
    // Reversible edges only. Ledge jumps and transition tiles are exercised separately below.
    const next = ["up", "left", "down", "right"].find(d => {
      const p = vec(state, d);
      if (seen.has(key(p)) || endpoints.has(key(p)) || !canStand(p)) return false;
      const ahead = stepOnGrid(collision, state.x, state.y, d, heights, true);
      const back = stepOnGrid(collision, p.x, p.y, OPPOSITE[d], heights, true);
      return ahead && back && key(ahead) === key(p) && key(back) === key(state);
    });
    if (!next && !returns.length) break;
    const d = next ?? returns.pop();
    const target = vec(state, d);
    if (next) returns.push(OPPOSITE[d]);
    state = step(state, d);
    assert(state && key(state) === key(target), "Unexpected step at " + key(target));
    seen.add(key(state));
    steps++;
  }
  assert.equal(key(state), key(start));
  regions.push({ start: id, unique: seen.size - size, steps });
}

const report = ids.map(id => {
  const m = byId.get(id), w = m.rows[0].length, h = m.rows.length;
  assert.deepEqual(validateMap(m), []);
  const r = { id, toured: 0, entrances: 0, isolated: 0, attempts: 0, blocked: 0, jumps: 0, connections: 0 };
  const touched = new Set();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = point(id, { x, y });
    if (!canStand(p)) continue;
    if (seen.has(key(p))) r.toured++;
    else if (endpoints.has(key(p))) r.entrances++;
    else r.isolated++;
    for (const d of Object.keys(DIR_VEC)) {
      r.attempts++;
      const got = step(initialWalk(p.x, p.y, d), d);
      const expected = stepOnGrid(collision, p.x, p.y, d, heights, true);
      assert.equal(got && key(got), expected && key(expected));
      if (!got) { r.blocked++; continue; }
      if (seen.has(key(p))) {
        if (endpoints.has(key(got))) touched.add(key(got));
        else assert(seen.has(key(got)), "Missing reachable cell " + id + " via " + [x,y,d]);
      }
      if (key(got) !== key(vec(p, d))) {
        r.jumps++;
        assert.equal(step(got, OPPOSITE[d]), null);
      }
      const local = vec({x,y}, d);
      if (local.x < 0 || local.y < 0 || local.x >= w || local.y >= h) {
        const dest = stepAcross(maps, id, {x,y}, d);
        assert(dest, "Undeclared crossing " + id + " " + [x,y,d]);
        assert.equal(key(got), key(point(dest.mapId, dest)));
        r.connections++;
      }
    }
  }
  assert.equal(touched.size, r.entrances, id + ": unreachable door or warp");
  assert.equal(r.connections, m.connects.reduce((n, c) => n + connectionCells(c, w, h).length, 0));
  return r;
});
console.table(regions);
console.table(report);
console.log("Total unique non-transition cells:", seen.size, "directions:", report.reduce((n, r) => n + r.attempts, 0));
