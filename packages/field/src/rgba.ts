// 서버의 PNG 내보내기와 클라이언트의 대체 그림이 같은 픽셀을 쓰도록 파일 입출력과 분리한다.
export interface Img {
  w: number;
  h: number;
  data: Uint8Array; // RGBA
}

export function makeImg(w: number, h: number): Img {
  return { w, h, data: new Uint8Array(w * h * 4) };
}
