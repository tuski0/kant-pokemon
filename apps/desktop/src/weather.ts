// 날씨 덧씌움(보기만): 눈·비·안개 입자를 캔버스 하나에 그린다. 입자 위치는 순수 함수(시각 → 위치)라 상태가 없고, 갱신은 초당 20번 이하.
import { rainAmount } from "@kant/shared";

export type WeatherKind = "snow" | "rain-cycle" | "fog";
export const WEATHER_FRAME_MS = 50; // 초당 20번

const N: Record<WeatherKind, number> = { snow: 90, "rain-cycle": 110, fog: 6 };
/** 0~1 의사 난수(입자 번호 + 씨앗). */
const rnd = (i: number, seed: number): number => {
  const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** 이 날씨가 지금 얼마나 보이는지 0~1. 눈·안개는 늘 1, 비는 주기에 따라(서버 시각 기준). */
export function weatherAmount(kind: WeatherKind, syncedMs: number): number {
  return kind === "rain-cycle" ? rainAmount(syncedMs) : 1;
}

/** ctx 는 CSS 픽셀 기준. 한 프레임을 그린다(amount 0 이면 지우기만). */
export function drawWeather(ctx: CanvasRenderingContext2D, kind: WeatherKind, w: number, h: number, ms: number, amount: number): void {
  ctx.clearRect(0, 0, w, h);
  if (amount <= 0) return;
  const t = ms / 1000;
  const n = Math.ceil(N[kind] * (kind === "rain-cycle" ? amount : 1));
  if (kind === "snow") {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (let i = 0; i < n; i++) {
      const speed = 22 + rnd(i, 1) * 26; // px/s
      const x = ((rnd(i, 2) * w + Math.sin(t * 0.8 + i) * 14 + t * 8) % w + w) % w;
      const y = ((rnd(i, 3) * h + t * speed) % h + h) % h;
      const r = 1 + rnd(i, 4) * 1.6;
      ctx.fillRect(Math.round(x), Math.round(y), r, r);
    }
  } else if (kind === "rain-cycle") {
    ctx.strokeStyle = `rgba(190,210,255,${0.35 + 0.25 * amount})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const speed = 420 + rnd(i, 1) * 200;
      const x = (((rnd(i, 2) * (w + 80) + t * 90) % (w + 80)) + (w + 80)) % (w + 80) - 40;
      const y = ((rnd(i, 3) * h + t * speed) % h + h) % h;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y + 11);
    }
    ctx.stroke();
    // 비 오는 동안 화면을 조금 어둡게
    ctx.fillStyle = `rgba(20,30,60,${0.12 * amount})`;
    ctx.fillRect(0, 0, w, h);
  } else {
    // 안개: 큰 흐린 덩어리가 천천히 가로로 흐른다
    for (let i = 0; i < n; i++) {
      const r = Math.max(w, h) * (0.35 + rnd(i, 1) * 0.3);
      const x = ((rnd(i, 2) * (w + r * 2) + t * (6 + rnd(i, 3) * 8)) % (w + r * 2)) - r;
      const y = rnd(i, 4) * h;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(235,242,248,0.22)");
      g.addColorStop(1, "rgba(235,242,248,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.fillStyle = "rgba(225,235,242,0.08)";
    ctx.fillRect(0, 0, w, h);
  }
}
