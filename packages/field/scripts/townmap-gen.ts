// 도식 타운맵 생성기. 원작 HGSS 포켓기어 지도(254x190 도트)의 규칙을 따른다: 모든 요소에 회색 외곽선, 도시=위 밝은 빨강/아래 어두운 빨강 2톤,
// 길=흰 3칸+어두운 테두리, 땅=등고선처럼 계단 진 황토 띠, 물=파랑+해안 밝은 띠+모래 한 줄.
// 사용: pnpm townmap [지역=yd]  → apps/desktop/src/townmap/<지역>.src.json 을 읽어 <지역>.gen.ts(그림 data URI + 장소 목록)를 쓴다.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

type RGB = [number, number, number];
type Node = { id: string; name: string; kind: string; x: number; y: number; w: number; h: number; maps: string[]; fly?: boolean; closed?: boolean; desc: string };
type WaterShape =
  | { kind: "coast"; base: number; a1: number; f1: number; a2: number; f2: number }
  | { kind: "ellipse"; cx: number; cy: number; rx: number; ry: number }
  | { kind: "slope"; x0: number; y0: number; k: number }
  | { kind: "rect"; x: number; y: number; w: number; h: number };
type Src = {
  region: string; w: number; h: number;
  water: WaterShape[]; hills: [number, number, number, number][]; lakes?: { cx: number; cy: number; rx: number; ry: number }[];
  waves?: [number, number][]; trees: [number, number][]; autumn: [number, number][];
  roads: [number, number][][]; seaRoads?: [number, number][][]; dots: [number, number][];
  decor: { kind: string; x: number; y: number; w: number; h: number }[];
  nodes: Node[];
};

const C = {
  line: [72, 72, 76] as RGB, white: [255, 255, 255] as RGB,
  green: [98, 194, 148] as RGB,
  peach: [240, 196, 152] as RGB, tan: [228, 172, 120] as RGB, brown: [200, 144, 92] as RGB, brownD: [168, 116, 72] as RGB,
  water: [90, 170, 240] as RGB, water2: [124, 196, 250] as RGB, water3: [70, 146, 220] as RGB, sand: [236, 214, 160] as RGB,
  redT: [255, 88, 112] as RGB, redB: [168, 44, 72] as RGB, redH: [255, 144, 160] as RGB,
  place: [118, 212, 168] as RGB,
  gray: [176, 176, 184] as RGB, grayD: [120, 120, 128] as RGB, grayL: [214, 214, 222] as RGB, grayDD: [90, 90, 98] as RGB,
  dim: [170, 176, 172] as RGB, dimD: [128, 134, 130] as RGB,
  yellow: [255, 208, 64] as RGB, yellowL: [255, 240, 160] as RGB,
  treeG: [60, 150, 90] as RGB, treeL: [92, 190, 112] as RGB, trunk: [140, 92, 56] as RGB, autumn: [240, 150, 40] as RGB, autumnL: [252, 190, 70] as RGB,
};

export function renderTownMap(src: Src): PNG {
  const { w: W, h: H } = src;
  const png = new PNG({ width: W, height: H });
  const px = (x: number, y: number, c: RGB) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    png.data[i] = c[0]; png.data[i + 1] = c[1]; png.data[i + 2] = c[2]; png.data[i + 3] = 255;
  };
  const rect = (x: number, y: number, w: number, h: number, c: RGB) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, c); };

  // ---- 지형 ----
  const isWater = (x: number, y: number): boolean =>
    src.water.some((s) => {
      if (s.kind === "coast") return y > s.base + s.a1 * Math.sin(x / s.f1) + s.a2 * Math.sin(x / s.f2);
      if (s.kind === "ellipse") return ((x - s.cx) / s.rx) ** 2 + ((y - s.cy) / s.ry) ** 2 < 1;
      if (s.kind === "slope") return x > s.x0 && y > s.y0 + (x - s.x0) * s.k;
      return x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
    }) || (src.lakes ?? []).some((l) => ((x - l.cx) / l.rx) ** 2 + ((y - l.cy) / l.ry) ** 2 < 1);
  const hillD = (x: number, y: number) => {
    const qx = Math.floor(x / 2) * 2, qy = Math.floor(y / 2) * 2; // 2칸 단위 계단
    let d = 9;
    for (const [cx, cy, rx, ry] of src.hills) d = Math.min(d, Math.sqrt(((qx - cx) / rx) ** 2 + ((qy - cy) / ry) ** 2));
    return d;
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (isWater(x, y)) {
        let near = 99;
        for (let dy = -4; dy <= 4 && near > 1; dy++) for (let dx = -4; dx <= 4; dx++) if (!isWater(x + dx, y + dy)) near = Math.min(near, Math.abs(dx) + Math.abs(dy));
        px(x, y, near <= 3 ? C.water2 : C.water);
        continue;
      }
      const d = hillD(x, y);
      px(x, y, d < 0.45 ? C.peach : d < 0.72 ? C.tan : d < 0.9 ? C.brown : d < 1 ? C.brownD : C.green);
    }
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++)
      if (!isWater(x, y) && (isWater(x - 1, y) || isWater(x + 1, y) || isWater(x, y - 1) || isWater(x, y + 1))) px(x, y, C.sand);
  for (const [x, y] of src.waves ?? []) { rect(x, y, 4, 1, C.water3); rect(x + 1, y + 1, 2, 1, C.water3); }

  // ---- 그리기 도구 ----
  const box = (x: number, y: number, w: number, h: number, fill: RGB) => {
    rect(x, y, w, h, C.line); rect(x + 1, y + 1, w - 2, h - 2, fill);
    for (const [cx, cy] of [[x + 1, y + 1], [x + w - 2, y + 1], [x + 1, y + h - 2], [x + w - 2, y + h - 2]] as const) px(cx, cy, C.line);
  };
  const dot = (x: number, y: number, fill: RGB = C.place) => { rect(x - 1, y - 2, 3, 5, C.line); rect(x - 2, y - 1, 5, 3, C.line); rect(x - 1, y - 1, 3, 3, fill); };
  const tree = (x: number, y: number, g: RGB = C.treeG, l: RGB = C.treeL) => { rect(x, y + 5, 1, 2, C.trunk); rect(x - 2, y, 5, 5, C.line); rect(x - 1, y + 1, 3, 3, g); px(x - 1, y + 1, l); px(x, y + 1, l); };
  const dome = (x: number, y: number, w: number, fill: RGB) => {
    for (let r = 0; r < w / 2 + 1; r++) { const hw = Math.round(Math.sqrt((w / 2) ** 2 - (w / 2 - r) ** 2 + 0.01)); rect(x - hw, y - (Math.round(w / 2) - r), hw * 2 + 1, 1, C.line); }
    for (let r = 1; r < w / 2; r++) { const hw = Math.round(Math.sqrt((w / 2 - 1) ** 2 - (w / 2 - 1 - r) ** 2 + 0.01)); rect(x - hw, y - (Math.round(w / 2) - r), hw * 2 + 1, 1, fill); }
    rect(x - 1, y - 2, 3, 3, C.line);
  };
  const mountain = (x: number, y: number, f: RGB, d: RGB) => {
    const tri = (cx: number, base: number, h: number, col: RGB) => {
      for (let r = 0; r <= h; r++) { const hw = Math.round((r / h) * (h * 0.9)); rect(cx - hw - 1, base - h + r, hw * 2 + 3, 1, C.line); }
      for (let r = 1; r <= h; r++) { const hw = Math.round((r / h) * (h * 0.9)); rect(cx - hw, base - h + r, hw * 2 + 1, 1, col); }
      for (let r = 2; r <= h; r += 2) px(cx - Math.round((r / h) * (h * 0.9)), base - h + r, d);
    };
    tri(x - 7, y, 9, f); tri(x + 6, y, 11, C.grayL); tri(x, y, 8, f);
  };
  const city = (x: number, y: number, w: number, h: number) => {
    rect(x, y, w, h, C.line);
    const top = Math.floor((h - 2) / 2);
    rect(x + 1, y + 1, w - 2, top, C.redT); rect(x + 1, y + 1 + top, w - 2, h - 2 - top, C.redB);
    if (w >= 12) rect(x + 2, y + 2, w - 4, 1, C.redH);
    for (const [cx, cy] of [[x + 1, y + 1], [x + w - 2, y + 1], [x + 1, y + h - 2], [x + w - 2, y + h - 2]] as const) px(cx, cy, C.line);
  };

  // ---- 길: 테두리를 모두 먼저, 흰 선을 나중에 그려 교차로가 깔끔하게 합쳐진다 ----
  const seg = (a: [number, number], b: [number, number], r: number, c: RGB) => {
    const x0 = Math.min(a[0], b[0]) - r, x1 = Math.max(a[0], b[0]) + r, y0 = Math.min(a[1], b[1]) - r, y1 = Math.max(a[1], b[1]) + r;
    rect(x0, y0, x1 - x0 + 1, y1 - y0 + 1, c);
  };
  for (const [r, c] of [[2, C.line], [1, C.white]] as const) for (const pts of src.roads) for (let i = 0; i + 1 < pts.length; i++) seg(pts[i]!, pts[i + 1]!, r, c);

  // 바다 길: 흰 점선(5칸 점, 8칸 간격)
  for (const pts of src.seaRoads ?? []) {
    let carry = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1]!;
      const len = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
      for (let s = 0; s <= len; s++) {
        if ((carry + s) % 8 !== 0) continue;
        const x = ax + Math.sign(bx - ax) * s, y = ay + Math.sign(by - ay) * s;
        rect(x - 2, y - 2, 5, 5, C.line); rect(x - 1, y - 1, 3, 3, C.white);
      }
      carry += len;
    }
  }

  // ---- 장식 ----
  for (const [x, y] of src.trees) tree(x, y);
  for (const [x, y] of src.autumn) tree(x, y, C.autumn, C.autumnL);
  for (const d of src.decor) { if (d.kind === "city") city(d.x, d.y, d.w, d.h); else if (d.kind === "place") box(d.x, d.y, d.w, d.h, C.place); }
  for (const [x, y] of src.dots) dot(x, y);

  // ---- 장소 ----
  for (const n of src.nodes) {
    const dim = !!n.closed;
    if (n.kind === "city") city(n.x, n.y, n.w, n.h);
    else if (n.kind === "plaza") { box(n.x, n.y, n.w, n.h, C.yellow); rect(n.x + 4, n.y + 4, n.w - 8, n.h - 8, C.yellowL); }
    else if (n.kind === "cave") dome(n.x + Math.floor(n.w / 2), n.y + n.h - 1, n.w, dim ? C.dimD : C.brownD);
    else if (n.kind === "mountain") { mountain(n.x + 12, n.y + 16, C.gray, C.grayD); mountain(n.x + 22, n.y + 38, C.grayD, C.grayDD); }
    else if (n.kind === "forest") {
      box(n.x, n.y, n.w, n.h, [70, 160, 100]);
      for (let i = 0; i < 3; i++) tree(n.x + 5 + i * 7, n.y + 3, [40, 120, 70], [70, 160, 90]);
      for (let i = 0; i < 2; i++) tree(n.x + 8 + i * 8, n.y + 9, [40, 120, 70], [70, 160, 90]);
    }
    else if (n.kind === "island") {
      const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
      for (let y = n.y; y < n.y + n.h; y++) for (let x = n.x; x < n.x + n.w; x++) {
        const d = ((x + 0.5 - cx) / (n.w / 2)) ** 2 + ((y + 0.5 - cy) / (n.h / 2)) ** 2;
        if (d < 0.7) px(x, y, C.green); else if (d < 0.88) px(x, y, C.sand); else if (d < 1) px(x, y, C.water2);
      }
      dome(Math.round(cx) - 7, Math.round(cy) + 2, 8, C.brownD);
      dome(Math.round(cx) + 7, Math.round(cy) + 4, 8, C.brownD);
    }
    else if (n.kind === "place") {
      box(n.x, n.y, n.w, n.h, dim ? C.dim : C.place);
      if (dim) rect(n.x + 3, n.y + 3, 4, 6, C.dimD);
      else for (const [dx, dy] of [[4, 4], [13, 4], [22, 4], [8, 12], [17, 12]] as const) { rect(n.x + dx, n.y + dy, 6, 6, C.line); rect(n.x + dx + 1, n.y + dy + 1, 4, 4, C.brown); }
    }
  }
  return png;
}

function main() {
  const region = process.argv[2] ?? "yd";
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/desktop/src/townmap");
  const src = JSON.parse(readFileSync(join(dir, `${region}.src.json`), "utf8")) as Src;
  const png = renderTownMap(src);
  const b64 = PNG.sync.write(png).toString("base64");
  const nodes = src.nodes.map((n) => ({ ...n }));
  const body =
    `// 자동 생성 파일 — 고치지 말고 ${region}.src.json 을 고친 뒤 \`pnpm townmap ${region}\` 으로 다시 만든다.\n` +
    `import type { TownMapData } from "./types";\n\n` +
    `export const ${region.toUpperCase()}_TOWNMAP: TownMapData = ${JSON.stringify({ region, w: src.w, h: src.h, png: `data:image/png;base64,${b64}`, nodes }, null, 2)};\n`;
  writeFileSync(join(dir, `${region}.gen.ts`), body);
  console.log(`wrote ${region}.gen.ts (${src.w}x${src.h}, 장소 ${nodes.length}, 그림 ${Math.round(b64.length / 1024)}KB)`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
