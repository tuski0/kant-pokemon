// 파도타기 주인공 시트: 앉은 주인공 그림(4방향 x 4프레임) 밑에 탈것(라프라스) 시트를 칸마다 깐다. 순수 함수.
import { blit, makeImg, type Img } from "./png.js";

/** 탈것을 주인공보다 이만큼(원본 픽셀) 내려 깔아, 주인공이 등에 앉은 것처럼 보인다 */
export const SURF_MOUNT_DY = 6;

/** rider·mount 모두 한 변이 4칸인 정사각 시트(예: 256x256, 칸 64px). 위쪽 칸 밖으로 넘치는 탈것 부분은 잘린다. */
export function withSurfMount(rider: Img, mount: Img): Img {
  const out = makeImg(rider.w, rider.h);
  const cell = rider.w / 4;
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++) {
      blit(out, mount, c * cell, r * cell, cell, cell - SURF_MOUNT_DY, c * cell, r * cell + SURF_MOUNT_DY);
      blit(out, rider, c * cell, r * cell, cell, cell, c * cell, r * cell);
    }
  return out;
}
