// pnpm field:preview — 타일 목록 이미지와 샘플 마을 PNG를 data/generated/tiles-preview/에 만든다.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { writePng, scaleNearest } from "../src/png.js";
import { sampleTown, buildCollision } from "../src/town.js";
import { renderTown } from "./render.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const outDir = join(root, "data/generated/tiles-preview");

const full = renderTown(sampleTown()); // 칸 32px(원본 2배)
const half = scaleNearest(full, full.w / 2, full.h / 2); // 칸 16px, 정확히 절반
const x24 = scaleNearest(half, Math.round(half.w * 1.5), Math.round(half.h * 1.5)); // 칸 24px
writePng(join(outDir, "sample-town-16.png"), half);
writePng(join(outDir, "sample-town-24.png"), x24);
console.log(`sample-town-16.png ${half.w}x${half.h}, sample-town-24.png ${x24.w}x${x24.h}`);
console.log(buildCollision(sampleTown()).join("\n"));

if (process.argv.includes("--sheets")) {
  const tileset = join(root, "data/assets/tiles/public-gen4/Gen 4 Pack/Tilesets/Custom Outside tileset.png");
  execFileSync("npx", ["tsx", join(here, "sheet.ts"), tileset, join(outDir, "main"), "32", "24", "2"], { stdio: "inherit", shell: true });
}
