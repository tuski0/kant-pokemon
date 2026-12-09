// veekun overworld 묶음(pokemon/overworld/<방향>/<번호>.png, frame2/ 는 걸음 동작)을 종마다 한 장짜리 걷기 시트로 합친다.
// 사용: node scripts/build-follow-sheets.mjs <풀어 둔 pokemon/overworld 폴더> <출력 폴더(packages/gamedata/assets/follow)>
// 시트 = (칸 4개 가로)x(칸 2개 세로), 칸은 32x32 이고 큰 포켓몬(강철톤·루기아 등)은 64x64: 열 = 아래·위·왼쪽·오른쪽, 줄 = 서 있는 자세·걸음 자세(frame2). 이로치는 <출력>/shiny/<번호>.png.
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";

const [src, out] = process.argv.slice(2);
if (!src || !out) throw new Error("사용: build-follow-sheets.mjs <overworld 폴더> <출력 폴더>");
const DIRS = ["down", "up", "left", "right"];
const read = (p) => PNG.sync.read(fs.readFileSync(p));

function build(prefix, dest) {
  fs.mkdirSync(dest, { recursive: true });
  let n = 0;
  for (let id = 1; id <= 493; id++) {
    const files = DIRS.map((d) => [path.join(src, prefix, d, `${id}.png`), path.join(src, prefix, d, "frame2", `${id}.png`)]);
    const imgs = files.map((pair) => pair.map(read));
    const cell = imgs[0][0].width;
    const sheet = new PNG({ width: cell * 4, height: cell * 2 });
    imgs.forEach((pair, col) =>
      pair.forEach((img, row) => {
        if (img.width !== cell || img.height !== cell) throw new Error(`${files[col][row]}: ${img.width}x${img.height} (칸 ${cell})`);
        PNG.bitblt(img, sheet, 0, 0, cell, cell, col * cell, row * cell);
      }),
    );
    fs.writeFileSync(path.join(dest, `${id}.png`), PNG.sync.write(sheet));
    n++;
  }
  return n;
}
const a = build("", path.join(out, "walk"));
const b = build("shiny", path.join(out, "walk-shiny"));
console.log(`walk ${a}, walk-shiny ${b}`);
