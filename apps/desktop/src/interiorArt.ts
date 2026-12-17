// 센터·상점·금빛시티 시설 실내 그림(DS 4세대 느낌). 사각형 채우기만 써서 canvas 와 시험용 픽셀 버퍼 양쪽에서 같은 그림이 나온다.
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
  ball(c, (def.w / 2) * T, 31, 5);
}

/** 자갈 정원 위의 큰 회색 바위(2x2 칸, 48x48). */
function boulder(c: RectCtx, px: number, py: number) {
  rect(c, "#4a5068", px + 4, py + 38, 40, 6);
  rect(c, "#4a4c54", px + 3, py + 14, 42, 26);
  rect(c, "#4a4c54", px + 7, py + 8, 34, 8);
  rect(c, "#4a4c54", px + 11, py + 4, 26, 6);
  rect(c, "#8b8d96", px + 4, py + 15, 40, 24);
  rect(c, "#8b8d96", px + 8, py + 9, 32, 8);
  rect(c, "#8b8d96", px + 12, py + 5, 24, 6);
  rect(c, "#b4b6bf", px + 13, py + 6, 14, 3);
  rect(c, "#b4b6bf", px + 9, py + 10, 10, 4);
  rect(c, "#b4b6bf", px + 5, py + 16, 6, 10);
  rect(c, "#a2a4ad", px + 26, py + 12, 8, 3);
  rect(c, "#5d5f68", px + 5, py + 34, 38, 5);
  rect(c, "#5d5f68", px + 37, py + 16, 6, 19);
  rect(c, "#5d5f68", px + 22, py + 18, 2, 9);
  rect(c, "#5d5f68", px + 24, py + 26, 6, 2);
}

function statue(c: RectCtx, px: number, py: number) {
  // 받침대 위 회색 석상(바위 모양 머리)
  rect(c, "#6e7380", px + 3, py + 17, 18, 6);
  rect(c, "#9aa0ad", px + 3, py + 17, 18, 2);
  rect(c, "#4b505c", px + 3, py + 22, 18, 2);
  rect(c, "#868c99", px + 6, py + 6, 12, 12);
  rect(c, "#aeb4c0", px + 7, py + 4, 10, 4);
  rect(c, "#aeb4c0", px + 6, py + 7, 3, 8);
  rect(c, "#5d626e", px + 15, py + 8, 3, 10);
  rect(c, "#3a3e48", px + 9, py + 10, 2, 2);
  rect(c, "#3a3e48", px + 14, py + 10, 2, 2);
}

const hash2 = (x: number, y: number) => (Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663)) >>> 0;

/** 체육관(HGSS 니비체육관 느낌): 돌바닥 홀, 가운데 모래 길, 자갈 정원과 큰 바위, 안쪽 단상. 글자 뜻은 interiors.ts 참고. */
function drawGym(c: RectCtx, def: InteriorDef) {
  const at = (x: number, y: number) => def.rows[y]?.[x] ?? "W";
  // 바닥·정원·벽
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      const px = x * T;
      const py = y * T;
      const ch = at(x, y);
      if (ch === "W") {
        rect(c, "#8a6a3c", px, py, T, T);
        if (y === 0) {
          rect(c, "#e08a2e", px, py + T - 4, T, 3);
          rect(c, "#6f532c", px, py + T - 1, T, 1);
          rect(c, "#9c7a48", px, py, T, 2);
        } else if (y === def.h - 1) {
          rect(c, "#e08a2e", px, py, T, 3);
          rect(c, "#6f532c", px, py + 3, T, 1);
        } else if (x === 0) {
          rect(c, "#e08a2e", px + T - 4, py, 3, T);
          rect(c, "#6f532c", px + T - 1, py, 1, T);
        } else {
          rect(c, "#e08a2e", px + 1, py, 3, T);
          rect(c, "#6f532c", px, py, 1, T);
        }
        continue;
      }
      if (ch === "P") {
        rect(c, "#6d7391", px, py, T, T);
        for (let i = 0; i < 14; i++) {
          const h = hash2(x * 31 + i, y * 17 + i * 5);
          const gx = h % 22;
          const gy = (h >>> 8) % 22;
          rect(c, i % 3 === 0 ? "#585e7c" : "#9aa0c0", px + gx, py + gy, 2, 2);
        }
        continue;
      }
      if (ch === "s") {
        rect(c, "#d9c79a", px, py, T, T);
        for (let i = 0; i < 9; i++) {
          const h = hash2(x * 13 + i, y * 29 + i * 3);
          rect(c, i % 2 === 0 ? "#c4b180" : "#e9dbb4", px + (h % 23), py + ((h >>> 8) % 23), 1, 1);
        }
        continue;
      }
      // 돌바닥(g)과 계단·난간·석상 아래 바닥
      rect(c, y <= 2 ? "#aeb0b8" : "#9d9ea6", px, py, T, T);
      rect(c, y <= 2 ? "#9c9ea7" : "#8f9099", px + T - 1, py, 1, T);
      rect(c, y <= 2 ? "#9c9ea7" : "#8f9099", px, py + T - 1, T, 1);
      if (ch === "D") {
        rect(c, "#e6d9b0", px, py, T, T);
        for (let i = 0; i < 4; i++) {
          rect(c, "#cbb98a", px, py + i * 6 + 4, T, 2);
          rect(c, "#f3e9c8", px, py + i * 6, T, 1);
        }
      } else if (ch === "F") {
        rect(c, "#a85f1a", px + 15, py, 3, T);
        rect(c, "#e08a2e", px + 9, py, 6, T);
        rect(c, "#f2b05a", px + 9, py, 2, T);
        rect(c, "#a85f1a", px + 7, py + 2, 12, 3);
        rect(c, "#e08a2e", px + 7, py + 2, 12, 2);
      }
    }
  // 위 벽 한가운데 체육관 표시(원 안의 작은 원)
  disc(c, "#6f532c", 6 * T, 11, 10);
  disc(c, "#e08a2e", 6 * T, 11, 9);
  disc(c, "#8a6a3c", 6 * T, 11, 6);
  disc(c, "#e08a2e", 6 * T, 11, 3);
  disc(c, "#f2b05a", 6 * T - 1, 10, 1);
  // 큰 바위: 정원마다 위에서부터 2x2 칸씩, 바위 사이에 한 줄을 비운다(왼쪽 정원은 왼쪽부터, 오른쪽은 오른쪽부터)
  const used = new Set<string>();
  const free = (x: number, y: number) => at(x, y) === "P" && !used.has(`${x},${y}`);
  const place = (x0: number, y: number) => {
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]]) used.add(`${x0 + dx!},${y + dy!}`);
    boulder(c, x0 * T, y * T);
  };
  for (let y = 0; y < def.h; y++) {
    for (let x = 1; x < def.w / 2; x++) if (free(x, y) && free(x + 1, y) && free(x, y + 1) && free(x + 1, y + 1)) place(x, y);
    for (let x = def.w - 2; x >= def.w / 2; x--) if (free(x, y) && free(x - 1, y) && free(x, y + 1) && free(x - 1, y + 1)) place(x - 1, y);
  }
  // 석상·매트
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      const ch = at(x, y);
      if (ch === "Q") statue(c, x * T, y * T);
      else if (ch === "m") mat(c, x * T, y * T, at(x - 1, y) !== "m", at(x + 1, y) !== "m");
    }
}


/** 도라지 도장(HGSS 도라지 체육관 느낌): 어두운 허공 위에 나무 길이 S 자로 놓이고, 양옆 주황 기둥, 위쪽 하늘 창, 맨 위 초록 방석 자리가 관장 자리. */
function drawGymViolet(c: RectCtx, def: InteriorDef) {
  const at = (x: number, y: number) => def.rows[y]?.[x] ?? "W";
  // 허공 바탕
  rect(c, "#0c0d14", 0, 0, def.w * T, def.h * T);
  rect(c, "#171826", 0, 3 * T, def.w * T, 4);
  // 위쪽 하늘 창(3줄 높이): 하늘색 띠와 들보
  rect(c, "#3a2a22", 0, 0, def.w * T, 3 * T);
  rect(c, "#8cc4ee", 3 * T, 0, 14 * T, 2 * T + 6);
  rect(c, "#b8dcf6", 3 * T, 0, 14 * T, T);
  rect(c, "#e08a2e", 2 * T, 2 * T + 6, 16 * T, 6);
  rect(c, "#f2b05a", 2 * T, 2 * T + 6, 16 * T, 2);
  for (let i = 0; i < 7; i++) rect(c, "#8a5a2c", (3 + i * 2) * T + 10, 0, 4, 2 * T + 6);
  // 나무 길(w)과 관장 방석(L), 길 가장자리에 어두운 테두리
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      const ch = at(x, y);
      if (ch !== "w" && ch !== "L" && ch !== "m") continue;
      const px = x * T;
      const py = y * T;
      rect(c, (x + y) % 2 === 0 ? "#b98746" : "#a8773a", px, py, T, T);
      rect(c, "#7f5628", px, py + T - 2, T, 2); // 널빤지 이음
      rect(c, "#d1a566", px, py, T, 2);
      if (at(x - 1, y) !== "w" && at(x - 1, y) !== "L" && at(x - 1, y) !== "m") rect(c, "#4a321a", px, py, 3, T);
      if (at(x + 1, y) !== "w" && at(x + 1, y) !== "L" && at(x + 1, y) !== "m") rect(c, "#4a321a", px + T - 3, py, 3, T);
    }
  // 관장 방석(L): 초록 다다미와 하얀 테
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      if (at(x, y) !== "L") continue;
      const left = at(x - 1, y) !== "L";
      const right = at(x + 1, y) !== "L";
      const top = at(x, y - 1) !== "L";
      const bottom = at(x, y + 1) !== "L";
      rect(c, "#8fc77a", x * T, y * T, T, T);
      rect(c, "#a6d890", x * T + 2, y * T + 2, T - 4, T - 4);
      if (left) rect(c, "#e8f0e0", x * T, y * T, 2, T);
      if (right) rect(c, "#e8f0e0", x * T + T - 2, y * T, 2, T);
      if (top) rect(c, "#e8f0e0", x * T, y * T, T, 2);
      if (bottom) rect(c, "#e8f0e0", x * T, y * T + T - 2, T, 2);
    }
  // 기둥(p): 주황 기둥에 검은 머리
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      if (at(x, y) !== "p") continue;
      const px = x * T;
      const py = y * T;
      rect(c, "#e06a1f", px + 6, py - 2 * T, 12, 3 * T);
      rect(c, "#f2923f", px + 6, py - 2 * T, 4, 3 * T);
      rect(c, "#a84a10", px + 14, py - 2 * T, 4, 3 * T);
      rect(c, "#22232e", px + 1, py - 2 * T - 4, 22, 14);
      rect(c, "#3a3b4a", px + 1, py - 2 * T - 4, 22, 4);
    }
  // 아래 출구 매트
  for (let x = 0; x < def.w; x++) if (at(x, def.h - 1) === "m") mat(c, x * T, (def.h - 1) * T, at(x - 1, def.h - 1) !== "m", at(x + 1, def.h - 1) !== "m");
}

/** 층 사이 계단 칸: up 이면 위로 오르는 계단(위쪽이 밝다), 아니면 아래로 내려가는 계단. */
function stairTile(c: RectCtx, px: number, py: number, up: boolean) {
  rect(c, "#3a2a22", px, py, T, T);
  for (let i = 0; i < 5; i++) {
    const y = py + 1 + i * 4.6 | 0;
    const shade = up ? 90 + i * 18 : 200 - i * 18;
    const col = "#" + [shade + 40, shade + 14, shade - 10].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
    rect(c, col, px + 2, y, T - 4, 4);
    rect(c, "#2a1c16", px + 2, y + 4, T - 4, 1);
  }
  rect(c, "#c9a24a", px, py, 2, T);
  rect(c, "#c9a24a", px + T - 2, py, 2, T);
  // 방향 화살표
  const ax = px + 12;
  if (up) { rect(c, "#ffffff", ax - 1, py + 3, 3, 1); rect(c, "#ffffff", ax - 2, py + 4, 5, 1); rect(c, "#ffffff", ax - 3, py + 5, 7, 1); }
  else { rect(c, "#ffffff", ax - 3, py + T - 6, 7, 1); rect(c, "#ffffff", ax - 2, py + T - 5, 5, 1); rect(c, "#ffffff", ax - 1, py + T - 4, 3, 1); }
}

/** 열차 차체 칸(승강장). 이웃 칸과 이어져 한 대의 긴 차량처럼 보인다. */
function trainTile(c: RectCtx, px: number, py: number, top: boolean, bottom: boolean) {
  rect(c, "#e9eef3", px, py, T, T);
  rect(c, "#b9c4d0", px, py + T - 3, T, 3);
  if (top) {
    rect(c, "#2f7fc4", px, py, T, 6);
    rect(c, "#1f5f98", px, py + 6, T, 1);
  } else {
    rect(c, "#8fc6e8", px + 3, py + 4, T - 6, 11);
    rect(c, "#d9f0fb", px + 3, py + 4, T - 6, 3);
    rect(c, "#2f7fc4", px, py + 17, T, 3);
  }
  if (bottom) rect(c, "#7b8794", px, py + T - 2, T, 2);
  rect(c, "#aab5c1", px + T - 1, py, 1, T);
}

/** 금빛 체육관(자체 디자인): 분홍·크림 체크 바닥, 터진 길이 번갈아 나는 큰 공 방석 벽, 맨 위 하얀 관장 단상. 글자 뜻은 interiors.ts 참고. */
function drawGymGoldenrod(c: RectCtx, def: InteriorDef) {
  const at = (x: number, y: number) => def.rows[y]?.[x] ?? "W";
  const floor = (ch: string) => ch === "g" || ch === "L" || ch === "m" || ch === "b" || ch === "Q";
  rect(c, "#8f3d5f", 0, 0, def.w * T, def.h * T);
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      const px = x * T;
      const py = y * T;
      const ch = at(x, y);
      if (floor(ch)) {
        rect(c, (x + y) % 2 === 0 ? "#fde7ee" : "#f8d2de", px, py, T, T);
        rect(c, "#efb9cb", px + T - 1, py, 1, T);
        rect(c, "#efb9cb", px, py + T - 1, T, 1);
      } else if (y === 0) {
        rect(c, "#d9638b", px, py, T, T);
        rect(c, "#f08fb0", px, py, T, 5);
        rect(c, "#a8456a", px, py + T - 4, T, 4);
        if (x % 3 === 1) { disc(c, "#fff2f6", px + 12, py + 11, 5); disc(c, "#f6a6c0", px + 12, py + 11, 3); }
      } else if (y === def.h - 1) {
        rect(c, "#a8456a", px, py, T, T);
        rect(c, "#d9638b", px, py, T, 3);
      } else {
        rect(c, "#d9638b", px, py, T, T);
        rect(c, x === 0 ? "#a8456a" : "#f08fb0", x === 0 ? px + T - 4 : px, py, 4, T);
      }
    }
  // 관장 단상(L): 하얀 바탕에 분홍 테두리
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      if (at(x, y) !== "L") continue;
      const left = at(x - 1, y) !== "L";
      const right = at(x + 1, y) !== "L";
      const top = at(x, y - 1) !== "L";
      const bottom = at(x, y + 1) !== "L";
      rect(c, "#ffffff", x * T, y * T, T, T);
      rect(c, "#ffe3ec", x * T + 3, y * T + 3, T - 6, T - 6);
      if (left) rect(c, "#e9709a", x * T, y * T, 3, T);
      if (right) rect(c, "#e9709a", x * T + T - 3, y * T, 3, T);
      if (top) rect(c, "#e9709a", x * T, y * T, T, 3);
      if (bottom) rect(c, "#e9709a", x * T, y * T + T - 3, T, 3);
    }
  // 큰 공 방석(b): 분홍 공 한 개가 한 칸, 이웃과 이어져 줄처럼 보인다
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      if (at(x, y) !== "b") continue;
      const px = x * T;
      const py = y * T;
      rect(c, "#c7507a", px + 2, py + 19, T - 4, 3);
      disc(c, "#b8456c", px + 12, py + 13, 10);
      disc(c, "#ec6f9c", px + 12, py + 12, 9);
      disc(c, "#f79bbb", px + 9, py + 9, 4);
      rect(c, "#ffffff", px + 8, py + 6, 3, 2);
    }
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      const px = x * T;
      const py = y * T;
      if (at(x, y) === "Q") statue(c, px, py);
      else if (at(x, y) === "m") mat(c, px, py, at(x - 1, y) !== "m", at(x + 1, y) !== "m");
    }
}

/** 방 전체를 (0,0)부터 def.w*T x def.h*T 크기로 그린다. */
export function drawInterior(c: RectCtx, def: InteriorDef): void {
  if (def.kind === "gym") {
    drawGym(c, def);
    return;
  }
  if (def.kind === "gymViolet") {
    drawGymViolet(c, def);
    return;
  }
  if (def.kind === "gymGoldenrod") {
    drawGymGoldenrod(c, def);
    return;
  }
  const underground = def.kind === "undergroundW" || def.kind === "undergroundE";
  const shop = def.kind === "shop" || def.kind === "deptStore1" || def.kind === "deptStore2" || def.kind === "deptStore3" || underground;
  const tower = def.kind === "radioTower1" || def.kind === "radioTower2";
  const station = def.kind === "stationHall" || def.kind === "stationPlatform";
  const floorA = underground ? "#bdb8b0" : tower ? "#dbe7f2" : station ? "#e8e6df" : shop ? "#efe7cf" : "#f7edc6";
  const floorB = underground ? "#aca79f" : tower ? "#c8d9e8" : station ? "#d6d3ca" : shop ? "#d9cca8" : "#f1e3b4";
  const grout = underground ? "#8f8b84" : tower ? "#a9bfd2" : station ? "#bdb9ae" : shop ? "#c9bb94" : "#e6d598";
  // 바닥
  for (let y = 0; y < def.h; y++)
    for (let x = 0; x < def.w; x++) {
      if (def.rows[y]![x] === "#") continue;
      rect(c, (x + y) % 2 === 0 ? floorA : floorB, x * T, y * T, T, T);
      rect(c, grout, x * T + T - 1, y * T, 1, T);
      rect(c, grout, x * T, y * T + T - 1, T, 1);
    }
  // 센터: 바닥 가운데 은은한 주황 원과 하트
  if (def.kind === "center") {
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
        case "m":
          mat(c, px, py, at(-1) !== "m", at(1) !== "m");
          if (def.kind === "gateNorth" && at(-1) === "m" && at(1) === "m") {
            const up = y < def.h / 2;
            for (let i = 0; i < 4; i++) rect(c, "#fff5c3", px + 11 - 2 * i, py + (up ? 7 + 2 * i : 15 - 2 * i), 2 + 4 * i, 2);
          }
          break;
        case "s": shelf(c, px, py); break;
        case "U": stairTile(c, px, py, true); break;
        case "D": stairTile(c, px, py, false); break;
        case "r": trainTile(c, px, py, def.rows[y - 1]?.[x] !== "r", def.rows[y + 1]?.[x] !== "r"); break;
        default: break;
      }
    }
}

/** 배경, 그리고 실내 충돌표와 다른 부분만 그린다. 좌표는 원본 이미지 픽셀이다.
 * 새싹탑 난간은 칸 경계에 걸쳐 있다. 기둥·그림자까지 같은 높이의 마룻바닥으로
 * 덮되, 사다리 자체와 길 위아래 난간은 남긴다. 원본 그림은 바꾸지 않는다. */
export function drawInteriorBackground<Image>(
  ctx: { drawImage(image: Image, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void },
  image: Image,
  def: InteriorDef,
): void {
  const bg = def.bg;
  if (!bg) return;
  ctx.drawImage(image, bg.x, bg.y, bg.w, bg.h, 0, 0, def.w * T, def.h * T);
  const sx = (def.w * T) / bg.w;
  const sy = (def.h * T) / bg.h;
  const floor = (fromX: number, x: number, y: number, width: number, height: number) =>
    ctx.drawImage(image, fromX, y, width, height, (x - bg.x) * sx, (y - bg.y) * sy, width * sx, height * sy);
  if (def.kind === "sprout1") {
    floor(128, 72, 160, 24, 32); // (4,9~10) 왼쪽 사다리 통로
    floor(264, 288, 160, 32, 32); // (17,9~10) 오른쪽 사다리 통로
    floor(120, 116, 190, 4, 24); // (6,11) 배경에 남아 있던 옛 인물의 가장자리
  } else if (def.kind === "sprout2") {
    floor(48, 72, 128, 24, 32); // (4,7)과 (4,8) 왼쪽 통로
    // 구멍 테두리가 반 칸씩 양옆의 실제 통로를 침범한다. 같은 줄의 마루로 발밑만 맞춘다.
    for (const x of [152, 224]) {
      floor(240, x, 148, 8, 20); // 기둥 위쪽
      floor(240, x, 234, 8, 22); // 기둥 아래쪽
    }
    for (const x of [120, 256]) floor(60, x, 172, 8, 58); // 양옆 한 칸 너비의 길
  }
}

/** 통로 앞쪽으로 솟은 물체는 인물보다 앞에 그려, 난간이나 냉장고를 밟는 것처럼 보이지 않게 한다.
 * 소스는 같은 배경의 해당 사각형 그대로다. 중앙 계단과 계단 입구는 가리지 않는다. */
export function drawInteriorForeground<Image>(
  ctx: { drawImage(image: Image, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void },
  image: Image,
  def: InteriorDef,
): void {
  const bg = def.bg;
  if (!bg) return;
  const sx = (def.w * T) / bg.w;
  const sy = (def.h * T) / bg.h;
  const cover = (x: number, y: number, w: number, h: number) =>
    ctx.drawImage(image, x, y, w, h, (x - bg.x) * sx, (y - bg.y) * sy, w * sx, h * sy);
  if (def.kind === "leagueLobby") {
    cover(32, 190, 112, 8);
    cover(192, 190, 144, 8);
  } else if (def.kind === "academy") {
    cover(217, 53, 30, 11);
  }
}
