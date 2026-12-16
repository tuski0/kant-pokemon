import { blit, type Img } from "../src/png.js";

/** 배경 그림을 직접 바꾸지 않고 게임에 내보낼 때만 충돌과 어긋난 부분을 보정한다. */
export function prepareKantoBackdrop(file: string, img: Img): void {
  if (file === "maps/hgss/champion-road-1f-clean.png") {
    // (11,14)는 괴력 바위 구역으로 들어가는 유일한 틈. 여기를 막으면 38칸이 고립된다.
    // 원점 (6,1). 옆 칸의 빈 벽과 바닥으로 튀어나온 석순만 가리고,
    // (11,15)에 실제로 남는 작은 돌의 윗부분은 같은 모양의 (17,16)에서 복원한다.
    const x = 6 + 11 * 16;
    const y = 1 + 14 * 16;
    blit(img, img, x + 16, y - 6, 16, 20, x, y - 6);
    blit(img, img, x + 96, y + 26, 16, 6, x, y + 14);
    // 괴력 바위 (13,16)를 밀었을 때 원래 그림의 윗조각이 남지 않게 한다.
    blit(img, img, x + 16, y + 26, 16, 6, x + 32, y + 26);
  }
  if (file === "maps/hgss/champion-road-2f-clean.png") {
    // 괴력 바위 (51,14) 배경을 지우면서 잘렸던 위쪽 벽의 밑동과 아래쪽 계단을 잇는다.
    const x = 11 + 51 * 16;
    const y = 2 + 14 * 16;
    blit(img, img, x + 16, y, 16, 9, x, y);
    blit(img, img, x - 32, y + 16, 16, 32, x, y + 16);
  }
  if (file === "maps/hgss/champion-road-3f-clean.png") {
    // 바위깨기 뒤에 갈색 돌 조각이나 검은 줄이 남지 않게 하고, 고정 석순의 잘린 밑동은 복원한다.
    const x = 7 + 43 * 16;
    const y = 3 + 10 * 16;
    blit(img, img, x + 3 * 16, y, 16, 6, x, y);
    blit(img, img, x + 5 * 16, y, 16, 5, x + 4 * 16, y);
    blit(img, img, x + 3 * 16, y + 16, 16, 1, x + 4 * 16, y + 16);
    blit(img, img, x + 6 * 16, y + 14 * 16 + 2, 16, 2, x + 6 * 16, y + 14 * 16);
  }
}
