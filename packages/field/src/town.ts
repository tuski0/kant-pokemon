// 샘플 마을 장면(팔레트만으로 구성)과 충돌 지도 계산. 순수 데이터·함수.
import { PALETTE, type Collision, type ObjectDef, type PaletteId, type Rect, type SheetId } from "./palette.js";

export interface Placed {
  id: PaletteId;
  /** region(그림 범위) 왼쪽 위 칸 */
  x: number;
  y: number;
}
export interface StretchPlaced {
  id: PaletteId;
  x: number;
  y: number;
  w: number;
  h: number;
}
/**
 * 원작 지도 그림을 바닥 그림으로 그대로 쓰는 영역(지도 `bg:` 줄). file 은 data/assets/ 기준 PNG, (sx,sy) 는 그 그림에서 이 영역 (0,0) 칸의 왼쪽 위 픽셀(16px 칸 기준),
 * (x,y,w,h) 는 장면 칸 좌표. 그림은 칸마다 정수 2배(32px)로 그려 타일 바닥·오토타일·바위 단 그림 위를 덮고, 오브젝트는 그 위에 그려진다.
 */
export interface BgPlaced {
  file: string;
  sx: number;
  sy: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TownScene {
  w: number;
  h: number;
  /** 바닥 칸(기본 grass) */
  ground: PaletteId[][];
  /** 오토타일 칸: 같은 id끼리 이어 그린다. 지도 밖은 같은 땅으로 본다. */
  auto: (PaletteId | null)[][];
  decals: { id: PaletteId; x: number; y: number }[];
  stretches: StretchPlaced[];
  objects: Placed[];
  /** 턱 칸(그림 조각까지 정해진 것). 없으면 빈 배열 */
  ledges?: LedgePlaced[];
  /** 높이층 0~3(칸마다). 없으면 모두 0. 높이가 다른 이웃 칸 사이는 걸을 수 없고(계단·턱·문 제외), 높은 단의 남쪽 가장자리는 벽면이 된다. */
  heights?: number[][];
  /** 원작 그림을 바닥으로 쓰는 영역(없으면 빈 배열). 충돌·높이는 ground·heights 가 따로 정한다. */
  bgs?: BgPlaced[];
}
export interface LedgePlaced {
  id: PaletteId;
  x: number;
  y: number;
  /** 타일셋(outside) 칸 */
  col: number;
  row: number;
  flip: boolean;
  source?: { sheet: SheetId; rect: Rect };
}

export function sampleTown(): TownScene {
  const W = 38;
  const H = 24;
  const ground: PaletteId[][] = Array.from({ length: H }, () => Array<PaletteId>(W).fill("grass"));
  const auto: (PaletteId | null)[][] = Array.from({ length: H }, () => Array<PaletteId | null>(W).fill(null));
  const decals: TownScene["decals"] = [];
  const stretches: StretchPlaced[] = [];
  const objects: Placed[] = [];

  // 길: 큰길 가로 2줄 + 건물 문마다 세로 길 + 아래쪽 출구
  const doorXs = [3, 9, 14, 23, 29];
  for (let x = 3; x <= 34; x++) for (const y of [14, 15]) auto[y]![x] = "dirtPath";
  for (const dx of doorXs) for (let y = 11; y <= 13; y++) if (!(dx === 9)) auto[y]![dx] = "dirtPath";
  for (let y = 16; y < H; y++) for (const x of [17, 18]) auto[y]![x] = "dirtPath";
  // 센터 앞은 포장 광장
  for (let y = 11; y <= 13; y++) for (let x = 8; x <= 10; x++) ground[y]![x] = "townPaving";

  // 풀숲(야생), 모래 땅
  for (let y = 16; y <= 19; y++) for (let x = 22; x <= 30; x++) auto[y]![x] = "tallGrass";
  for (let y = 16; y <= 19; y++) for (let x = 32; x <= 35; x++) ground[y]![x] = "sand";

  // 건물
  objects.push({ id: "houseRed", x: 2, y: 5 });
  objects.push({ id: "center", x: 8, y: 5 });
  objects.push({ id: "shop", x: 13, y: 5 });
  objects.push({ id: "gym", x: 19, y: 4 });
  objects.push({ id: "houseRedWide", x: 28, y: 6 });

  // 연못
  stretches.push({ id: "pond", x: 3, y: 16, w: 7, h: 4 });

  // 소품
  objects.push({ id: "sign", x: 16, y: 16 });
  objects.push({ id: "boulder", x: 11, y: 17 });
  objects.push({ id: "boulder", x: 20, y: 19 });
  for (let x = 12; x <= 15; x++) objects.push({ id: "fenceH", x, y: 19 });
  for (const [x, y] of [[12, 16], [13, 18], [20, 17], [21, 18], [31, 17]] as const) decals.push({ id: "flowers", x, y });
  for (const [x, y] of [[11, 18], [19, 16], [33, 20]] as const) decals.push({ id: "flowerWhite", x, y });
  for (const [x, y] of [[10, 16], [14, 17], [20, 16], [21, 19], [34, 20]] as const) decals.push({ id: "tuft", x, y });
  decals.push({ id: "tuftDark", x: 15, y: 18 });

  // 가장자리 숲: 위 한 줄, 좌우 세로줄, 아래 줄(출구 칸 비움)
  const tree = (fx: number, fy: number) => objects.push({ id: "tree", x: fx - 1, y: fy - 2 });
  for (let x = 0; x <= 36; x += 2) tree(x, 2);
  for (let y = 4; y <= 22; y += 2) {
    tree(0, y);
    tree(36, y);
  }
  for (let x = 2; x <= 34; x += 2) if (x !== 16 && x !== 18) tree(x, 22);

  return { w: W, h: H, ground, auto, decals, stretches, objects };
}

/** 칸의 높이(범위 밖·heights 없음은 0). */
export function heightAt(scene: Pick<TownScene, "heights">, x: number, y: number): number {
  return scene.heights?.[y]?.[x] ?? 0;
}

export type WallKind = "top" | "foot";

/**
 * 벽면 칸 계산. 높은 단의 남쪽 가장자리: 아래 칸이 더 낮은 칸이 발치(foot), 그 바로 위 같은 높이 칸이 윗줄(top). 벽면은 2칸 높이다.
 * 계단·턱 칸은 벽이 아니고(그 칸 자체가 길이므로), 그 칸 위는 벽 윗줄이 되지 않는다. 지도 아래 가장자리 칸은 발치가 되지 않는다.
 */
export function wallKinds(scene: TownScene): (WallKind | null)[][] {
  const special = new Set<string>();
  for (let y = 0; y < scene.h; y++)
    for (let x = 0; x < scene.w; x++) {
      const g = PALETTE[scene.ground[y]![x]!];
      if (g.type === "stair") special.add(`${x},${y}`);
    }
  for (const l of scene.ledges ?? []) special.add(`${l.x},${l.y}`);
  const isSpecial = (x: number, y: number) => special.has(`${x},${y}`);
  const foot = (x: number, y: number) => y + 1 < scene.h && !isSpecial(x, y) && heightAt(scene, x, y) > heightAt(scene, x, y + 1);
  const out: (WallKind | null)[][] = Array.from({ length: scene.h }, () => Array<WallKind | null>(scene.w).fill(null));
  for (let y = 0; y < scene.h; y++)
    for (let x = 0; x < scene.w; x++) {
      if (foot(x, y)) out[y]![x] = "foot";
      else if (!isSpecial(x, y) && y + 1 < scene.h && heightAt(scene, x, y) === heightAt(scene, x, y + 1) && foot(x, y + 1)) out[y]![x] = "top";
    }
  return out;
}

/** 충돌 문자: . 걷기, # 막힘, g 풀숲, ~ 물, D 건물 문(들어가는 칸), v 턱(아래로만), < 턱(왼쪽으로만), > 턱(오른쪽으로만), ^ 계단(위아래로만 높이 1 차이 이동). 높이층·벽면은 heights 와 wallKinds 가 따로 정한다(벽면 칸은 # 로 들어간다) */
export function buildCollision(scene: TownScene): string[] {
  const grid: string[][] = Array.from({ length: scene.h }, () => Array<string>(scene.w).fill("."));
  const ch = (c: Collision) =>
    c === "walk" ? "." : c === "block" ? "#" : c === "grass" ? "g" : c === "ledgeDown" ? "v" : c === "ledgeLeft" ? "<" : c === "ledgeRight" ? ">" : c === "stair" ? "^" : "~";
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < scene.w && y < scene.h;
  const set = (x: number, y: number, c: string) => {
    if (inside(x, y)) grid[y]![x] = c;
  };
  for (let y = 0; y < scene.h; y++)
    for (let x = 0; x < scene.w; x++) {
      const g = PALETTE[scene.ground[y]![x]!];
      if (g.type === "ground" || g.type === "rockFloor" || g.type === "stair") set(x, y, ch(g.collision));
      const a = scene.auto[y]![x];
      if (a) {
        const d = PALETTE[a];
        if (d.type === "autotile") set(x, y, ch(d.collision));
      }
    }
  const walls = wallKinds(scene);
  for (let y = 0; y < scene.h; y++) for (let x = 0; x < scene.w; x++) {
    // 배경 그림 영역에는 벽 칸을 직접 그린다. 높이차는 이동만 제한한다.
    if (walls[y]![x] && !scene.bgs?.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)) set(x, y, "#");
  }
  for (const s of scene.stretches) {
    const d = PALETTE[s.id];
    if (d.type !== "stretch") continue;
    for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) set(s.x + i, s.y + j, ch(d.collision));
  }
  for (const l of scene.ledges ?? []) {
    const d = PALETTE[l.id];
    if (d.type === "ledge") set(l.x, l.y, ch(d.collision));
  }
  for (const p of scene.objects) {
    const d = PALETTE[p.id] as ObjectDef;
    const c = ch(d.collision ?? "block");
    for (let j = 0; j < d.footprint.h; j++)
      for (let i = 0; i < d.footprint.w; i++) set(p.x + d.footprint.x + i, p.y + d.footprint.y + j, c);
    if (d.passage) for (let y = 0; y < d.passage.h; y++) for (let x = 0; x < d.passage.w; x++) set(p.x + d.passage.x + x, p.y + d.passage.y + y, ".");
    if (d.door) set(p.x + d.door.x, p.y + d.door.y, "D");
  }
  return grid.map((r) => r.join(""));
}
