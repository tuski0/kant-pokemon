// 알프 숨은 아이템 방 그림 만들기(2026-12-01).
// 입력: data/assets/maps/hgss/alph/Ruins_of_Alph_Item_HGSS.png (원작 173x240px, 몬스터볼 4개가 그려져 있다)
// 출력(apps/desktop/public/interiors/):
//   alph-item-hgss.png        176x240 (오른쪽 3px 은 검정 채움). 몬스터볼 네 개를 지운 바닥 그림 = 실내 배경
//   alph-item-balls-hgss.png  176x240 원본 그대로(볼 있음). 앱이 안 주운 볼 칸 사각형만 이 그림에서 잘라 덮어 그린다.
// 볼 자리(칸 (3,7)(7,7)(3,10)(7,10))는 두 볼 사이의 깨끗한 가로 띠(y 132~155)를 같은 x 에서 복사해 지운다.
// 사용: node docs/mockups/alph-item-gen/make_item_room.cjs   (pngjs 는 packages/field 에 있다)
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "../../..");
const { PNG } = require(require.resolve("pngjs", { paths: [path.join(root, "packages/field")] }));
const src = PNG.sync.read(fs.readFileSync(path.join(root, "data/assets/maps/hgss/alph/Ruins_of_Alph_Item_HGSS.png")));
const W = 176, H = 240;
function padded() {
  const o = new PNG({ width: W, height: H });
  for (let i = 0; i < o.data.length; i += 4) o.data.set([0, 0, 0, 255], i);
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
    const i = (y * src.width + x) * 4, j = (y * W + x) * 4;
    o.data.set([src.data[i], src.data[i + 1], src.data[i + 2], 255], j);
  }
  return o;
}
// 볼 사각형(앱 interiors.ts 의 ALPH_ITEM_BALL_RECTS 와 같아야 한다): x, y, w, h
const RECTS = [[41, 107, 28, 24], [105, 107, 28, 24], [41, 157, 28, 24], [105, 157, 28, 24]];
const SRC_Y = 132; // 깨끗한 띠 시작(24줄)
const balls = padded();
const clean = padded();
for (const [rx, ry, rw, rh] of RECTS) {
  for (let dy = 0; dy < rh; dy++) for (let dx = 0; dx < rw; dx++) {
    const s = ((SRC_Y + dy) * W + rx + dx) * 4, d = ((ry + dy) * W + rx + dx) * 4;
    clean.data.set(clean.data.subarray(s, s + 4), d);
  }
}
const out = path.join(root, "apps/desktop/public/interiors");
fs.writeFileSync(path.join(out, "alph-item-hgss.png"), PNG.sync.write(clean));
fs.writeFileSync(path.join(out, "alph-item-balls-hgss.png"), PNG.sync.write(balls));
console.log("ok");
