// 밤 불빛: 밤 어둠 덧씌움(timePeriod.tintFor) 위에 따뜻한 빛을 얹어 불빛 자리만 밝게 남긴다. 불빛 자리는 서버 world.json 의 lights(월드 칸 좌표).
export interface NightLight {
  x: number;
  y: number;
  r: number;
  k: "win" | "door" | "lamp";
}

const COLOR: Record<NightLight["k"], [number, number, number]> = {
  win: [255, 214, 120],
  door: [255, 200, 110],
  lamp: [255, 236, 170],
};

/** 화면 안에 걸치는 불빛만 골라 카메라(camX, camY, px) 기준으로 그린다. ctx 는 CSS 픽셀 기준(setTransform 적용 후). */
export function drawNightLights(ctx: CanvasRenderingContext2D, lights: readonly NightLight[], T: number, camX: number, camY: number, cw: number, ch: number): void {
  ctx.clearRect(0, 0, cw, ch);
  ctx.globalCompositeOperation = "lighter";
  for (const l of lights) {
    const cx = l.x * T - camX;
    const cy = l.y * T - camY;
    const rad = l.r * T;
    if (cx + rad < 0 || cx - rad > cw || cy + rad < 0 || cy - rad > ch) continue;
    const [r, g, b] = COLOR[l.k];
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    grad.addColorStop(0, `rgba(${r},${g},${b},0.75)`);
    grad.addColorStop(0.45, `rgba(${r},${g},${b},0.32)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  ctx.globalCompositeOperation = "source-over";
}
