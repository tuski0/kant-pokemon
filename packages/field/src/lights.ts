// 밤 불빛 자리: 건물 종류(palette kind)와 배치 좌표에서 자동으로 구한다. 단위는 월드 칸(소수 가능), 앱이 칸 크기를 곱해 그린다.
import { PALETTE, type ObjectDef, type PaletteId } from "./palette.js";

export interface NightLight {
  /** 불빛 중심(월드 칸 좌표, 칸의 왼쪽 위가 정수) */
  x: number;
  y: number;
  /** 반지름(칸) */
  r: number;
  /** win = 창문, door = 문 앞, lamp = 가로등 */
  k: "win" | "door" | "lamp";
}

const LIT_KINDS = new Set(["house", "center", "shop", "gym", "lab"]);

/** 오브젝트 배치(월드 칸 좌표, x/y 는 그림 영역 왼쪽 위) 목록에서 불빛 목록을 만든다. 문이 없는 건물은 창문만. */
export function buildLights(objects: { id: PaletteId | string; x: number; y: number }[]): NightLight[] {
  const out: NightLight[] = [];
  for (const o of objects) {
    const d = (PALETTE as Record<string, unknown>)[o.id] as ObjectDef | undefined;
    if (!d || d.type !== "object" || d.invisible) continue;
    if (o.id === "streetLamp") {
      // 가로등 머리: 그림이 칸 위로 솟아 있다
      out.push({ x: o.x + 0.5, y: o.y - 0.9, r: 2.2, k: "lamp" });
      continue;
    }
    if (!LIT_KINDS.has(d.kind)) continue;
    const fp = d.footprint;
    const winY = d.door ? o.y + d.door.y - 0.6 : o.y + fp.y + fp.h * 0.6;
    const doorX = d.door ? o.x + d.door.x + 0.5 : null;
    // 창문: 막히는 영역 너비의 1/4·3/4 지점(문과 1.5칸 안이면 문 앞 불빛과 겹쳐서 뺀다)
    for (const f of [0.25, 0.75]) {
      const wx = o.x + fp.x + fp.w * f;
      if (doorX !== null && Math.abs(wx - doorX) < 1.5) continue;
      out.push({ x: wx, y: winY, r: 1.6, k: "win" });
    }
    if (d.door) out.push({ x: doorX!, y: o.y + d.door.y + 0.4, r: 2.0, k: "door" });
  }
  return out;
}
