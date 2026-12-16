/** Engine-only audit. It never launches a game, connects to a player, or changes a save. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectionCells, mapToScene, parseMap, validateWorld, type Dir, type GridMap, type Layer, type Pt } from "../src/gridmap.js";
import { buildCollision } from "../src/town.js";
import { blit, makeImg, readPng, scaleNearest, writePng } from "../src/png.js";
import { bgImage, renderTown } from "./render.js";
import { advanceFrame, boardSurfStep, initialWalk, type WalkState } from "../src/walk.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const mapDir = join(root, "packages/field/maps");
const maps = readdirSync(mapDir).filter(f => f.endsWith(".map") && !f.startsWith("_")).sort()
  .map(f => parseMap(readFileSync(join(mapDir, f), "utf8")));
const dir: ReadonlyArray<readonly [Dir, number, number]> = [
  ["up", 0, -1], ["down", 0, 1], ["left", -1, 0], ["right", 1, 0],
];
const visitKey = (p: Pt) => `${p.x},${p.y}`;
const stateKey = (s: WalkState) => `${visitKey(s)}:${s.layer ?? 0}`;
const glyph = new Set(".g^D~");
const allErrors = validateWorld(maps);
const args = process.argv.slice(2);
const visual = args.includes("--visual");
const selection = args.filter(arg => arg !== "--visual");
const unknown = selection.filter(id => !maps.some(m => m.id === id));
if (unknown.length) throw Error(`Unknown maps: ${unknown.join(", ")}`);
const selected = maps.filter(m => !selection.length || selection.includes(m.id));

function audit(m: GridMap, allowSurf: boolean, ignoreMoveable: boolean) {
  const s = mapToScene(m);
  const warp = new Map(m.warps.map(w => [visitKey(w), w]));
  const doors = new Set(m.doors.map(visitKey));
  // A map scan doesn't clear branches by punching through objects. The relaxed pass separately
  // models already-cleared props; it does not claim those effects were performed in gameplay.
  const fixed = [...m.trainers, ...m.legendaries, ...m.berries];
  const props = [...m.boulders, ...m.cutTrees, ...m.rocks, ...m.pickups];
  const blocked = new Set([...fixed, ...(ignoreMoveable ? [] : props)].map(visitKey));
  const grid = buildCollision(s).map((row, y) =>
    Array.from(row, (c, x) => blocked.has(visitKey({ x, y })) ? "#" : c).join(""));
  const transition = (p: Pt) => warp.has(visitKey(p)) || doors.has(visitKey(p));
  const seeds = [
    m.start,
    ...maps.flatMap(src => src.warps.filter(w => w.target === m.id && !w.fall).map(w => w.to)),
    ...maps.flatMap(src => src.exits.filter(e => e.target === m.id).flatMap(e => e.arrival ? [e.arrival] : [])),
    ...m.connects.flatMap(c => connectionCells(c, s.w, s.h)),
  ];
  const states = new Map<string, WalkState>();
  const seen = new Set<string>();
  const touchedWarps = new Set<string>();
  const queue: WalkState[] = [];
  function enqueue(p: WalkState) {
    const key = stateKey(p);
    if (states.has(key)) return;
    states.set(key, p);
    queue.push(p);
  }
  for (const p of seeds) {
    const c = grid[p.y]?.[p.x];
    if (c && glyph.has(c) && (c !== "~" || allowSurf) && !transition(p)) {
      seen.add(visitKey(p));
      enqueue(initialWalk(p.x, p.y));
    }
  }
  let attempts = 0, moved = 0, stopped = 0, ledges = 0, surfStarts = 0, noFallTransitions = 0;
  let deckTransitions = 0, iceThrough = 0;
  const motionWorld = { collision: grid, heights: s.heights, bridges: m.bridges };
  for (const origin of queue) for (const [d, dx, dy] of dir) {
    let at = origin;
    let succeeded = false;
    attempts++;
    const input = { dir: d, run: false, bike: false };
    const perSlide = new Set<string>();
    for (;;) {
      const k = stateKey(at);
      if (perSlide.has(k)) break;
      perSlide.add(k);
      const from = { ...initialWalk(at.x, at.y, d), layer: at.layer as Layer | undefined };
      const next = { x: at.x + dx, y: at.y + dy };
      const onWater = grid[at.y]?.[at.x] === "~";
      const world = { ...motionWorld, surf: onWater && allowSurf };
      const launching = !onWater && grid[next.y]?.[next.x] === "~";
      const moving = launching
        ? allowSurf ? boardSurfStep(from, world, next) : null
        : advanceFrame(from, world, input, 1, () => true).state;
      if (!moving?.move) break;
      succeeded = true;
      if (moving.move.jump) ledges++;
      if (launching) surfStarts++;
      if ((moving.move.toLayer ?? 0) !== (at.layer ?? 0)) deckTransitions++;
      at = advanceFrame(moving, world, input, moving.move.duration - moving.move.elapsed, () => true).state;
      seen.add(visitKey(at));
      if (transition(at)) {
        const w = warp.get(visitKey(at));
        if (w) touchedWarps.add(visitKey(at));
        if (w?.fall) noFallTransitions++;
        break;
      }
      if (s.ground[at.y]?.[at.x] !== "seaCaveIce" || (at.layer ?? 0) === 1) break;
      iceThrough++;
    }
    if (!transition(at)) enqueue(at);
    if (succeeded) moved++;
    else stopped++;
  }
  const candidate = grid.flatMap((row,y) => [...row].flatMap((c,x) => glyph.has(c) && (c !== "~" || allowSurf) ? [visitKey({x,y})] : []));
  return {
    seededEntrances: new Set(seeds.filter(p => states.has(`${visitKey(p)}:0`)).map(visitKey)).size,
    candidateCells: candidate.length, visitedCells: candidate.filter(key => seen.has(key)).length, stoppableStates: states.size,
    attempts, moved, stopped, ledges, surfStarts, bridgeLayerChanges: deckTransitions, iceThrough,
    fallEntrancesReachedButNotFollowed: noFallTransitions,
    unvisitedCandidateCells: candidate.filter(key => !seen.has(key)),
    unreachedWarps: m.warps.filter(w => !touchedWarps.has(visitKey(w))).map(w => ({x:w.x,y:w.y,target:w.target,fall:!!w.fall})),
  };
}
function visualPanel(m: GridMap, outDir: string) {
  const scene = mapToScene(m), collision = buildCollision(scene);
  const size = 16, width = scene.w * size, height = scene.h * size;
  const img = makeImg(width * 2, height);
  if (m.bg) {
    const original = readPng(join(root, "data/assets", m.bg.file));
    blit(img, original, m.bg.sx, m.bg.sy, width, height, 0, 0);
    blit(img, bgImage(m.bg.file), m.bg.sx, m.bg.sy, width, height, width, 0);
  } else {
    const authored = scaleNearest(renderTown(scene), width, height);
    blit(img, authored, 0, 0, width, height, 0, 0);
    blit(img, authored, 0, 0, width, height, width, 0);
  }
  const warps = new Set(m.warps.map(visitKey));
  const falls = new Set(m.warps.filter(w => w.fall).map(visitKey));
  const markers = new Set([...m.rocks, ...m.boulders, ...m.cutTrees, ...m.pickups, ...m.trainers, ...m.legendaries, ...m.berries].map(visitKey));
  const paint = (x: number, y: number, color: readonly number[], strength: number) => {
    const i = (y * img.w + x) * 4;
    for (let c=0;c<3;c++) img.data[i+c] = Math.round(img.data[i+c]! * (1-strength) + color[c]! * strength);
    img.data[i+3] = Math.max(img.data[i+3]!, 120);
  };
  const vectors: Record<string, readonly [number, number]> = {v:[0,1],"<":[-1,0],">":[1,0]};
  for (let y=0;y<scene.h;y++) for (let x=0;x<scene.w;x++){
    const c = collision[y]![x]!, id = visitKey({x,y});
    const color = falls.has(id) ? [255,123,0] : warps.has(id) ? [233,92,255] : markers.has(id) ? [255,171,44]
      : c==="#" ? [230,40,40] : c==="~" ? [20,110,255] : c==="^" || vectors[c] ? [205,246,53] : null;
    for(let py=0;py<size;py++)for(let px=0;px<size;px++){
      if(color)paint(width+x*size+px,y*size+py,color,0.30);
      if(px===0||py===0)paint(width+x*size+px,y*size+py,[44,43,74],0.36);
    }
    const v=vectors[c];
    if(v){
      const [dx,dy]=v, cx=width+x*size+8,cy=y*size+8;
      for(let i=-5;i<=4;i++) paint(cx+i*dx,cy+i*dy,[255,255,150],1);
      for(let i=0;i<4;i++)for(const sign of [-1,1])
        paint(cx+(4-i)*dx+sign*i*dy,cy+(4-i)*dy+sign*i*dx,[255,255,150],1);
    }
  }
  writePng(join(outDir, `${m.id}.png`),img);
}
const reports = selected.map(m => {
  // Runtime boarding follows the collision (~), even in a map whose region links are land-only.
  const hasActualWater = buildCollision(mapToScene(m)).some(row => row.includes("~"));
  return {
  id: m.id,
  name: m.name,
  backdrop: m.bg?.file ?? null,
  backdropPresent: m.bg ? existsSync(join(root, "data/assets", m.bg.file)) : null,
  width: m.rows[0]?.length ?? 0, height: m.rows.length,
  connections: m.connects.length, warps: m.warps.length, doors: m.doors.length,
  surfMapDeclaration: m.surf,
  optionalGates: { rockSmash: m.rocks.length, strength: m.boulders.length, cut: m.cutTrees.length, waterfall: m.waterfalls.length, rockClimb: m.rockClimbs.length },
  walk: audit(m, false, false), surf: hasActualWater ? audit(m, true, false) : null,
  alreadyClearedProps: audit(m, hasActualWater, true),
  };
});
const output = { kind: "engine-only", assumptions: [
  "All registered natural entry points are used as local seeds; validateWorld separately checks cross-map pairings.",
  "All field movement uses advanceFrame and boardSurfStep. Ice traversal records intermediate cells.",
  "Doors/warps are terminal within a map pass. Hole destinations are not followed. No battles are started.",
  "Strength/Rock Smash/Cut effects are not simulated in-world. A separate already-cleared pass removes optional blockers only to flag possible gates.",
  "Candidate-but-unvisited cells are review leads, not automatically defects: motion, bridges, intentional gates, and decoration may explain them. Visual review is independent.",
], worldValidationErrors: allErrors, maps: reports };
const out = resolve(process.env.KANT_MAP_AUDIT_OUT ?? join(root, "data/generated/map-audit/report.json"));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(output, null, 2) + "\n");
if (visual) {
  const panels = join(dirname(out), "panels");
  for (const m of selected) visualPanel(m, panels);
  console.log(`Art / collision panels: ${panels}`);
}
console.log(`Engine-only: ${reports.length}/${maps.length} maps, ${allErrors.length} world validation errors; ${out}`);
if (allErrors.length || reports.some(m => m.backdropPresent === false)) process.exitCode = 1;
