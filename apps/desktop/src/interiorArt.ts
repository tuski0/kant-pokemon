// 센터·상점 실내 그림(DS 4세대 느낌). 사각형 채우기만 써서 canvas 와 시험용 픽셀 버퍼 양쪽에서 같은 그림이 나온다.
// 칸 격자·충돌은 shared/interiors.ts 가 정하고, 여기서는 글자별로 그리기만 한다. 색은 모두 #rrggbb.
import type { InteriorDef } from "@kant/shared";

export const TILE = 24;

export interface RectCtx {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect(x: number, y: number, w: number, h: number): void;
}

const rect = (c: RectCtx, col: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = col;
  c.fillRect(x, y, w, h);
};

/** 각진 원(안티앨리어싱 없음). */
const disc = (c: RectCtx, col: string, cx: number, cy: number, r: number) => {
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy + 0.25));
    rect(c, col, cx - half, cy + dy, half * 2 + 1, 1);
  }
};

const T = TILE;

/** 몬스터볼 모양(빨강 위, 흰 아래, 가운데 줄). */
function ball(c: RectCtx, cx: number, cy: number, r: number) {
  disc(c, "#3a3a46", cx, cy, r + 1);
  disc(c, "#f4f4f4", cx, cy, r);
  for (let dy = -r; dy < 0; dy++) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy + 0.25));
    rect(c, "#e24a40", cx - half, cy + dy, half * 2 + 1, 1);
  }
  rect(c, "#3a3a46", cx - r, cy, r * 2 + 1, 1);
  disc(c, "#f4f4f4", cx, cy, Math.max(1, Math.floor(r / 3)));
}

function plant(c: RectCtx, px: number, py: number) {
  rect(c, "#b4642f", px + 8, py + 16, 8, 6);
  rect(c, "#d07f43", px + 6, py + 13, 12, 4);
  rect(c, "#8f4c22", px + 8, py + 21, 8, 1);
  disc(c, "#2f8a45", px + 12, py + 7, 5);
  disc(c, "#3f9a4e", px + 7, py + 10, 4);
  disc(c, "#3f9a4e", px + 17, py + 10, 4);
  rect(c, "#6fcf7a", px + 10, py + 4, 3, 2);
  rect(c, "#6fcf7a", px + 5, py + 8, 2, 2);
}

function bookshelf(c: RectCtx, px: number, py: number) {
  rect(c, "#5f3b1c", px + 1, py - 8, 22, 31);
  const books = ["#d9534f", "#3b82c4", "#e8c020", "#3fa36a", "#8e5bb5"];
  for (let lv = 0; lv < 3; lv++) {
    const y = py - 6 + lv * 10;
    rect(c, "#a87038", px + 1, y + 8, 22, 2);
    for (let i = 0; i < 5; i++) rect(c, books[(i + lv * 2) % 5]!, px + 3 + i * 4, y + (i % 2), 3, 8 - (i % 2));
  }
  rect(c, "#a87038", px + 1, py - 8, 22, 1);
}

function pcTerminal(c: RectCtx, px: number, py: number) {
  rect(c, "#e5dccb", px + 1, py + 12, 22, 10);
  rect(c, "#c9bfa8", px + 1, py + 20, 22, 2);
  rect(c, "#3c4a5f", px + 4, py, 16, 13);
  rect(c, "#59c3e6", px + 6, py + 2, 12, 8);
  rect(c, "#bdeaf7", px + 7, py + 3, 4, 2);
  rect(c, "#7d8798", px + 10, py + 13, 4, 2);
  rect(c, "#c3bcab", px + 5, py + 16, 14, 4);
  for (let i = 0; i < 4; i++) rect(c, "#8e8878", px + 6 + i * 3, py + 17, 2, 2);
}

function recoveryMachine(c: RectCtx, px: number, py: number) {
  // 두 칸 너비. 둥근 장치 위에 몬스터볼이 놓여 있다.
  rect(c, "#f3efe4", px + 2, py + 4, 44, 18);
  rect(c, "#d8cfb4", px + 2, py + 20, 44, 2);
  rect(c, "#e8873a", px + 2, py + 16, 44, 3);
  rect(c, "#9aa6b3", px + 6, py - 2, 36, 8);
  rect(c, "#c4ced9", px + 6, py - 2, 36, 2);
  for (let i = 0; i < 3; i++) ball(c, px + 13 + i * 11, py + 2, 3);
  rect(c, "#59c3e6", px + 18, py + 9, 12, 5);
  rect(c, "#bdeaf7", px + 19, py + 10, 4, 1);
}

function counterTile(c: RectCtx, px: number, py: number, left: boolean, right: boolean, shop: boolean) {
  const top = shop ? "#c89558" : "#fbf5e3";
  const front = shop ? "#9b6a38" : "#efe2bf";
  const stripe = shop ? "#e0b070" : "#e8973f";
  const shadow = shop ? "#6f4b2a" : "#c9b98f";
  rect(c, top, px, py + 4, T, 8);
  rect(c, shop ? "#dcae70" : "#ffffff", px, py + 4, T, 1);
  rect(c, front, px, py + 12, T, 9);
  rect(c, stripe, px, py + 15, T, 3);
  rect(c, shadow, px, py + 21, T, 3);
  if (left) rect(c, shadow, px, py + 4, 1, 20);
  if (right) rect(c, shadow, px + T - 1, py + 4, 1, 20);
}

function stairs(c: RectCtx, px: number, py: number) {
  // 위로 올라가는 계단(두 칸 높이).
  rect(c, "#3a2216", px + 1, py, 22, 48);
  for (let i = 0; i < 6; i++) {
    rect(c, "#8a5c3a", px + 2, py + i * 8 + 1, 20, 5);
    rect(c, "#a87450", px + 2, py + i * 8 + 1, 20, 1);
  }
  rect(c, "#d9a05a", px + 1, py, 2, 48);
  rect(c, "#d9a05a", px + 21, py, 2, 48);
}

function cushion(c: RectCtx, px: number, py: number) {
  rect(c, "#b9577a", px + 6, py + 19, 12, 2);
  disc(c, "#d96b93", px + 12, py + 14, 8);
  disc(c, "#f08fb0", px + 12, py + 12, 6);
  rect(c, "#fbc4d6", px + 8, py + 8, 4, 2);
}

function glassTable(c: RectCtx, px: number, py: number) {
  rect(c, "#6ea9c2", px + 4, py + 18, 2, 5);
  rect(c, "#6ea9c2", px + 42, py + 18, 2, 5);
  rect(c, "#8fc6dc", px + 1, py + 5, 46, 12);
  rect(c, "#cdeefa", px + 2, py + 6, 44, 10);
  rect(c, "#9fd3e8", px + 2, py + 16, 44, 3);
  rect(c, "#ffffff", px + 6, py + 7, 8, 1);
  rect(c, "#ffffff", px + 9, py + 9, 4, 1);
  rect(c, "#ffffff", px + 30, py + 8, 8, 1);
}

function mat(c: RectCtx, px: number, py: number, leftEdge: boolean, rightEdge: boolean) {
  rect(c, "#c96a22", px, py + 1, T, T - 1);
  rect(c, "#f09a4a", px + (leftEdge ? 2 : 0), py + 3, T - (leftEdge ? 2 : 0) - (rightEdge ? 2 : 0), T - 5);
  rect(c, "#f8b66e", px + (leftEdge ? 2 : 0), py + 3, T - (leftEdge ? 2 : 0) - (rightEdge ? 2 : 0), 1);
}

function shelf(c: RectCtx, px: number, py: number) {
  rect(c, "#5f3b1c", px, py + 1, T, T - 2);
  rect(c, "#7a5230", px + 1, py + 2, T - 2, T - 4);
  const cols = ["#e4504a", "#3b82c4", "#e8c020", "#3fa36a", "#f4f4f4"];
  for (let r = 0; r < 2; r++) {
    const y = py + 3 + r * 10;
    for (let i = 0; i < 4; i++) {
      rect(c, cols[(i + r * 2) % 5]!, px + 3 + i * 5, y, 4, 6);
      rect(c, "#ffffff", px + 3 + i * 5, y, 4, 1);
    }
    rect(c, "#a8743d", px + 1, y + 7, T - 2, 2);
  }
}

function drawWallsCenter(c: RectCtx, def: InteriorDef) {
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      if (def.rows[y]![x] !== "#") continue;
      const px = x * T;
      const py = y * T;
      if (y === 0) {
        rect(c, "#cf8140", px, py, T, T);
        rect(c, "#a8602b", px, py, T, 4);
      } else if (y === 1) {
        rect(c, "#e0a05a", px, py, T, 16);
        rect(c, "#8f4f22", px, py + 16, T, 2);
        rect(c, "#c97a3a", px, py + 18, T, 6);
      } else if (y === def.h - 1) {
        rect(c, "#8f4f22", px, py, T, T);
        rect(c, "#c97a3a", px, py, T, 3);
      } else {
        rect(c, "#c97a3a", px, py, T, T);
        rect(c, x === 0 ? "#8f4f22" : "#e0a05a", x === 0 ? px + T - 3 : px, py, 3, T);
      }
    }
  // 위 벽 장식: 창, 지도 포스터, 몬스터볼 마크
  rect(c, "#8f4f22", 2 * T + 3, 3, 2 * T - 6, 30);
  rect(c, "#cfeaf6", 2 * T + 5, 5, 2 * T - 10, 26);
  rect(c, "#ffffff", 2 * T + 7, 7, 8, 2);
  rect(c, "#8f4f22", 3 * T - 1, 5, 2, 26);
  rect(c, "#8f4f22", 2 * T + 5, 17, 2 * T - 10, 2);
  rect(c, "#f8f1da", 7 * T + 2, 5, 20, 26);
  rect(c, "#6dbf6a", 7 * T + 4, 7, 16, 22);
  rect(c, "#3f8f4a", 7 * T + 6, 12, 7, 7);
  rect(c, "#e8f6e0", 7 * T + 8, 22, 10, 1);
  rect(c, "#e8f6e0", 7 * T + 6, 9, 6, 1);
  ball(c, 5 * T, 12, 6);
}

function drawWallsShop(c: RectCtx, def: InteriorDef) {
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      if (def.rows[y]![x] !== "#") continue;
      const px = x * T;
      const py = y * T;
      if (y === 0) {
        rect(c, "#8c6038", px, py, T, T);
        rect(c, "#76502e", px + 11, py, 1, T);
        // 파란 차양 줄무늬
        for (let i = 0; i < 4; i++) rect(c, (x * 4 + i) % 2 === 0 ? "#3b7fc4" : "#f4f4f4", px + i * 6, py, 6, 12);
        rect(c, "#2a5f98", px, py + 12, T, 2);
      } else if (y === 1) {
        rect(c, "#b8864f", px, py, T, 18);
        rect(c, "#9b6a38", px + 11, py, 1, 18);
        rect(c, "#6f4b2a", px, py + 18, T, 6);
      } else if (y === def.h - 1) {
        rect(c, "#6f4b2a", px, py, T, T);
        rect(c, "#9b6a38", px, py, T, 3);
      } else {
        rect(c, "#9b6a38", px, py, T, T);
        rect(c, x === 0 ? "#6f4b2a" : "#b8864f", x === 0 ? px + T - 3 : px, py, 3, T);
      }
    }
  ball(c, 5 * T, 31, 5);
}

/** 방 전체를 (0,0)부터 def.w*T x def.h*T 크기로 그린다. */
export function drawInterior(c: RectCtx, def: InteriorDef): void {
  const shop = def.kind === "shop";
  const floorA = shop ? "#efe7cf" : "#f7edc6";
  const floorB = shop ? "#d9cca8" : "#f1e3b4";
  const grout = shop ? "#c9bb94" : "#e6d598";
  // 바닥
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      if (def.rows[y]![x] === "#") continue;
      rect(c, (x + y) % 2 === 0 ? floorA : floorB, x * T, y * T, T, T);
      rect(c, grout, x * T + T - 1, y * T, 1, T);
      rect(c, grout, x * T, y * T + T - 1, T, 1);
    }
  // 센터: 바닥 가운데 은은한 주황 원과 하트
  if (!shop) {
    const cx = 5 * T;
    const cy = 5 * T + 12;
    disc(c, "#f5cf92", cx, cy, 38);
    disc(c, "#f9e4b8", cx, cy, 35);
    disc(c, "#f5cf92", cx, cy, 30);
    disc(c, "#f9e4b8", cx, cy, 28);
    const hc = "#f0a870";
    disc(c, hc, cx - 7, cy - 4, 7);
    disc(c, hc, cx + 7, cy - 4, 7);
    for (let i = 0; i < 14; i++) rect(c, hc, cx - 14 + i, cy - 1 + i, 28 - i * 2, 1);
  }
  if (shop) drawWallsShop(c, def);
  else drawWallsCenter(c, def);
  // 위 벽 아래 그림자
  rect(c, "#d9c88a", 0, 2 * T, def.w * T, 2);
  // 소품(위에서 아래 줄 순서로 그려 앞 물건이 뒤 물건을 가린다)
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      const ch = def.rows[y]![x]!;
      const px = x * T;
      const py = y * T;
      const at = (dx: number) => def.rows[y]![x + dx];
      switch (ch) {
        case "P": plant(c, px, py); break;
        case "B": bookshelf(c, px, py); break;
        case "T": pcTerminal(c, px, py); break;
        case "M": if (at(-1) !== "M") recoveryMachine(c, px, py); break;
        case "c": counterTile(c, px, py, at(-1) !== "c", at(1) !== "c", shop); break;
        case "S": if (def.rows[y - 1]?.[x] !== "S") stairs(c, px, py); break;
        case "o": cushion(c, px, py); break;
        case "g": if (at(-1) !== "g") glassTable(c, px, py); break;
        case "m": mat(c, px, py, at(-1) !== "m", at(1) !== "m"); break;
        case "s": shelf(c, px, py); break;
        default: break;
      }
    }
}
