// 날씨 덧씌움(보기만): 눈·비·안개 입자를 캔버스 하나에 그린다. 입자 위치는 순수 함수(시각 → 위치)라 상태가 없고, 갱신은 초당 20번 이하.
import { rainAmount } from "@kant/shared";

export type WeatherKind = "snow" | "rain-cycle" | "fog";
/** 그릴 수 있는 덧씌움. fireworks 는 지도 `weather:` 줄이 아니라 새해 당일 광장에만 앱이 덧씌운다(eventNpc.effectiveWeather). */
export type OverlayKind = WeatherKind | "fireworks";
export const WEATHER_FRAME_MS = 50; // 초당 20번

const N: Record<OverlayKind, number> = { snow: 90, "rain-cycle": 110, fog: 6, fireworks: 3 };
/** 0~1 의사 난수(입자 번호 + 씨앗). */
const rnd = (i: number, seed: number): number => {
  const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** 이 날씨가 지금 얼마나 보이는지 0~1. 눈·안개는 늘 1, 비는 주기에 따라(서버 시각 기준). */
export function weatherAmount(kind: OverlayKind, syncedMs: number): number {
  return kind === "rain-cycle" ? rainAmount(syncedMs) : 1;
}

/** ctx 는 CSS 픽셀 기준. 한 프레임을 그린다(amount 0 이면 지우기만). */
export function drawWeather(ctx: CanvasRenderingContext2D, kind: OverlayKind, w: number, h: number, ms: number, amount: number): void {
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
  } else if (kind === "fireworks") {
    drawFireworks(ctx, w, h, t, amount);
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

/**
 * 불꽃: 터지는 불꽃 3개가 시간차로 계속 돈다. 위치는 순수 함수(시각 → 입자)라 상태가 없고 화면 갱신은 날씨 층의 20fps 에 얹힌다.
 * amount(0~1)가 투명도라서 낮에는 약하게(호출하는 쪽이 정한다), 밤에는 또렷하다.
 */
const BURST_S = 3.6;
const BURST_PARTICLES = 26;
function drawFireworks(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, amount: number): void {
  for (let b = 0; b < N.fireworks; b++) {
    const local = t - b * (BURST_S / N.fireworks);
    const cycle = Math.floor(local / BURST_S);
    const p = (local - cycle * BURST_S) / BURST_S; // 0~1
    const seed = cycle * 7 + b;
    const cx = w * (0.12 + 0.76 * rnd(seed, 11));
    const cy = h * (0.14 + 0.32 * rnd(seed, 12));
    const hue = Math.floor(rnd(seed, 13) * 360);
    if (p < 0.18) {
      // 올라가는 불꽃
      const y = h - (h - cy) * (p / 0.18);
      ctx.fillStyle = `rgba(255,236,170,${0.8 * amount})`;
      ctx.fillRect(Math.round(cx), Math.round(y), 2, 6);
      continue;
    }
    const q = (p - 0.18) / 0.82; // 터진 뒤 0~1
    const radius = (52 + 38 * rnd(seed, 14)) * (1 - (1 - q) * (1 - q));
    const alpha = (q < 0.7 ? 1 : (1 - q) / 0.3) * amount;
    ctx.fillStyle = `hsla(${hue},95%,68%,${alpha})`;
    for (let k = 0; k < BURST_PARTICLES; k++) {
      const a = (k / BURST_PARTICLES) * Math.PI * 2 + rnd(seed, 15) * 6;
      const x = cx + Math.cos(a) * radius;
      const y = cy + Math.sin(a) * radius + q * q * 26;
      ctx.fillRect(Math.round(x), Math.round(y), 3, 3);
    }
  }
}
