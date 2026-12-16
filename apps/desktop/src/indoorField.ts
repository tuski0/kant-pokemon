import { areaMapAt, type AreaMap } from "./worldAreas";

/** An indoor field uses only its own part of the shared world canvas. */
export function beginIndoorField(
  ctx: Pick<CanvasRenderingContext2D, "fillStyle" | "fillRect" | "save" | "beginPath" | "rect" | "clip">,
  maps: AreaMap[],
  x: number,
  y: number,
  tile: number,
  camX: number,
  camY: number,
  width: number,
  height: number,
): AreaMap | null {
  const map = areaMapAt(maps, x, y);
  if (!map?.indoor) return null;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(map.x * tile - camX, map.y * tile - camY, map.w * tile, map.h * tile);
  ctx.clip();
  return map;
}

export function inFieldArea(map: AreaMap, x: number, y: number): boolean {
  return x >= map.x && y >= map.y && x < map.x + map.w && y < map.y + map.h;
}

/** Trees can have an upper-left anchor inside the cave, but their footprint outside. */
export function indoorObjectVisible(map: AreaMap, o: { id: string; x: number; y: number; b: number }): boolean {
  const footX = o.id === "tree" ? o.x + 1 : o.x;
  return inFieldArea(map, footX, o.b - 1);
}
