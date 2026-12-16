// Continuous, single-seed engine replay; no native app, teleport, save, battles, or field-move server.
import { readFileSync } from "node:fs";
import { mapToScene, parseMap, validateMap } from "../src/gridmap.ts";
import { buildCollision } from "../src/town.ts";
import { advanceFrame, initialWalk, boardSurfStep } from "../src/walk.ts";
import { boulderPushTarget } from "../../../apps/desktop/src/fieldMoves.ts";
import { warpAt } from "../../../apps/desktop/src/warp.ts";
import { dismounts, waterInFront } from "../../../apps/desktop/src/surfWater.ts";
import assert from "node:assert/strict";
const key = (p2) => p2.x + "," + p2.y, k = (p2) => p2.f + ":" + key(p2), id = (p2) => k(p2) + "@" + (p2.layer || 0);
const pt = (f, x, y, layer = 0) => ({ f, x, y, layer });
const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const F = [0, 1, 2, 3, 4].map((f) => {
  const m = parseMap(readFileSync(new URL("../maps/tc-5-cave-" + (f ? "b" + f : "1e") + ".map", import.meta.url), "utf8"));
  const s = mapToScene(m), c = buildCollision(s), w = m.warps.map((a) => ({ ...a, toX: a.to.x, toY: a.to.y, f: a.target === "tc-5-cave-1e" ? 0 : +a.target.slice(-1) })), fixed = [...m.trainers, ...m.legendaries, ...m.pickups];
  return { m, s, c, w, f, fixed, rocks: m.rocks, b: m.boulders };
});
function stage({ smash = false, surf = false, boulders = {} } = {}) {
  let fl = F.map(({ m, s, c, w, f, fixed, rocks: rocks2, b }) => {
    let stones = boulders[f] || b;
    let blocked = [...fixed, ...smash ? [] : rocks2, ...stones];
    let blockedK = new Set(blocked.map(key));
    let col = c.map((r, y) => [...r].map((ch, x) => blockedK.has(x + "," + y) ? "#" : ch).join(""));
    const targets = /* @__PURE__ */ new Set();
    col.forEach((row, y) => [...row].forEach((z, x) => {
      if (".g^D~".includes(z)) targets.add(x + "," + y);
    }));
    return { m, s, c, col, w, f, blocked, stones, targets };
  });
  function step(p2, dir) {
    const { m, s, col, w } = fl[p2.f];
    let st = { ...initialWalk(p2.x, p2.y, dir), layer: p2.layer || 0 }, boat = !dismounts(col, p2.x, p2.y);
    let cells = [], board = false, jump = false, off = false;
    for (let run = 0; run <= 100; run++) {
      const world = { collision: col, heights: s.heights, bridges: m.bridges, surf: boat }, inp = { dir, bike: false, run: false };
      const water = waterInFront(col, st);
      let mv;
      if (!boat && water && surf && m.surf && run === 0) {
        mv = boardSurfStep(st, world, water);
        board = !!mv?.move;
      } else mv = advanceFrame(st, world, inp, 1, () => true).state;
      if (!mv?.move) break;
      if (mv.move.jump) jump = true;
      st = advanceFrame(mv, world, inp, mv.move.duration - mv.move.elapsed, () => true).state;
      assert(!st.move);
      if (boat && dismounts(col, st.x, st.y)) off = true;
      const q = pt(p2.f, st.x, st.y, st.layer || 0);
      cells.push(q);
      const ww = warpAt(w, st.x, st.y);
      if (ww) return { cells, board, off, jump, warp: ww, dst: pt(ww.f, ww.toX, ww.toY) };
      if (s.ground[st.y][st.x] !== "seaCaveIce" || boat) break;
      if (run === 100) throw Error("ice loop");
    }
    return cells.length ? { cells, board, off, jump, dst: cells.at(-1) } : null;
  }
  const seeds = (f) => fl[f].w.map((a) => pt(f, a.x, a.y + 1));
  function bfs(start2, allowed = [1, 2, 3, 4]) {
    let q = [...start2], seen = new Set(q.map(id)), passed = new Set(q.map(k)), prev = /* @__PURE__ */ new Map(), edges = [], warps = /* @__PURE__ */ new Map(), boards = /* @__PURE__ */ new Map(), drops = /* @__PURE__ */ new Map(), jumps = /* @__PURE__ */ new Map(), pred = /* @__PURE__ */ new Map();
    function add(p2, dst, dir, st) {
      let e = { p: p2, dst, dir, st };
      edges.push(e);
      if (!pred.has(id(dst))) pred.set(id(dst), []);
      pred.get(id(dst)).push(id(p2));
      if (!seen.has(id(dst))) {
        seen.add(id(dst));
        q.push(dst);
        passed.add(k(dst));
        prev.set(id(dst), e);
      }
    }
    for (let p2 of q) for (let dir in dirs) {
      let st = step(p2, dir);
      if (!st) continue;
      for (let a of st.cells) passed.add(k(a));
      if (st.warp) warps.set(k(st.cells.at(-1)), st.dst);
      if (st.board) boards.set(k(p2) + ":" + dir, st.dst);
      if (st.off) drops.set(k(p2) + ":" + dir, st.dst);
      if (st.jump) jumps.set(k(p2) + ":" + dir, st.dst);
      if (!allowed.includes(st.dst.f)) continue;
      add(p2, st.dst, dir, st);
    }
    function path(to) {
      let a = [], p2 = to;
      if (!seen.has(id(to))) return null;
      while (prev.has(id(p2))) {
        let e = prev.get(id(p2));
        a.push(e);
        p2 = e.p;
      }
      return a.reverse();
    }
    const summary = allowed.map((f) => {
      let misses = [...fl[f].targets].filter((a) => !passed.has(f + ":" + a));
      let n = [...passed].filter((a) => a.startsWith(f + ":")).length;
      return { f, count: n + "/" + fl[f].targets.size, states: q.filter((a) => a.f === f).length, missing: misses.length <= 30 ? misses : misses.length, warp: [...warps.keys()].filter((a) => a[0] == f).length };
    });
    function noescape(ends) {
      let rev = ends.map(id), rs = new Set(rev);
      for (let v of rev) for (let z of pred.get(v) || []) if (!rs.has(z)) {
        rs.add(z);
        rev.push(z);
      }
      return q.filter((p2) => !rs.has(id(p2)));
    }
    return { q, seen, passed, summary, path, warps, boards, drops, jumps, noescape, edges };
  }
  return { fl, bfs, seeds, step };
}
const main = pt(1, 36, 23);
const short = (path) => path ? path.map((e) => e.dir[0] + (e.st.warp ? "[" + k(e.st.cells.at(-1)) + "\u2192" + k(e.dst) + "]" : e.st.cells.length > 1 ? "(" + e.st.cells.length + ")" : "")).join("") : "\u2014";
const emit = (...a) => console.log(...a.map((o) => typeof o === "string" ? o : JSON.stringify(o)));
for (const f of F) assert.deepEqual(validateMap(f.m), []);
const dry = stage(), wet = stage({ surf: true });
const dryRun = dry.bfs([main]), wetRun = wet.bfs([main]);
assert.deepEqual(dry.step(pt(0, 10, 9), "up").dst, main);
assert.deepEqual(dry.step(main, "up").dst, pt(0, 10, 9));
for (const { f, m, w } of F.slice(1)) {
  assert.equal(m.doors.length, 0);
  for (const a of w) {
    let p2 = pt(f, a.x, a.y + 1), to = pt(a.f, a.to.x, a.to.y);
    assert.deepEqual(dry.step(p2, "up").dst, to);
    assert.deepEqual(dry.step(to, "up").dst, p2);
    assert(wetRun.warps.has(k(pt(f, a.x, a.y))));
    assert(!warpAt(F[a.f].w, to.x, to.y));
  }
}
assert.equal(wetRun.warps.size, 29);
assert.equal(wetRun.noescape([main]).length, 0);
assert.equal(dryRun.noescape([main]).length, 0);
for (const [mode, r] of [["dry", dryRun], ["surf", wetRun]]) {
  emit(mode, r.summary, "attempts", r.q.length * 4, "moves", r.edges.length, "ladders", r.warps.size, "noescape", r.noescape([main]).length);
}
assert.equal(dryRun.boards.size, 0);
assert.equal(wetRun.boards.size, 17);
assert.equal(wetRun.drops.size, 17);
assert.equal(wetRun.jumps.size, 6);
assert.deepEqual(wetRun.summary.map((a) => a.count), ["264/354", "367/378", "428/428", "641/641"]);
for (const [key0, z] of wetRun.boards) {
  assert(key0.endsWith(":down"));
  assert(wetRun.drops.has(k(z) + ":up"));
}
emit("surf fixed", [...wetRun.boards.keys()]);
const west = pt(1, 11, 21);
const direct = dry.bfs([main], [1]);
assert(!direct.seen.has(id(west)));
emit("B1 west via B2", short(dryRun.path(west)), short(dry.bfs([west]).path(main)));
for (const x of [38, 39]) {
  assert.equal(dry.step(pt(1, x, 16), "down").dst.y, 17);
  assert.equal(dry.step(pt(1, x, 17), "up").dst.y, 16);
}
for (const x of [33, 34, 35, 36, 37, 38]) for (const d of ["up", "down"]) {
  const delta = d === "down" ? 1 : -1;
  let y = d === "down" ? 17 : 20;
  for (let j = 0; j < 3; j++, y += delta) {
    let s = dry.step(pt(2, x, y), d);
    assert.deepEqual(s.dst, pt(2, x, y + delta));
    assert(wetRun.seen.has(id(s.dst)));
    if (j > 0) for (const q of ["left", "right"]) assert(!dry.step(pt(2, x, y), q));
  }
}
for (const y of [18, 19]) for (const d of ["left", "right"]) {
  let delta = d === "right" ? 1 : -1, x = d === "right" ? 31 : 42;
  let p2 = pt(2, x, y);
  for (let j = 0; j < 11; j++) {
    if (j) for (const q of ["up", "down"]) assert(!dry.step(p2, q));
    let s = dry.step(p2, d);
    x += delta;
    assert.deepEqual(s.dst, pt(2, x, y, j === 10 ? 0 : 1));
    p2 = s.dst;
    assert(wetRun.seen.has(id(p2)));
  }
}
for (const x of [33, 34, 37, 38]) {
  let p2 = pt(2, x, 21), q = pt(2, x, 23);
  assert.deepEqual(dry.step(p2, "down").dst, q);
  assert(!dry.step(q, "up"));
}
for (const y of [24, 25]) {
  let p2 = pt(2, 23, y), q = pt(2, 25, y);
  assert.deepEqual(dry.step(p2, "right").dst, q);
  assert(!dry.step(q, "left"));
  assert(dryRun.seen.has(id(p2)));
  emit("east exit", y, short(dry.bfs([q]).path(main)));
}
const start = pt(3, 39, 25);
for (const [d, x] of [["left", 38], ["right", 40]]) assert.deepEqual(dry.step(start, d).dst, pt(3, x, 25));
assert(!dry.step(start, "down"));
assert.deepEqual(dry.step(start, "up").dst, pt(2, 37, 25));
let p = start;
for (let d of ["right", "up", "up", "right"]) p = dry.step(p, d).dst;
assert.deepEqual(p, pt(4, 40, 22));
for (let d of ["up", "left", "left"]) p = dry.step(p, d).dst;
assert.deepEqual(p, pt(2, 37, 25));
emit("B3 single origin \u2192 B4 east", short(dryRun.path(pt(4, 40, 22))));
let east = wet.bfs([pt(4, 40, 22)], [4]), other = wet.bfs([pt(4, 8, 8)], [4]);
assert.equal(east.passed.size, 65);
assert.equal(other.passed.size, 576);
assert.equal([...east.passed].filter((k2) => other.passed.has(k2)).length, 0);
assert.equal(wet.fl[4].col.join("").split("~").length - 1, 346);
emit("B4 east", east.passed.size, "main", other.passed.size, "water", 346);
let rocks = F[1].rocks;
for (let a of rocks) {
  let adj = Object.values(dirs).map(([x, y]) => pt(1, a.x + x, a.y + y)).filter((p2) => dryRun.seen.has(id(p2)));
  emit("rock", key(a), "can face from", adj.map(key));
}
for (const f of [1, 2, 3]) {
  const combos = f === 1 ? [[], [[0, "right"]], [[1, "left"]], [[2, "right"]], [[0, "up"], [2, "down"]]] : [[], [[0, "up"]], [[1, "up"]]];
  const union = /* @__PURE__ */ new Set();
  for (const moves of combos) {
    let state = function() {
      const world = stage({ surf: true, smash: true, boulders: { [f]: b } });
      return { h: world.fl[f], r: world.bfs([origin]) };
    };
    let b = F[f].b.slice(), r, origin = main;
    for (let [index, d] of moves) {
      let { h, r: r2 } = state();
      let a = b[index], [dx, dy] = dirs[d];
      let side = pt(f, a.x - dx, a.y - dy);
      assert(r2.seen.has(id(side)));
      let z = boulderPushTarget(a, d, h.c, h.s.heights ?? [], h.blocked);
      assert(z);
      b[index] = z;
      origin = side;
    }
    const final = state().r;
    assert(final.seen.has(id(main)));
    for (const a of final.passed) if (a.startsWith(f + ":")) union.add(a.slice(2));
  }
  emit("B" + f, "union across actual push scenarios", union.size);
}
function continuous(sim, r, mode) {
  const outgoing = /* @__PURE__ */ new Map();
  const unseen = /* @__PURE__ */ new Set([...r.passed]), states = new Set(r.seen), extras = /* @__PURE__ */ new Set();
  const need = (e) => [
    ...e.st.cells.map(k),
    ...e.st.warp ? [k(e.dst)] : [],
    id(e.dst),
    ...e.st.board || e.st.off || e.st.jump ? [k(e.p) + ":" + e.dir] : []
  ];
  for (const e of r.edges) {
    if (!outgoing.has(id(e.p))) outgoing.set(id(e.p), []);
    outgoing.get(id(e.p)).push(e);
    if (e.st.board || e.st.off || e.st.jump) extras.add(k(e.p) + ":" + e.dir);
  }
  let todo = /* @__PURE__ */ new Set([...unseen, ...states, ...extras]);
  let p2 = main;
  const replay = [], visited = /* @__PURE__ */ new Set(), b = /* @__PURE__ */ new Set(), d = /* @__PURE__ */ new Set(), j = /* @__PURE__ */ new Set(), w = /* @__PURE__ */ new Set();
  let ncell = 0;
  function play(dir) {
    const move = sim.step(p2, dir);
    assert(move);
    if (move.board) b.add(k(p2) + ":" + dir);
    if (move.off) d.add(k(p2) + ":" + dir);
    if (move.jump) j.add(k(p2) + ":" + dir);
    if (move.warp) w.add(k(move.cells.at(-1)));
    for (const t of move.cells) visited.add(k(t));
    if (move.dst.f > 0) visited.add(k(move.dst));
    ncell += move.cells.length;
    for (const c of need({ p: p2, dir, dst: move.dst, st: move })) todo.delete(c);
    p2 = move.dst;
    replay.push(dir[0]);
  }
  function nearest(home = false) {
    let q = [p2], seen = /* @__PURE__ */ new Set([id(p2)]), prev = /* @__PURE__ */ new Map();
    if (home && id(p2) === id(main)) return [];
    for (const t of q) for (const e of outgoing.get(id(t)) || []) {
      if (home ? id(e.dst) === id(main) : need(e).some((a) => todo.has(a))) {
        let path = [e.dir];
        for (let u = e.p; id(u) !== id(p2); ) {
          let a = prev.get(id(u));
          path.push(a.dir);
          u = a.p;
        }
        return path.reverse();
      }
      if (!seen.has(id(e.dst))) {
        seen.add(id(e.dst));
        prev.set(id(e.dst), e);
        q.push(e.dst);
      }
    }
    throw Error("unreachable replay goal " + [...todo].join("|"));
  }
  todo.delete(k(main));
  todo.delete(id(main));
  todo.delete("1:36,22");
  visited.add(k(main));
  while (todo.size) {
    for (const dir of nearest()) play(dir);
  }
  for (const dir of nearest(true)) play(dir);
  assert.equal(id(p2), id(main));
  play("up");
  assert.deepEqual(p2, pt(0, 10, 9));
  assert.deepEqual(visited, r.passed);
  assert.equal(w.size, r.warps.size);
  assert.equal(b.size, r.boards.size);
  assert.equal(d.size, r.drops.size);
  emit("continuous", mode, "inputs", replay.length, "arrivals", ncell, "cells", visited.size, "states", states.size, "warps", w.size, "board/off/jump", b.size, d.size, j.size);
  return replay.join("");
}
const replays = { dry: continuous(dry, dryRun, "dry"), surf: continuous(wet, wetRun, "surf") };
if (process.env.SHOW_REPLAY) console.log(JSON.stringify(replays));
