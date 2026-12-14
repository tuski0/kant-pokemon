// pnpm exec tsx scripts/raw-tiles.ts <지도id> <출력폴더> [배율 2] [가로칸 30] [세로칸 20]
// 지도 전체를 원작 그림 위 칸 격자 + 걷기 점(빨강=막힘, 주황=턱, 초록=계단, 파랑=물) 조각으로 잘라 <id>_x<열>_y<줄>.png 로 쓴다(1칸 겹침).
import { mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const [id, out, kS, wS, hS] = process.argv.slice(2);
mkdirSync(out!, { recursive: true });
const text = readFileSync(`maps/${id}.map`, "utf8");
const b = /^bg:\s*(\S+)\s+(-?\d+)\s*,\s*(-?\d+)/m.exec(text)!;
const rows = text.split("ground:\n")[1]!.split("\nend")[0]!.split("\n");
const W = rows[0]!.length, H = rows.length;
const cw = Number(wS ?? 30), ch = Number(hS ?? 20);
for (let y = 0; y < H; y += ch - 1) for (let x = 0; x < W; x += cw - 1) {
  const x1 = Math.min(W, x + cw), y1 = Math.min(H, y + ch);
  execFileSync("pnpm", ["exec", "tsx", "scripts/raw-grid.ts", `../../data/assets/${b[1]}`, b[3]!, String(x), String(y), String(x1), String(y1), kS ?? "2", `${out}/${id}_x${x}_y${y}.png`, id!], { stdio: "inherit" });
  if (x1 >= W) break;
  if (false) break;
}
