import { blit, type Img } from "../src/png.js";
import { prepareKantoBackdrop } from "./kanto-backdrops.js";

/**
 * 원본 PNG 대신 렌더 캐시에서만 보정한다. 같은 층의 인접한 바닥·벽을 사용해
 * 바위깨기 후 남는 그림과 실제 한 칸 통로를 덮고 있는 석순 밑동을 정리한다.
 * 칸 좌표는 .map의 bg 원점 기준, 끝부분에 걸친 그림의 위·아래 여백만 픽셀 단위.
 */
export function prepareBackdrop(file: string, img: Img): Img {
  prepareKantoBackdrop(file, img);
  const patch = (ox: number, oy: number) =>
    (x: number, y: number, sx: number, sy: number, cols = 1, height = 16, offsetY = 0) =>
      blit(img, img, ox + sx * 16, oy + sy * 16, cols * 16, height, ox + x * 16, oy + y * 16 + offsetY);

  switch (file) {
    case "maps/hgss/jh-5-cave-2f-clean.png": {
      const floor = patch(8, 0);
      // 다섯 개의 황색 바위. 상하 칸까지 걸친 픽셀도 제거하고 고정 석순은 보존한다.
      floor(4, 16, 4, 22, 1, 32);
      floor(3, 18, 3, 23, 1, 16, -5);
      floor(38, 3, 36, 3, 1, 32);
      floor(39, 5, 39, 10, 1, 23, -7);
      // 북쪽 갈림길·동쪽 통로·워프 도착 칸을 가리는 석순 그림만 걷어 낸다.
      floor(23, 3, 25, 3, 1, 32);
      floor(22, 4, 25, 4.25, 1, 16, 4);
      floor(38, 16, 38, 7, 1, 32);
      floor(38, 30, 38, 22, 1, 24, -5);
      break;
    }
    case "maps/hgss/jh-dark-1-clean.png": {
      const floor = patch(0, 0);
      floor(42, 13, 42, 11, 1, 32);
      floor(57, 46, 57, 44, 1, 21);
      break;
    }
    case "maps/hgss/jh-dark-2-clean.png":
      // 그림은 18번 칸 양쪽 경계에 두 픽셀씩 걸쳐 있다.
      blit(img, img, 16 * 16, 11 * 16, 22, 22, 18 * 16 - 3, 11 * 16);
      break;
    case "maps/hgss/jh-4-low-clean.png": {
      const floor = patch(0, 8);
      // 좁은 통로 위 장애물 그림을 실제로 막힌 칸에 맞춰 둔다.
      floor(21, 33, 48, 44.5, 1, 24, -8);
      floor(21, 34, 20, 34);
      floor(45, 44, 53, 45.25, 1, 12, 4);
      floor(45, 45, 46, 45);
      floor(51, 42, 52, 42);
      break;
    }
    case "maps/hgss/jh-5-lower-clean.png":
      // (5,23)의 바위를 깨면 남쪽 통로에 구형 바위 그림이 남지 않아야 한다.
      patch(8, 5)(5, 24, 5, 22, 1, 12, -3);
      break;
    case "maps/hgss/jh-5-cave-1f-clean.png":
      patch(0, 0)(29, 22, 30, 22);
      break;
    case "maps/hgss/jh-union-1f-clean.png": {
      const floor = patch(0, 1);
      // 동쪽 굽이와 남쪽 물가의 1칸짜리 통로는 아래쪽까지 열어 둔다.
      floor(22, 25, 22, 25, 2, 24, -8);
      floor(22, 26, 24, 26, 2);
      floor(20, 56, 20, 56, 1, 24, -8);
      floor(20, 57, 18, 57);
      break;
    }
  }
  return img;
}
