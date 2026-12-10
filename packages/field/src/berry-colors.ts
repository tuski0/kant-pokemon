// 열매 id → 열매 색. 브라우저(앱)에서도 읽으므로 Node 전용 모듈(png.ts 등)을 가져오지 않는다.
export type Rgb = readonly [number, number, number];
/** 열매 id → 열매 색. 객체 키 순서가 시트 칸 순서이고 shared BERRY_IDS 와 같아야 한다. */
export const BERRY_COLORS: Record<string, Rgb> = {
  "oran-berry": [64, 112, 232],
  "sitrus-berry": [248, 208, 48],
  "cheri-berry": [224, 48, 56],
  "pecha-berry": [248, 160, 176],
  "chesto-berry": [152, 80, 200],
};
