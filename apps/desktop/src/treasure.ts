// 이스터에그 ④ 보물찾기: 단서 칸을 바라보고 A. 어느 칸이 차례인지·보상 판정은 모두 서버가 한다(treasure_search). 앱은 바라보는 칸을 찾고 문장만 보여 준다.
import { TREASURE_CLUES, TREASURE_SPOTS, TREASURE_STEPS, type TreasureSearchResponse } from "@kant/shared";
import type { Dir } from "@kant/field";

const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

type MapPos = { id: string; x: number; y: number };

/** 조사 칸의 월드 칸 좌표 목록(지도를 못 찾으면 null). */
export function treasureCells(maps: readonly MapPos[] | undefined): ({ x: number; y: number } | null)[] {
  return TREASURE_SPOTS.map((s) => {
    const m = maps?.find((mm) => mm.id === s.map);
    return m ? { x: m.x + s.x, y: m.y + s.y } : null;
  });
}

/** 바로 앞 칸, 또는 내가 서 있는 칸이 조사 칸이면 그 번호(0~6), 아니면 null(칸 위에 올라선 채 A 를 눌러도 된다). */
export function treasureInFront(maps: readonly MapPos[] | undefined, me: { x: number; y: number; facing: Dir }): number | null {
  const [dx, dy] = STEP[me.facing];
  const cells = treasureCells(maps);
  const i = cells.findIndex((c) => c && c.x === me.x + dx && c.y === me.y + dy);
  if (i >= 0) return i;
  const j = cells.findIndex((c) => c && c.x === me.x && c.y === me.y);
  return j < 0 ? null : j;
}

/** 조사 결과 → 보여 줄 말(nothing 은 null: 아무 반응 없음). */
export function treasureText(r: Pick<TreasureSearchResponse, "status" | "spot" | "reward">): string | null {
  if (r.status === "nothing") return null;
  if (r.status === "again") return r.spot === TREASURE_STEPS - 1 ? "상자가 있던 자리다. 보물은 이미 찾았다." : TREASURE_CLUES[r.spot] ?? null;
  const clue = TREASURE_CLUES[r.spot] ?? "";
  return r.reward ? `${clue} 뮤${r.reward.mew.shiny ? "(이로치!)" : ""} Lv.${r.reward.mew.level}와 알을 받았다! (알은 가방에서 부화시킬 수 있다. 반짝이는 무언가가 태어날 것 같다.)` : clue;
}

const ERRORS: Record<string, string> = {
  too_far: "조금 더 가까이 가야 한다.",
  battle_active: "지금은 살펴볼 수 없다.",
  duel_active: "지금은 살펴볼 수 없다.",
  trade_active: "지금은 살펴볼 수 없다.",
};
export const treasureError = (e: unknown): string => ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";

/** 가방 '보물 지도' 줄: 찾은 단서마다 한 줄(1 = 표지판 단서 …). */
export function treasureMapEntries(progress: number): { id: string; nameKo: string; desc: string }[] {
  const n = Math.min(progress, TREASURE_STEPS - 1);
  return Array.from({ length: n }, (_, i) => ({ id: `treasure-map-${i + 1}`, nameKo: `보물 지도 단서 ${i + 1}`, desc: TREASURE_CLUES[i]! }));
}

/** 지금 차례인 칸이 내 위치에서 이 거리(맨해튼) 안이면 반짝인다. */
export const TREASURE_SPARKLE_RANGE = 5;

/**
 * 반짝일 칸(월드 칸 좌표): 지금 차례인 칸(번호 = progress)이 1~6번이고 내 위치에서 5칸 안일 때만.
 * 0번(광장 표지판)은 눈에 보이니 반짝이지 않고, 끝났으면(progress ≥ 7) 없다. 나에게만 보이며 서버에는 아무것도 묻지 않는다.
 */
export function sparkleCell(maps: readonly MapPos[] | undefined, progress: number, me: { x: number; y: number }): { x: number; y: number } | null {
  if (!Number.isInteger(progress) || progress < 1 || progress >= TREASURE_STEPS) return null;
  const c = treasureCells(maps)[progress];
  if (!c) return null;
  return Math.abs(c.x - me.x) + Math.abs(c.y - me.y) <= TREASURE_SPARKLE_RANGE ? c : null;
}

/** 1초에 한 번쯤 깜박이는 반짝임(원작 숨은 아이템 느낌). 잘 보이도록 은은한 빛 번짐 + 테두리 있는 큰 별이고, 완전히 꺼지지 않고(밝기 0.4~1) 맥박처럼 커졌다 작아진다. 중심 (cx, cy) 는 CSS 픽셀, T 는 칸 크기. */
export function drawSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, T: number, ms: number): void {
  const ph = (ms % 1000) / 1000;
  const pulse = Math.sin(ph * Math.PI) ** 2; // 0 → 1 → 0
  const a = 0.4 + 0.6 * pulse;
  const r = T * (0.38 + 0.2 * pulse);
  ctx.save();
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.6);
  g.addColorStop(0, `rgba(255,248,170,${0.55 * a})`);
  g.addColorStop(1, "rgba(255,248,170,0)");
  ctx.fillStyle = g;
  ctx.fillRect(cx - r * 1.6, cy - r * 1.6, r * 3.2, r * 3.2);
  ctx.globalAlpha = a;
  ctx.beginPath();
  const k = 0.24;
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * k, cy - r * k);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx + r * k, cy + r * k);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * k, cy + r * k);
  ctx.lineTo(cx - r, cy);
  ctx.lineTo(cx - r * k, cy - r * k);
  ctx.closePath();
  ctx.fillStyle = "#fffbd0";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#d8a21a";
  ctx.stroke();
  ctx.restore();
}
