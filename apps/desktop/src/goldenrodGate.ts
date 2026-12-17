import { INTERIORS } from "@kant/shared";
import type { WarpCell } from "./warp";
import type { InteriorState } from "./ui";

// 좌표는 월드 내보내기에 붙는 테두리와 무관하게, 각 면의 왼쪽부터 셈한다.
// 매트는 위·아래 출구마다 세 칸. 중간에 옆으로 걸었다면 나가는 열을 따른다.
const room = INTERIORS.gateNorth;
const north = room.rows.findIndex((r) => r.includes("m"));
const south = room.rows.length - 1;
const lanes = (warps: readonly WarpCell[], dir: "up" | "down") =>
  warps.filter((w) => w.via === "gateNorth" && w.dir === dir).sort((a, b) => a.x - b.x);

export function enterNorthGate(warps: readonly WarpCell[], from: WarpCell): InteriorState | null {
  const { x, y, dir } = from;
  if (from.via !== "gateNorth" || (dir !== "up" && dir !== "down")) return null;
  const lane = lanes(warps, dir).findIndex((w) => w.x === x && w.y === y);
  const mat = dir === "up" ? south : north;
  const col = room.rows[mat]!.indexOf("m") + lane;
  if (lane < 0 || room.rows[mat]![col] !== "m") return null;
  return {
    kind: "gateNorth", name: "금빛 북문", door: { x, y },
    arrive: { x: col, y: mat + (dir === "up" ? -1 : 1), dir },
  };
}

export function exitNorthGate(warps: readonly WarpCell[], mat: { x: number; y: number }): WarpCell | undefined {
  if (room.rows[mat.y]?.[mat.x] !== "m") return;
  return lanes(warps, mat.y === north ? "up" : "down")[mat.x - room.rows[mat.y]!.indexOf("m")];
}
