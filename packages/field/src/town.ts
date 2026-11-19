// 샘플 마을 장면(팔레트만으로 구성)과 충돌 지도 계산. 순수 데이터·함수.
import { PALETTE, type Collision, type ObjectDef, type PaletteId } from "./palette.js";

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
}
export interface LedgePlaced {
  id: PaletteId;
  x: number;
  y: number;
  /** 타일셋(outside) 칸 */
  col: number;
  row: number;
  flip: boolean;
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

/** 충돌 문자: . 걷기, # 막힘, g 풀숲, ~ 물, D 건물 문(들어가는 칸), v 턱(아래로만), < 턱(왼쪽으로만), > 턱(오른쪽으로만) */
export function buildCollision(scene: TownScene): string[] {
  const grid: string[][] = Array.from({ length: scene.h }, () => Array<string>(scene.w).fill("."));
  const ch = (c: Collision) =>
    c === "walk" ? "." : c === "block" ? "#" : c === "grass" ? "g" : c === "ledgeDown" ? "v" : c === "ledgeLeft" ? "<" : c === "ledgeRight" ? ">" : "~";
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < scene.w && y < scene.h;
  const set = (x: number, y: number, c: string) => {
    if (inside(x, y)) grid[y]![x] = c;
  };
  for (let y = 0; y < scene.h; y++)
    for (let x = 0; x < scene.w; x++) {
      const g = PALETTE[scene.ground[y]![x]!];
      if (g.type === "ground") set(x, y, ch(g.collision));
      const a = scene.auto[y]![x];
      if (a) {
        const d = PALETTE[a];
        if (d.type === "autotile") set(x, y, ch(d.collision));
      }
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
    if (d.door) set(p.x + d.door.x, p.y + d.door.y, "D");
  }
  return grid.map((r) => r.join(""));
}
