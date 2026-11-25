// 원작 지도 그림(bg) 분석 도구. 사용:
//   npx tsx scripts/bg-tool.ts grid <png>                      칸 격자 시작 픽셀(ox,oy)을 찾는다(같은 칸 그림이 가장 많이 겹치는 값)
//   npx tsx scripts/bg-tool.ts cluster <png> <ox> <oy> <cols> <rows> <K> <out-prefix>
//       칸마다 색 특징으로 K 묶음을 만들어 <out-prefix>-grid.txt(글자 격자)와 <out-prefix>-overlay.png(묶음별 색 덧칠 + 칸 격자)를 쓴다.
//   npx tsx scripts/bg-tool.ts overlay <png> <ox> <oy> <class-grid.txt> <out.png>
//       칸 분류 글자 격자(. 걷기, B 막힘, ~ 물, , 풀숲 ...)를 원작 그림 위에 겹쳐 확인용 그림을 쓴다.
import { readFileSync, writeFileSync } from "node:fs";
import { readPng, writePng, makeImg, type Img } from "../src/png.js";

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

function tint(out: Img, tx: number, ty: number, S: number, c: readonly number[], a: number): void {
  for (let y = ty * S; y < (ty + 1) * S; y++)
    for (let x = tx * S; x < (tx + 1) * S; x++) {
      const o = (y * out.w + x) * 4;
      for (let k = 0; k < 3; k++) out.data[o + k] = Math.round(out.data[o + k]! * (1 - a) + c[k]! * a);
    }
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
  const [png, oxS, oyS, gridFile, outFile, scaleS] = args as [string, string, string, string, string, string | undefined];
  const img = readPng(png);
  const [ox, oy] = [oxS, oyS].map(Number) as [number, number];
  const grid = readFileSync(gridFile, "utf8").split("\n").filter((l) => l.length > 0);
  const rows = grid.length;
  const cols = grid[0]!.length;
  const S = Number(scaleS ?? 24);
  const out = renderBase(img, ox, oy, cols, rows, S);
  const COLORS: Record<string, readonly number[]> = { B: [230, 25, 75], "~": [0, 130, 255], ",": [255, 225, 25], "^": [245, 130, 48], v: [145, 30, 180], D: [0, 255, 255], "!": [255, 0, 255] };
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) {
      const c = COLORS[grid[ty]![tx]!];
      if (c) tint(out, tx, ty, S, c, 0.5);
    }
  for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) drawGrid(out, tx, ty, S, [0, 0, 0, 70]);
  writePng(outFile, out);
  console.log(`wrote ${outFile} ${cols}x${rows}`);
} else {
  console.log("사용법은 파일 머리 주석 참고");
}
