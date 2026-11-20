// pnpm --filter @kant/field run drafts — maps-drafts/*.map 시안을 검증(지도 단독)하고 그린다. 게임·월드 조립(maps/)과는 무관하다.
// 출력: data/generated/maps-preview/draft-<id>-24.png(칸 24px), draft-<id>-12.png(칸 12px, 큰 지도 훑어보기용)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scaleNearest, writePng } from "../src/png.js";
import { mapToScene, parseMap, validateMap } from "../src/gridmap.js";
import { renderTown } from "./render.js";

const here = dirname(fileURLToPath(import.meta.url));
const draftsDir = join(here, "../maps-drafts");
const outDir = join(here, "../../../data/generated/maps-preview");

let failed = false;
// 시안 폴더가 없거나 비어 있으면(모두 maps/ 로 옮겨졌으면) 할 일이 없다.
const drafts = existsSync(draftsDir) ? readdirSync(draftsDir) : [];
if (drafts.filter((n) => n.endsWith(".map")).length === 0) console.log("시안이 없다(maps-drafts/ 가 비었다).");
for (const f of drafts.filter((n) => n.endsWith(".map")).sort()) {
  const m = parseMap(readFileSync(join(draftsDir, f), "utf8"));
  const errors = validateMap(m);
  if (errors.length > 0) {
    failed = true;
    console.error(`${m.id} 검증 실패:\n` + errors.map((e) => "  - " + e).join("\n"));
    continue;
  }
  const full = renderTown(mapToScene(m)); // 칸 32px
  const half = scaleNearest(full, full.w / 2, full.h / 2); // 칸 16px
  const img24 = scaleNearest(half, Math.round(half.w * 1.5), Math.round(half.h * 1.5));
  const img12 = scaleNearest(half, Math.round(half.w * 0.75), Math.round(half.h * 0.75));
  writePng(join(outDir, `draft-${m.id}-24.png`), img24);
  writePng(join(outDir, `draft-${m.id}-12.png`), img12);
  console.log(`${m.id}: ${m.rows[0]!.length}x${m.rows.length}칸 -> draft-${m.id}-24.png, draft-${m.id}-12.png (검증 통과)`);
}
if (failed) process.exit(1);
