// 건물 안(새싹탑 등) 줍기 칸의 화면 쪽 순수 도우미. 서버가 id 로 계정당 한 번만 주고, 여기서는 그린다.
import { INTERIORS, type InteriorKind } from "@kant/shared";

/** 이 방의 줍기 칸(items.cells) 중 id 가 있고 이미 주운 것의 번호 */
export function pickedCellIndexes(kind: InteriorKind | undefined, taken: ReadonlySet<string>): number[] {
  if (!kind) return [];
  return (INTERIORS[kind].items?.cells ?? []).flatMap((c, i) => (c.id && taken.has(c.id) ? [i] : []));
}

/** 그림 없는 줍기 칸에 그리는 작은 몬스터볼(칸 안 아래쪽) */
export function drawPickupBall(ctx: CanvasRenderingContext2D, px: number, py: number, tile: number): void {
  const r = tile * 0.3;
  const cx = px + tile / 2;
  const cy = py + tile * 0.62;
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.9, r * 1.0, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e23a3a";
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#f4f4f4";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI);
  ctx.fill();
  ctx.strokeStyle = "#202020";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.moveTo(cx - r, cy);
  ctx.lineTo(cx + r, cy);
  ctx.stroke();
  ctx.fillStyle = "#f4f4f4";
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}
