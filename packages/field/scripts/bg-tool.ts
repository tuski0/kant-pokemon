// 원작 지도 그림(bg) 분석 도구. 사용:
//   npx tsx scripts/bg-tool.ts grid <png>                      칸 격자 시작 픽셀(ox,oy)을 찾는다(같은 칸 그림이 가장 많이 겹치는 값)
//   npx tsx scripts/bg-tool.ts cluster <png> <ox> <oy> <cols> <rows> <K> <out-prefix>
//       칸마다 색 특징으로 K 묶음을 만들어 <out-prefix>-grid.txt(글자 격자)와 <out-prefix>-overlay.png(묶음별 색 덧칠 + 칸 격자)를 쓴다.
//   npx tsx scripts/bg-tool.ts overlay <png> <ox> <oy> <class-grid.txt> <out.png>
//       칸 분류 글자 격자(. 걷기, B 막힘, ~ 물, , 풀숲 ...)를 원작 그림 위에 겹쳐 확인용 그림을 쓴다.
import { readFileSync, writeFileSync } from "node:fs";
import { readPng, writePng, makeImg, type Img } from "../src/png.js";
import { cellFeat } from "./bg-feat.js";

const [cmd, ...args] = process.argv.slice(2);

function cellHash(img: Img, x0: number, y0: number): string {
  let h = 2166136261;
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const i = ((y0 + y) * img.w + x0 + x) * 4;
      h = Math.imul(h ^ img.data[i]!, 16777619);
      h = Math.imul(h ^ img.data[i + 1]!, 16777619);
      h = Math.imul(h ^ img.data[i + 2]!, 16777619);
    }
  return String(h >>> 0);
}

function findGrid(img: Img): void {
  const res: { ox: number; oy: number; distinct: number; total: number }[] = [];
  for (let oy = 0; oy < 16; oy++)
    for (let ox = 0; ox < 16; ox++) {
      const set = new Set<string>();
      let total = 0;
      for (let y0 = oy; y0 + 16 <= img.h; y0 += 16)
        for (let x0 = ox; x0 + 16 <= img.w; x0 += 16) {
          set.add(cellHash(img, x0, y0));
          total++;
        }
      res.push({ ox, oy, distinct: set.size, total });
    }
  res.sort((a, b) => a.distinct / a.total - b.distinct / b.total);
  for (const r of res.slice(0, 6)) console.log(`ox=${r.ox} oy=${r.oy} 서로 다른 칸 ${r.distinct}/${r.total}`);
}

function features(img: Img, ox: number, oy: number, cols: number, rows: number): number[][] {
  const out: number[][] = [];
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) {
      const f: number[] = [];
      for (let qy = 0; qy < 4; qy++)
        for (let qx = 0; qx < 4; qx++) {
          let r = 0, g = 0, b = 0, n = 0;
          for (let y = 0; y < 4; y++)
            for (let x = 0; x < 4; x++) {
              const px = ox + tx * 16 + qx * 4 + x;
              const py = oy + ty * 16 + qy * 4 + y;
              if (px < 0 || py < 0 || px >= img.w || py >= img.h) continue;
              const i = (py * img.w + px) * 4;
              r += img.data[i]!; g += img.data[i + 1]!; b += img.data[i + 2]!; n++;
            }
          f.push(n ? r / n : 0, n ? g / n : 0, n ? b / n : 0);
        }
      const cf = cellFeat(img, ox, oy, tx, ty);
      f.push(cf.snow * 120, cf.grass * 120, cf.green * 60, cf.dark * 80, cf.tex * 6);
      out.push(f);
    }
  return out;
}

function kmeans(feats: number[][], K: number): { asg: number[]; cent: number[][] } {
  const D = feats[0]!.length;
  const d2 = (a: number[], b: number[]) => {
    let s = 0;
    for (let k = 0; k < D; k++) s += (a[k]! - b[k]!) ** 2;
    return s;
  };
  const cent: number[][] = [feats[0]!.slice()];
  while (cent.length < K) {
    let best = 0, bd = -1;
    feats.forEach((f, i) => {
      let m = Infinity;
      for (const c of cent) m = Math.min(m, d2(f, c));
      if (m > bd) { bd = m; best = i; }
    });
    cent.push(feats[best]!.slice());
  }
  const asg = new Array<number>(feats.length).fill(0);
  for (let it = 0; it < 40; it++) {
    feats.forEach((f, i) => {
      let bi = 0, bd = Infinity;
      cent.forEach((c, j) => { const d = d2(f, c); if (d < bd) { bd = d; bi = j; } });
      asg[i] = bi;
    });
    const sum = cent.map(() => new Array<number>(D).fill(0));
    const cnt = new Array<number>(K).fill(0);
    feats.forEach((f, i) => { cnt[asg[i]!]!++; for (let k = 0; k < D; k++) sum[asg[i]!]![k]! += f[k]!; });
    cent.forEach((_, j) => { if (cnt[j]) cent[j] = sum[j]!.map((v) => v / cnt[j]!); });
  }
  return { asg, cent };
}

const PALETTE_COLORS: [number, number, number][] = [
  [230, 25, 75], [60, 180, 75], [255, 225, 25], [0, 130, 200], [245, 130, 48], [145, 30, 180], [70, 240, 240], [240, 50, 230],
  [210, 245, 60], [250, 190, 212], [0, 128, 128], [220, 190, 255], [170, 110, 40], [255, 250, 200], [128, 0, 0], [170, 255, 195],
  [128, 128, 0], [255, 215, 180], [0, 0, 128], [128, 128, 128],
];

function drawGrid(out: Img, tx: number, ty: number, S: number, color: [number, number, number, number]): void {
  for (let i = 0; i < S; i++)
    for (const [x, y] of [[tx * S + i, ty * S], [tx * S, ty * S + i]] as const) {
      if (x >= out.w || y >= out.h) continue;
      const o = (y * out.w + x) * 4;
      out.data[o] = color[0]; out.data[o + 1] = color[1]; out.data[o + 2] = color[2]; out.data[o + 3] = color[3];
    }
}

/** 원작 그림을 칸당 S px 로 키워 그리고(최근접), 칸마다 덧칠한다. */
function renderBase(img: Img, ox: number, oy: number, cols: number, rows: number, S: number): Img {
  const out = makeImg(cols * S, rows * S);
  for (let y = 0; y < rows * S; y++)
    for (let x = 0; x < cols * S; x++) {
      const sx = ox + Math.floor((x * 16) / S);
      const sy = oy + Math.floor((y * 16) / S);
      const o = (y * out.w + x) * 4;
      if (sx < 0 || sy < 0 || sx >= img.w || sy >= img.h) { out.data[o + 3] = 255; continue; }
      const i = (sy * img.w + sx) * 4;
      out.data[o] = img.data[i]!; out.data[o + 1] = img.data[i + 1]!; out.data[o + 2] = img.data[i + 2]!; out.data[o + 3] = 255;
    }
  return out;
}

const FONT: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "111"], "1": ["010", "110", "010", "010", "111"], "2": ["111", "001", "111", "100", "111"], "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"], "5": ["111", "100", "111", "001", "111"], "6": ["111", "100", "111", "101", "111"], "7": ["111", "001", "001", "001", "001"],
  "8": ["111", "101", "111", "101", "111"], "9": ["111", "101", "111", "001", "111"],
};
/** 5칸마다 굵은 선과 칸 번호(위·왼쪽 여백 위)를 그린다. 번호가 겹치지 않게 큰 칸 크기(S>=16)에서만 쓴다. */
function drawLabels(out: Img, cols: number, rows: number, S: number): void {
  const put = (x: number, y: number, c: [number, number, number]) => {
    if (x < 0 || y < 0 || x >= out.w || y >= out.h) return;
    const o = (y * out.w + x) * 4;
    out.data[o] = c[0]; out.data[o + 1] = c[1]; out.data[o + 2] = c[2]; out.data[o + 3] = 255;
  };
  for (let t = 0; t <= cols; t += 5) for (let y = 0; y < out.h; y++) { put(t * S, y, [0, 0, 0]); put(t * S + 1, y, [0, 0, 0]); }
  for (let t = 0; t <= rows; t += 5) for (let x = 0; x < out.w; x++) { put(x, t * S, [0, 0, 0]); put(x, t * S + 1, [0, 0, 0]); }
  const text = (str: string, px: number, py: number) => {
    for (let k = 0; k < str.length; k++) {
      const g = FONT[str[k]!];
      if (!g) continue;
      for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j]![i] === "1") for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) put(px + k * 8 + i * 2 + a, py + j * 2 + b, [255, 0, 0]);
    }
  };
  for (let t = 0; t < cols; t += 5) text(String(t), t * S + 3, 3);
  for (let t = 5; t < rows; t += 5) text(String(t), 3, t * S + 3);
}

function tint(out: Img, tx: number, ty: number, S: number, c: readonly number[], a: number): void {
  for (let y = ty * S; y < (ty + 1) * S; y++)
    for (let x = tx * S; x < (tx + 1) * S; x++) {
      const o = (y * out.w + x) * 4;
      for (let k = 0; k < 3; k++) out.data[o + k] = Math.round(out.data[o + k]! * (1 - a) + c[k]! * a);
    }
}


/** 유니온동굴 그림의 칸 분류: 물 ~, 바닥 ., 평평한 베이지 단 ., 청록 덤불 p, 막힘 B. */
function unionCell(img: Img, ox: number, oy: number, tx: number, ty: number): string {
  let floor = 0, water = 0, plant = 0, black = 0, n = 0, lum = 0;
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const X = ox + tx * 16 + x, Y = oy + ty * 16 + y;
      if (X < 0 || Y < 0 || X >= img.w || Y >= img.h) continue;
      const i = (Y * img.w + X) * 4;
      const r = img.data[i]!, g = img.data[i + 1]!, b = img.data[i + 2]!;
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      n++; lum += l;
      if (l < 10) black++;
      else if (b > r + 60) water++;
      else if (g >= r + 6 && b >= r + 6 && l > 40 && l < 130) floor++;
      else if (g > r + 18 && l < 90) plant++;
    }
  n = Math.max(1, n);
  const f = cellFeat(img, ox, oy, tx, ty);
  if (black / n > 0.5) return "B";
  if (water / n > 0.5) return "~";
  if (plant / n > 0.06) return "p"; // 청록 덤불은 걸을 수 있는 장식이다(지나가는 길을 막는 곳이 있다). 알아볼 수 있게 p 로 두고 patch/gen 에서 평지로 취급
  if (floor / n > 0.5) return ".";
  if (lum / n > 112 && f.tex < 4.2) return "."; // 베이지 단
  return "B";
}

if (cmd === "grid") {
  findGrid(readPng(args[0]!));
} else if (cmd === "cluster") {
  const [png, oxS, oyS, colsS, rowsS, KS, prefix] = args as [string, string, string, string, string, string, string];
  const img = readPng(png);
  const [ox, oy, cols, rows, K] = [oxS, oyS, colsS, rowsS, KS].map(Number) as [number, number, number, number, number];
  const feats = features(img, ox, oy, cols, rows);
  const { asg, cent } = kmeans(feats, K);
  const L = "ABCDEFGHIJKLMNOPQRST";
  const lines: string[] = [];
  for (let ty = 0; ty < rows; ty++) lines.push(asg.slice(ty * cols, (ty + 1) * cols).map((a) => L[a]).join(""));
  writeFileSync(`${prefix}-grid.txt`, lines.join("\n") + "\n");
  const S = 24;
  const out = renderBase(img, ox, oy, cols, rows, S);
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) tint(out, tx, ty, S, PALETTE_COLORS[asg[ty * cols + tx]!]!, 0.42);
  for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) drawGrid(out, tx, ty, S, [0, 0, 0, 90]);
  writePng(`${prefix}-overlay.png`, out);
  const counts = new Array<number>(K).fill(0);
  asg.forEach((a) => counts[a]!++);
  cent.forEach((c, j) => {
    const mean = [0, 1, 2].map((k) => Math.round(c.filter((_, i) => i % 3 === k).reduce((s, v) => s + v, 0) / (c.length / 3)));
    console.log(`${L[j]} n=${counts[j]} 평균색 ${mean.join(",")} 덧칠색 ${PALETTE_COLORS[j]!.join(",")}`);
  });
} else if (cmd === "overlay") {
  const [png, oxS, oyS, gridFile, outFile, scaleS, cropS] = args as [string, string, string, string, string, string | undefined, string | undefined];
  const img = readPng(png);
  const [ox, oy] = [oxS, oyS].map(Number) as [number, number];
  const grid = readFileSync(gridFile, "utf8").split("\n").filter((l) => l.length > 0);
  const rows = grid.length;
  const cols = grid[0]!.length;
  const S = Number(scaleS ?? 24);
  const out = renderBase(img, ox, oy, cols, rows, S);
  const COLORS: Record<string, readonly number[]> = { R: [0, 200, 255], r: [0, 120, 255], B: [230, 25, 75], "~": [0, 130, 255], ",": [255, 225, 25], "^": [245, 130, 48], v: [145, 30, 180], p: [60, 220, 60], D: [0, 255, 255], "!": [255, 0, 255] };
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) {
      const c = COLORS[grid[ty]![tx]!];
      if (c) tint(out, tx, ty, S, c, 0.5);
    }
  for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) drawGrid(out, tx, ty, S, [0, 0, 0, 70]);
  if (S >= 16) drawLabels(out, cols, rows, S);
  if (cropS) {
    const [cx0, cy0, cx1, cy1] = cropS.split(",").map(Number) as [number, number, number, number];
    const w = (cx1 - cx0) * S;
    const h = (cy1 - cy0) * S;
    const c = makeImg(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) c.data[(y * w + x) * 4 + k] = out.data[((cy0 * S + y) * out.w + cx0 * S + x) * 4 + k]!;
    writePng(outFile, c);
  } else writePng(outFile, out);
  console.log(`wrote ${outFile} ${cols}x${rows}`);
} else if (cmd === "classify") {
  // classify <png> <ox> <oy> <cols> <rows> <out-class-grid.txt> [texFlat=5]
  //   규칙: 질감이 낮으면 평지(.), 파랗고 질감이 낮으면 물(~), 초록이 짙으면 풀숲(,), 아주 어두우면 입구(D), 나머지는 막힘(B)
  const [png, oxS, oyS, colsS, rowsS, outFile, texS, modeS] = args as [string, string, string, string, string, string, string | undefined, string | undefined];
  const mode = modeS ?? "snow";
  const img = readPng(png);
  const [ox, oy, cols, rows] = [oxS, oyS, colsS, rowsS].map(Number) as [number, number, number, number];
  const texFlat = Number(texS ?? 5);
  const out: string[] = [];
  for (let ty = 0; ty < rows; ty++) {
    let line = "";
    for (let tx = 0; tx < cols; tx++) {
      const f = cellFeat(img, ox, oy, tx, ty);
      const blue = f.b > f.r + 40 && f.b > f.g;
      let c = "B";
      if (mode === "route") {
        // 42번도로: 물=파랑, 풀숲=어두운 청록, 연한 민트·모래=평지, 나무(노란 초록)·갈색 절벽=막힘, 아주 어두운 입구=D
        if (blue && f.tex < 12) c = "~";
        else if (f.dark > 0.45 && f.lum < 72) c = "D";
        else if (f.g - f.r > 50 && f.lum < 140) c = ",";
        else if (f.g - f.r > 50) c = ".";
        else if (f.r > f.b + 30 && f.g >= f.r - 8) c = "B";
        else if (f.tex < 2.5) c = ".";
        else if (f.r > 190 && f.g > 170 && f.b < 175 && f.lum > 160) c = "."; // 모래(가장자리 그림자 칸 포함)
        else c = "B";
        line += c;
        continue;
      }
      if (mode === "cave") {
        // 동굴 방: 바깥 검정=막힘, 파랑=물, 질감이 낮은 칸=바닥(어두운 회색·베이지), 줄무늬 벽(질감 5 안팎)=막힘
        c = f.lum < 8 ? "B" : blue ? "~" : f.tex < 4.7 ? "." : "B";
        line += c;
        continue;
      }
      if (mode === "cave2") {
        // 높이를 지키는 동굴 방(몰타르산 입구 등): 바닥=차가운 청록 회색(초록-빨강 차이 3 이상, 그림자 줄 포함), 물=파랑(거품 테두리 포함), 밝은 베이지 윗면·갈색 절벽·바깥 검정=막힘.
        // 계단·문·워프 칸은 덧씀(ov)으로 둔다. 층 사이는 그림에 그려진 계단 칸으로만 이어진다.
        if (f.lum < 14) c = "B";
        else if (f.b > f.r + 30) c = "~";
        else if (f.g - f.r >= 3 && f.lum < 125) c = ".";
        else c = "B";
        line += c;
        continue;
      }
      if (mode === "silver") {
        // 은빛산 동굴: 바닥=어두운 청록 회색(파랑-빨강 차이 작음), 벽=줄무늬(파랑 차이 큼·질감 큼), 물=진한 파랑, 폭포=파랑인데 질감 큼(F), 계단=가로 줄무늬(^), 바깥 검정=막힘
        const br = f.b - f.r;
        if (f.lum < 30) c = "B";
        else if (f.b > f.r + 90 && f.tex < 7) c = "~";
        else if (f.b > f.r + 70) c = "F";
        else if (br < 22 && f.tex < 7.5) c = ".";
        else if (f.vtex > 14 && f.htex < 5) c = "^";
        else c = "B";
        line += c;
        continue;
      }
      if (mode === "ice") {
        // 쌍둥이섬 동굴: 바닥 전체가 파랑이라 물 판정을 쓰지 않는다. 바깥 검정=막힘, 질감이 낮은 칸=바닥, 줄무늬 벽·수정·사다리=막힘
        c = f.lum < 8 ? "B" : f.tex < texFlat ? "." : "B";
        line += c;
        continue;
      }
      if (mode === "union") {
        // 유니온동굴: 바닥=청회색(g,b 가 r 보다 큼), 물=파랑, 평평한 베이지 단=걷는 돌바닥, 청록 덤불=막힘(p), 나머지(줄무늬 벽·바깥 검정)=막힘
        const ucell = unionCell(img, ox, oy, tx, ty);
        line += ucell;
        continue;
      }
      if (mode === "lower") {
        // 아래 산허리: 풀숲=청록 초록, 나무=노란 초록, 계단=가로 줄무늬(h 큼), 세로 절벽=줄무늬, 나머지 평지
        if (f.g - f.r > 50) c = ",";
        else if (f.dark > 0.5 && f.lum < 80) c = "D";
        else if (f.r > f.b + 25 && f.g >= f.r - 5) c = "B";
        else if (f.htex > 25 && f.vtex < 6) c = "^";
        else if (f.htex > f.vtex + 2 && f.tex > 6) c = "B";
        else c = ".";
        line += c;
        continue;
      }
      if (blue && f.tex < 12) c = "~";
      else if (f.dark > 0.5 && f.lum < 80) c = "D";
      else if (f.grass > 0.6) c = ",";
      else if (Math.abs(f.g - f.r) < 6 && Math.abs(f.b - f.r) < 9 && f.lum > 95 && f.lum < 185 && f.tex > 8) c = "^";
      else if (f.tex < texFlat || (f.snow > 0.55 && f.grass < 0.1)) c = ".";
      line += c;
    }
    out.push(line);
  }
  // 계단 후처리: 세로로 2칸 이상 이어진 한 칸 폭만 계단(^). 나무 밑둥 같은 한두 칸은 막힘으로 되돌린다.
  const g2 = out.map((l) => l.split(""));
  for (let x = 0; x < cols; x++) {
    let y = 0;
    while (y < rows) {
      if (g2[y]![x] !== "^") { y++; continue; }
      let y1 = y;
      while (y1 + 1 < rows && g2[y1 + 1]![x] === "^") y1++;
      const widthOne = (yy: number) => (x === 0 || g2[yy]![x - 1] !== "^") && (x === cols - 1 || g2[yy]![x + 1] !== "^");
      let ok = y1 - y + 1 >= 2;
      for (let yy = y; yy <= y1 && ok; yy++) if (!widthOne(yy)) ok = false;
      if (!ok && mode === "snow") for (let yy = y; yy <= y1; yy++) g2[yy]![x] = "B";
      y = y1 + 1;
    }
  }
  if (mode === "snow") {
    // 나무: 밑둥(갈색 줄기 픽셀이 있는 칸)과 그 바로 위 한 칸만 막고, 그 위 잎 칸(초록이 조금이라도 있는 칸) 둘은 걸을 수 있게 되돌린다(2x2 막힘 규칙).
    const trunk = Array.from({ length: rows }, (_, ty) => Array.from({ length: cols }, (_, tx) => cellFeat(img, ox, oy, tx, ty).brown > 0.04));
    for (let ty = 0; ty < rows; ty++)
      for (let tx = 0; tx < cols; tx++) {
        if (!trunk[ty]![tx]) continue;
        if (g2[ty]![tx] === ".") g2[ty]![tx] = "B"; // 줄기 칸은 막힘
        if (ty > 0 && g2[ty - 1]![tx] === "." && !trunk[ty - 1]![tx]) { /* 윗칸 그대로 */ }
        for (const up of [2, 3]) {
          const yy = ty - up;
          if (yy < 0) continue;
          if (g2[yy]![tx] === "B" && cellFeat(img, ox, oy, tx, yy).foliage > 0.02 && !trunk[yy]![tx]) g2[yy]![tx] = ".";
        }
      }
  }
  if (mode === "snow") {
    // 계단 끝이 한두 칸 막힘으로 읽혔을 수 있다: 남은 계단 줄 위·아래로 최대 2칸 막힘 뒤에 걷는 칸이 나오면 이어 준다
    for (let x = 0; x < cols; x++) {
      let y = 0;
      while (y < rows) {
        if (g2[y]![x] !== "^") { y++; continue; }
        let y1 = y;
        while (y1 + 1 < rows && g2[y1 + 1]![x] === "^") y1++;
        for (const dir of [-1, 1] as const) {
          const start = dir === 1 ? y1 : y;
          for (let k = 1; k <= 3; k++) {
            const yy = start + dir * k;
            if (yy < 0 || yy >= rows) break;
            const c = g2[yy]![x]!;
            if (c === "." || c === ",") {
              for (let j = 1; j < k; j++) g2[start + dir * j]![x] = "^";
              break;
            }
            if (c !== "B") break;
          }
        }
        y = y1 + 1;
      }
    }
  }
  writeFileSync(outFile, g2.map((r) => r.join("")).join("\n") + "\n");
  console.log(`wrote ${outFile} ${cols}x${rows}`);
} else if (cmd === "patch") {
  // patch <class-grid.txt> <overrides.txt> <out.txt>: 줄 "x,y c" 또는 "x0,y0-x1,y1 c"를 덮어쓴다. # 주석.
  const [gridFile, ovFile, outFile] = args as [string, string, string];
  const out = readFileSync(gridFile, "utf8").split("\n").filter((l) => l.length > 0).map((l) => l.split(""));
  for (const raw of readFileSync(ovFile, "utf8").split("\n")) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const mm = /^(\d+),(\d+)(?:-(\d+),(\d+))?\s+(\S)$/.exec(line);
    if (!mm) throw new Error(`override 형식 오류: ${raw}`);
    const [x0, y0] = [Number(mm[1]), Number(mm[2])];
    const [x1, y1] = mm[3] ? [Number(mm[3]), Number(mm[4])] : [x0, y0];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { if (!out[y] || out[y]![x] === undefined) throw new Error(`칸 밖: ${x},${y}`); out[y]![x] = mm[5]!; }
  }
  writeFileSync(outFile, out.map((r) => r.join("")).join("\n") + "\n");
  console.log(`wrote ${outFile}`);
} else if (cmd === "imgpatch") {
  // imgpatch <png> <ox> <oy> <ops.txt> <out.png>: 칸 단위로 그림 일부를 다른 칸 그림으로 덮는다(원작 그림에 구워진 NPC·아이템볼·바위·나무 치우기).
  //   ops 줄: "dx,dy <- sx,sy" 한 칸, "dx0,dy0-dx1,dy1 <- sx,sy" 사각형을 원본 한 칸으로 채움, "dx0,dy0-dx1,dy1 <= sx,sy" 사각형을 같은 크기 사각형 복사, "px x0,y0-x1,y1 <- dx,dy" 그림 픽셀 사각형을 (dx,dy) 픽셀 옮긴 자리 그림으로 덮음. # 주석.
  const [png, oxS, oyS, opsFile, outFile] = args as [string, string, string, string, string];
  const img = readPng(png);
  const [ox, oy] = [oxS, oyS].map(Number) as [number, number];
  const copy = (sx: number, sy: number, dx: number, dy: number) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) for (let k = 0; k < 4; k++)
      img.data[((oy + dy * 16 + y) * img.w + ox + dx * 16 + x) * 4 + k] = img.data[((oy + sy * 16 + y) * img.w + ox + sx * 16 + x) * 4 + k]!;
  };
  for (const raw of readFileSync(opsFile, "utf8").split("\n")) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    // 픽셀 단위: "px x0,y0-x1,y1 <- dx,dy" 그림 픽셀 사각형(양 끝 포함)을 (dx,dy) 픽셀만큼 옮긴 자리의 그림으로 덮는다(칸에 안 맞는 NPC·아이템볼 치우기).
    const pm = /^px\s+(\d+),(\d+)-(\d+),(\d+)\s*<-\s*(-?\d+),(-?\d+)$/.exec(line);
    if (pm) {
      const [x0, y0, x1, y1, ddx, ddy] = pm.slice(1).map(Number) as [number, number, number, number, number, number];
      const snap = new Uint8Array(img.data);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) for (let k = 0; k < 4; k++)
        img.data[(y * img.w + x) * 4 + k] = snap[((y + ddy) * img.w + x + ddx) * 4 + k]!;
      continue;
    }
    const mm = /^(\d+),(\d+)(?:-(\d+),(\d+))?\s*(<-|<=)\s*(\d+),(\d+)$/.exec(line);
    if (!mm) throw new Error(`imgpatch 형식 오류: ${raw}`);
    const [dx0, dy0] = [Number(mm[1]), Number(mm[2])];
    const [dx1, dy1] = mm[3] ? [Number(mm[3]), Number(mm[4])] : [dx0, dy0];
    const [sx, sy] = [Number(mm[6]), Number(mm[7])];
    for (let y = dy0; y <= dy1; y++) for (let x = dx0; x <= dx1; x++) {
      if (mm[5] === "<-") copy(sx, sy, x, y); else copy(sx + (x - dx0), sy + (y - dy0), x, y);
    }
  }
  writePng(outFile, img);
  console.log(`wrote ${outFile}`);
} else if (cmd === "reach") {
  // reach <class-grid.txt> <sx,sy> <out.txt> [surf]: 시작 칸에서 걸어 닿는 칸을 R(걷기) / r(풀숲·계단·입구)로 표시한 격자를 쓴다. 닿지 않는 걷는 칸은 그대로.
  const [gridFile, startS, outFile, surfS] = args as [string, string, string, string | undefined];
  const g = readFileSync(gridFile, "utf8").split("\n").filter((l) => l.length > 0).map((l) => l.split(""));
  const [sx, sy] = startS.split(",").map(Number) as [number, number];
  const walkable = (c: string) => ".,^D".includes(c) || (surfS === "surf" && c === "~");
  const seen = new Set<string>([`${sx},${sy}`]);
  const q: [number, number][] = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (ny < 0 || ny >= g.length || nx < 0 || nx >= g[0]!.length || seen.has(`${nx},${ny}`) || !walkable(g[ny]![nx]!)) continue;
      seen.add(`${nx},${ny}`);
      q.push([nx, ny]);
    }
  }
  const out = g.map((r, y) => r.map((c, x) => (seen.has(`${x},${y}`) ? (c === "." ? "R" : "r") : c)).join(""));
  writeFileSync(outFile, out.join("\n") + "\n");
  console.log(`닿는 칸 ${seen.size}`);
} else if (cmd === "carve") {
  // carve <class-grid.txt> <sx,sy> <tx,ty> <out-overrides.txt>: 시작 칸에서 목표 칸까지 막힘(B)을 가장 적게 열어(0→1) 잇는 길을 구해 덧씀 줄("x,y ,")로 쓴다.
  //   이미 닿는 칸 영역에서 시작해, 걷는 칸은 비용 0, 막힘 칸은 비용 1(풀숲·계단·입구는 걷는 칸). 결과는 사람이 그림 위에서 확인한 뒤 jh-*-ov.txt 에 옮긴다.
  const [gridFile, startS, targetS, outFile] = args as [string, string, string, string];
  const g = readFileSync(gridFile, "utf8").split("\n").filter((l) => l.length > 0).map((l) => l.split(""));
  const [sx, sy] = startS.split(",").map(Number) as [number, number];
  const [tx, ty] = targetS.split(",").map(Number) as [number, number];
  const H = g.length, W = g[0]!.length;
  const walk = (c: string) => ".,^D~".includes(c);
  // 긴 막힘 줄(가로·세로 6칸 이상)은 절벽으로 보고 비용을 크게, 짧은 막힘(나무 덩어리)은 1
  const cost = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => {
    if (walk(g[y]![x]!)) return 0;
    let h = 1, v = 1;
    for (let k = x - 1; k >= 0 && !walk(g[y]![k]!); k--) h++;
    for (let k = x + 1; k < W && !walk(g[y]![k]!); k++) h++;
    for (let k = y - 1; k >= 0 && !walk(g[k]![x]!); k--) v++;
    for (let k = y + 1; k < H && !walk(g[k]![x]!); k++) v++;
    return h >= 6 || v >= 6 ? 25 : 1;
  }));
  const dist = Array.from({ length: H }, () => new Array<number>(W).fill(Infinity));
  const prev = new Map<string, string>();
  const pq: [number, number, number][] = [[0, sx, sy]];
  dist[sy]![sx] = 0;
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = pq.shift()!;
    if (d > dist[y]![x]!) continue;
    if (x === tx && y === ty) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx <= 0 || ny <= 0 || nx >= W - 1 || ny >= H - 1) continue;
      const nd = d + cost[ny]![nx]!;
      if (nd < dist[ny]![nx]!) { dist[ny]![nx] = nd; prev.set(`${nx},${ny}`, `${x},${y}`); pq.push([nd, nx, ny]); }
    }
  }
  const lines: string[] = [];
  let cur = `${tx},${ty}`;
  while (cur !== `${sx},${sy}`) {
    const [x, y] = cur.split(",").map(Number) as [number, number];
    if (!walk(g[y]![x]!)) lines.push(`${x},${y} .`);
    cur = prev.get(cur) ?? `${sx},${sy}`;
  }
  writeFileSync(outFile, lines.reverse().join("\n") + "\n");
  console.log(`열 칸 ${lines.length}: ${lines.join(" | ")}`);
} else if (cmd === "apply") {
  // apply <cluster-grid.txt> <map> <out-class-grid.txt> [overrides.txt]
  //   map 예: "A=. B=B C=~ D=,"  (묶음 글자 = 분류 글자). overrides 줄: "x,y c"(한 칸) 또는 "x0,y0-x1,y1 c"(사각형). # 주석.
  const [gridFile, mapS, outFile, ovFile] = args as [string, string, string, string | undefined];
  const grid = readFileSync(gridFile, "utf8").split("\n").filter((l) => l.length > 0).map((l) => l.split(""));
  const m = new Map(mapS.trim().split(/\s+/).map((kv) => [kv[0]!, kv.slice(2)] as const));
  const out = grid.map((r) => r.map((c) => m.get(c) ?? "?"));
  if (ovFile) {
    for (const raw of readFileSync(ovFile, "utf8").split("\n")) {
      const line = raw.replace(/#.*/, "").trim();
      if (!line) continue;
      const mm = /^(\d+),(\d+)(?:-(\d+),(\d+))?\s+(\S)$/.exec(line);
      if (!mm) throw new Error(`override 형식 오류: ${raw}`);
      const [x0, y0] = [Number(mm[1]), Number(mm[2])];
      const [x1, y1] = mm[3] ? [Number(mm[3]), Number(mm[4])] : [x0, y0];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out[y]![x] = mm[5]!;
    }
  }
  writeFileSync(outFile, out.map((r) => r.join("")).join("\n") + "\n");
  console.log(`wrote ${outFile} ${out[0]!.length}x${out.length}`);
} else {
  console.log("사용법은 파일 머리 주석 참고");
}
