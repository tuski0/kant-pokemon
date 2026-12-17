import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { buildCollision, DIR_VEC, initialWalk, mapToScene, parseMap, stepOnGrid, type Dir, type Pt } from "@kant/field";
import {
  ALPH_WALL_CELL, INTERIORS, alphPuzzleOfDoor, interiorCollisionNow, interiorKindOfDoor,
  interiorTriggerChars, itemInFront, npcInFront, signInFront, type InteriorDef, type InteriorKind,
} from "@kant/shared";
import { blit, drawNumber, fillRect, makeImg, readPng, scaleNearest, writePng } from "../../../packages/field/src/png";
import { drawInterior, drawInteriorBackground, TILE } from "./interiorArt";
import { blockOccupied } from "./fieldBlock";
import { boulderPushTarget } from "./fieldMoves";
import { advanceInterior } from "./interiorWalk";

const rooms = Object.values(INTERIORS);
const dirs: Dir[] = ["up", "right", "down", "left"];
const key = ({ x, y }: Pt) => x + "," + y;
const same = (a: Pt, b: Pt) => a.x === b.x && a.y === b.y;
const isExit = (d: InteriorDef, p: Pt) =>
  interiorTriggerChars(d.kind).includes(d.rows[p.y]![p.x]!) ||
  d.links?.some(l => same(l, p)) ||
  (d.kind === "alphPuzzle" && same(p, ALPH_WALL_CELL));

// 한 칸마다 방향키를 계속 누른 상태로 실제 화면과 같은 프레임 경계까지 진행한다.
// 격자 단독 시험(고립 칸·전환 칸 포함)과 매트·사다리에서 멈추는 도달 검사는 구분한다.
function inspect(d: InteriorDef, after: boolean) {
  const col = interiorCollisionNow(d, after ? {
    defeated: d.links?.flatMap(l => l.requires ? [l.requires] : []),
    pickedItems: d.items?.cells.map((_, i) => i), wallOpen: true,
  } : {});
  const edges = new Map<string, Pt[]>();
  let moved = 0, blocked = 0;
  col.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch !== ".") return;
    const targets: Pt[] = [];
    edges.set(key({ x, y }), targets);
    for (const dir of dirs) {
      const delta = DIR_VEC[dir];
      const to = { x: x + delta.x, y: y + delta.y };
      const open = col[to.y]?.[to.x] === ".";
      let frame = { next: initialWalk(x, y, dir), last: 0 };
      for (const now of [80, 160, 240]) frame = advanceInterior(frame.next, col, dir, frame.last, now);
      const end = frame.next;
      if (end.move || end.turn || end.layer || end.facing !== dir || !same(end, open ? to : { x, y })) {
        throw new Error(d.kind + " (" + x + "," + y + ") " + dir + " → " + JSON.stringify(end));
      }
      if (open) { targets.push(to); moved++; } else blocked++;
    }
  }));
  const seen = new Set<string>();
  const standing: Pt[] = [];
  const queue = [d.spawn];
  for (const p of queue) {
    if (seen.has(key(p))) continue;
    seen.add(key(p));
    if (isExit(d, p)) continue;
    standing.push(p);
    queue.push(...edges.get(key(p))!);
  }
  return { col, seen, standing, moved, blocked, unseen: [...edges.keys()].filter(k => !seen.has(k)) };
}

// 클라우드 검토용: 캔버스 대신 앱과 같은 그리기 호출을 메모리 버퍼에 구현한다.
// 동적 캐릭터는 시트 로드 없이 표시점만 찍는다. 왼쪽은 배경, 오른쪽은 판정이다.
function panel(dir: string, d: InteriorDef, seen: Set<string>) {
  const w = d.w * TILE, h = d.h * TILE;
  const base = makeImg(w, h);
  if (d.bg) {
    const src = readPng(fileURLToPath(new URL("../public" + d.bg.src, import.meta.url)));
    drawInteriorBackground({ drawImage(image, sx, sy, sw, sh, x, y, width, height) {
      const crop = makeImg(sw, sh);
      blit(crop, image, sx, sy, sw, sh, 0, 0);
      blit(base, scaleNearest(crop, width, height), 0, 0, width, height, x, y);
    } }, src, d);
  } else {
    drawInterior({
      fillStyle: "#000000",
      fillRect(x, y, width, height) {
        const c = parseInt(String(this.fillStyle).slice(1), 16);
        fillRect(base, x, y, width, height, [c >> 16, (c >> 8) & 255, c & 255, 255]);
      },
    }, d);
  }
  const out = makeImg(w * 2 + TILE * 2, h + TILE);
  fillRect(out, 0, 0, out.w, out.h, [19, 24, 37, 255]);
  blit(out, base, 0, 0, w, h, 0, TILE);
  const left = w + TILE * 2;
  blit(out, base, 0, 0, w, h, left, TILE);
  const white: [number, number, number, number] = [255, 255, 255, 255];
  const col = interiorCollisionNow(d, {});
  for (let y = 0; y < d.h; y++) {
    drawNumber(out, y, left - 20, TILE + y * TILE + 7, 2, white);
    for (let x = 0; x < d.w; x++) {
      const px = left + TILE * x, py = TILE * (y + 1);
      if (!y) drawNumber(out, x, px + 5, 6, 2, white);
      const at = (p: Pt) => same(p, { x, y });
      const color: [number, number, number, number] = d.npcs.some(at) ? [255, 20, 220, 255] :
        d.items?.cells.some(at) ? [255, 246, 12, 255] : isExit(d, { x, y }) ? [24, 159, 255, 255] :
        at(d.spawn) ? white : col[y]![x] === "#" ? [247, 55, 61, 255] :
        seen.has(key({ x, y })) ? [13, 245, 110, 255] : [255, 151, 5, 255];
      fillRect(out, px + 8, py + 8, 8, 8, [16, 16, 20, 255]);
      fillRect(out, px + 9, py + 9, 6, 6, color);
    }
  }
  writePng(join(dir, d.kind + ".png"), out);
}

describe("현재 실내 레지스트리: 방향별 엔진과 문·계단·상호작용", () => {
  for (const d of rooms) it(d.kind, () => {
    const a = inspect(d, false);
    const b = inspect(d, true);
    const canFace = (matches: (x: number, y: number, dir: Dir) => boolean) =>
      a.standing.some(({ x, y }) => dirs.some(dir => matches(x, y, dir)));
    for (const n of d.npcs) expect(canFace((x, y, dir) => npcInFront(d, x, y, dir) === n), n.nameKo).toBe(true);
    for (const s of d.signs ?? []) expect(canFace((x, y, dir) => signInFront(d, x, y, dir) === s), key(s)).toBe(true);
    d.items?.cells.forEach((p, i) => {
      expect(canFace((x, y, dir) => itemInFront(d, x, y, dir) === i)).toBe(true);
      expect(a.col[p.y]![p.x]).toBe("#");
      expect(b.seen.has(key(p))).toBe(true);
    });
    for (const l of d.links ?? []) {
      const target = INTERIORS[l.to];
      const p = l.arrive;
      expect(interiorCollisionNow(target, {})[p.y]?.[p.x]).toBe(".");
      expect(isExit(target, p)).toBeFalsy();
      expect(target.links?.some(back => back.to === d.kind)).toBe(true);
      expect(a.col[l.y]?.[l.x]).toBe(l.requires ? "#" : ".");
      if (l.requires) {
        expect(interiorCollisionNow(d, { defeated: ["unrelated"] })[l.y]?.[l.x]).toBe("#");
        expect(b.seen.has(key(l))).toBe(true);
      }
    }
    // 넓은 복귀선 양끝은 중앙 칸에 닿는 순간 전환된다. 목적지별 실제 진입 경로를 따로 보장한다.
    for (const to of new Set(d.links?.map(l => l.to))) {
      expect(d.links?.some(l => l.to === to && b.seen.has(key(l))), to).toBe(true);
    }
    for (const incoming of rooms.flatMap(r => r.links ?? []).filter(l => l.to === d.kind)) {
      expect(a.standing.some(p => same(p, incoming.arrive)), key(incoming.arrive)).toBe(true);
    }
    if (d.bg) {
      const img = readPng(fileURLToPath(new URL("../public" + d.bg.src, import.meta.url)));
      expect(d.bg.x + d.bg.w).toBeLessThanOrEqual(img.w);
      expect(d.bg.y + d.bg.h).toBeLessThanOrEqual(img.h);
    }
    if (process.env.KANT_INTERIOR_PANELS) panel(process.env.KANT_INTERIOR_PANELS, d, b.seen);
    if (process.env.KANT_INTERIOR_AUDIT) {
      console.log(JSON.stringify({ kind: d.kind, before: a.seen.size, after: b.seen.size, links: d.links?.length ?? 0,
        activated: d.links?.filter(l => b.seen.has(key(l))).length ?? 0, moved: a.moved + b.moved,
        blocked: a.blocked + b.blocked, unseen: b.unseen }));
    }
  });

  it("필드의 각 실내 문은 아래 칸에서 진입하고 바로 그 앞에 복귀할 수 있다", () => {
    const dir = new URL("../../../packages/field/maps/", import.meta.url);
    const entered = new Set<InteriorKind>();
    const locked: string[] = [];
    let entrances = 0;
    for (const filename of readdirSync(dir).filter(f => f.endsWith(".map") && !f.startsWith("_"))) {
      const m = parseMap(readFileSync(new URL(filename, dir), "utf8"));
      if (!m.doors.length) continue;
      const scene = mapToScene(m);
      const col = buildCollision(scene);
      for (const door of m.doors) {
        if (m.warps.some(w => same(w, door) && !w.via)) continue;
        const kind = interiorKindOfDoor(door.name, door.interior);
        if (!kind) { locked.push(door.interior); continue; }
        entered.add(kind);
        entrances++;
        const front = { x: door.x, y: door.y + 1 };
        const obstacles = [...m.warps, ...m.doors, ...m.rocks, ...m.cutTrees, ...m.boulders, ...m.berries,
          ...m.pickups, ...m.trainers, ...m.legendaries];
        if (door.interior === "jh-3-puzzle-omanyte") {
          // 암나이트 방만 문 바로 앞이 괴력 바위다. 중앙의 문은 바위가 올라갈 수 없고 좌우는 밀 수 있다.
          expect(m.boulders).toContainEqual(front);
          expect(obstacles.filter(o => same(o, front))).toHaveLength(1);
          expect(boulderPushTarget(front, "up", col, scene.heights ?? [], obstacles)).toBeNull();
          for (const side of ["left", "right"] as const) {
            const dx = DIR_VEC[side].x;
            const from = { x: front.x - dx, y: front.y };
            const next = { x: front.x + dx, y: front.y };
            expect(stepOnGrid(blockOccupied(col, obstacles, []), from.x, from.y, side, scene.heights)).toBeNull();
            expect(boulderPushTarget(front, side, col, scene.heights ?? [], obstacles)).toEqual(next);
            expect(stepOnGrid(blockOccupied(col, [next], []), from.x, from.y, side, scene.heights)).toEqual(front);
          }
        } else expect(obstacles.some(o => same(o, front)), door.interior).toBe(false);
        expect(stepOnGrid(col, front.x, front.y, "up", scene.heights)).toEqual({ x: door.x, y: door.y });
        expect(stepOnGrid(col, door.x, door.y, "down", scene.heights)).toEqual(front);
        if (kind === "alphPuzzle") expect(alphPuzzleOfDoor(door.interior)).not.toBeNull();
        if (INTERIORS[kind].exitTo) expect(INTERIORS[kind].exitTo).toBe(door.interior);
      }
    }
    expect(entrances).toBeGreaterThanOrEqual(33);
    expect(locked.sort()).toEqual(["tc-town-house-1", "tc-town-house-2", "tc-town-lab"]);
    // 알프 전용 이벤트: 퍼즐 완료, 지하 사다리, 열린 벽
    expect(entered.has("alphPuzzle")).toBe(true);
    for (const kind of ["alphHall", "alphEntrance", "alphHidden"] as const) entered.add(kind);
    for (const k of entered) for (const link of INTERIORS[k].links ?? []) entered.add(link.to);
    expect(entered).toEqual(new Set(rooms.map(d => d.kind)));
  });
});

describe("실내 그림과 충돌의 경계", () => {
  it("개발자 방 책상 앞은 이어지고, 도라지 주민 집 계단 두 칸에는 사람이 겹치지 않는다", () => {
    const d = INTERIORS.devRoom;
    const { unseen, seen } = inspect(d, false);
    expect(unseen).toEqual([]);
    for (const p of ["4,3", "5,3", "6,3", "5,2"]) expect(seen.has(p)).toBe(true);
    expect(npcInFront(d, 4, 3, "up")?.sheet).toBe("lass");
    const house = INTERIORS.violetHouse2;
    for (const y of [4, 5]) {
      expect(house.rows[y]![6]).toBe("S");
      expect(interiorCollisionNow(house, {})[y]![6]).toBe("#");
      expect(house.npcs.some(n => n.x === 6 && n.y === y)).toBe(false);
    }
    expect(npcInFront(house, 7, 6, "up")?.nameKo).toBe("할머니");
  });

  it("독수의 방 남쪽 허공·시바의 방 북쪽 난간·카렌의 방 동쪽 장막은 걷지 못한다", () => {
    const k = interiorCollisionNow(INTERIORS.leagueKoga, {});
    const b = interiorCollisionNow(INTERIORS.leagueBruno, {});
    const c = interiorCollisionNow(INTERIORS.leagueKaren, {});
    expect(k[18]!.slice(5, 15)).toBe("####..####");
    expect(b[7]!.slice(6, 16)).toBe("####..####");
    for (let y = 9; y <= 13; ++y) expect(c[y]!.slice(12, 14)).toBe(".#");
  });

  it("새싹탑의 보이는 난간 틈만 좌우로 열리고 바로 옆 기둥, 사다리 그림은 보존한다", () => {
    expect(interiorCollisionNow(INTERIORS.sprout2, {})[13]!.slice(9, 13)).toBe("####");
    const cases = [
      { d: INTERIORS.sprout1, paths: [[4, 9, 2], [17, 9, 2]] as const },
      { d: INTERIORS.sprout2, paths: [[4, 7, 2]] as const },
    ];
    for (const { d, paths } of cases) {
      const png = readPng(fileURLToPath(new URL("../public" + d.bg!.src, import.meta.url)));
      const drawImage = vi.fn();
      drawInteriorBackground({ drawImage }, png, d);
      const patches = drawImage.mock.calls.slice(1);
      const col = interiorCollisionNow(d, {});
      for (const [x, y, h] of paths) {
        expect(col[y - 1]![x]).toBe("#");
        expect(col[y + h]![x]).toBe("#");
        for (let r = y; r < y + h; r++) expect(col[r]!.slice(x - 1, x + 2)).toBe("...");
        const patch = patches.find(a => a[5] <= x * TILE && a[5] + a[7] >= (x + 1) * TILE && a[6] === y * TILE);
        expect(patch).toBeDefined();
        const [, sx, sy, sw, sh, , , , dh] = patch!;
        expect(dh).toBe(h * TILE);
        // 같은 줄 나무 바닥에서만 가져와야 한다. 검은 난간/사다리 화소를 포함하면 실패한다.
        for (let j = sy; j < sy + sh; ++j) for (let i = sx; i < sx + sw; ++i) {
          const p = 4 * (j * png.w + i);
          if (png.data[p + 3] !== 255 || png.data[p]! < 88) throw new Error(d.kind + " 바닥 색 오류: " + i + "," + j);
        }
      }
      if (d.kind === "sprout2") {
        // 구멍의 여섯 가장자리가 통로 반 칸을 가리지 않도록 실제 마루로 덮는다.
        const strips = patches.filter(a => a[3] === 8);
        expect(strips).toHaveLength(6);
        for (const [, sx, sy, sw, sh, dx, dy, dw, dh] of strips) {
          expect(d.rows[Math.floor((dy + dh / 2) / TILE)]![Math.floor((dx + dw / 2) / TILE)]).toBe(".");
          for (let j = sy; j < sy + sh; ++j) for (let i = sx; i < sx + sw; ++i) {
            const p = 4 * (j * png.w + i);
            if (png.data[p + 3] !== 255 || png.data[p]! < 88) throw new Error(d.kind + " 구멍 옆 바닥 색 오류: " + i + "," + j);
          }
        }
      }
      for (const link of d.links ?? []) for (const [, , , , , x, y, w, h] of patches) {
        expect(x + w <= link.x * TILE || y + h <= link.y * TILE || x >= (link.x + 1) * TILE || y >= (link.y + 1) * TILE).toBe(true);
      }
    }
  });
});
