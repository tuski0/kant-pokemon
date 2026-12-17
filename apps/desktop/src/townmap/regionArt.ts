// 타운맵 '지역 전체'(R) 배경: 원작 HGSS 지역 지도 그림 위에 우리 구간이 어디쯤인지 놓은 자리표(2026-12-14 사용자 결정).
// 그림은 서버가 /field/region-<지도 region: 값>.png 로 준다(원본 data/assets/maps/hgss/townmap/, 출처 archives.bulbagarden.net JohtoMap.png·HGSS_Kanto.png).
// 사각형은 그림 픽셀(x,y,w,h). 원작 지도에는 건물 이름이 없어 그림을 눈으로 읽어 잡은 근사 자리라, 어긋나면 이 표만 고친다.
// 표에 없는 구간(동굴·지하층·광장 쪽)은 지도 위에 올리지 않고 가장자리 목록으로 보인다.
import type { AreaMap } from "../worldAreas";

export interface ArtRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface RegionArt {
  /** 그림 크기(px) */
  w: number;
  h: number;
  /** 구간(지도 id) → 그림 위 사각형 */
  rects: Record<string, ArtRect>;
}

export const REGION_ART: Record<string, RegionArt> = {
  // 연두: 원작 HGSS 연두 지도(1961x1316). 도라지=원작 도라지(새싹탑 있는 북서쪽 마을), 31번도로는 그 동쪽, 알프·32번도로는 그 남쪽(근사), 몰타르·42번도로는 북동, 은빛산은 맨 오른쪽 눈 덮인 산.
  yd: {
    w: 1961,
    h: 1316,
    rects: {
      "jh-town": { x: 715, y: 350, w: 190, h: 160 },
      "jh-1": { x: 900, y: 440, w: 230, h: 110 },
      "jh-2": { x: 905, y: 655, w: 95, h: 230 },
      "jh-3": { x: 800, y: 630, w: 130, h: 110 },
      "jh-r33": { x: 700, y: 940, w: 210, h: 80 },
      "jh-r35": { x: 656, y: 560, w: 72, h: 150 },
      "jh-goldenrod": { x: 640, y: 710, w: 170, h: 170 },
      // 창작 마을은 원작 지명과 겹치지 않는 연두의 빈 자리에 표시한다.
      "jh-windpond": { x: 1080, y: 600, w: 115, h: 80 },
      "jh-windpond-trail": { x: 1100, y: 690, w: 75, h: 130 },
      "jh-4": { x: 990, y: 400, w: 320, h: 110 },
      "jh-5": { x: 1700, y: 560, w: 150, h: 160 },
      "jh-5-up": { x: 1640, y: 400, w: 210, h: 160 },
      "jh-5-top": { x: 1720, y: 310, w: 160, h: 110 },
    },
  },
  // 태초: 원작 HGSS 관동 지도(1594x1215). 태초마을=태초(Pallet) 남쪽 반도, ①②③ 은 그 위로 북쪽 길, 28번도로는 맨 왼쪽 산 아래 길, 먼 바다 섬은 남쪽 바다 섬들.
  tc: {
    w: 1594,
    h: 1215,
    rects: {
      "tc-town": { x: 570, y: 740, w: 150, h: 100 },
      "tc-1": { x: 590, y: 600, w: 120, h: 140 },
      "tc-2": { x: 570, y: 380, w: 170, h: 220 },
      "tc-3": { x: 650, y: 230, w: 330, h: 90 },
      "tc-4": { x: 815, y: 580, w: 70, h: 300 },
      "tc-5": { x: 740, y: 975, w: 260, h: 100 },
      "jh-r28": { x: 140, y: 540, w: 300, h: 110 },
    },
  },
};

export const regionArtOf = (region: string | undefined): RegionArt | undefined => (region ? REGION_ART[region] : undefined);

export interface PlacedMap extends ArtRect {
  id: string;
  name: string;
}

/** 구간 목록을 그림 위에 놓인 것과 못 놓인 것으로 나눈다. 놓인 것의 좌표는 그림 픽셀. */
export function placeMaps(list: readonly Pick<AreaMap, "id" | "name">[], art: RegionArt, nameOf: (m: Pick<AreaMap, "id" | "name">) => string): { placed: PlacedMap[]; unplaced: { id: string; name: string }[] } {
  const placed: PlacedMap[] = [];
  const unplaced: { id: string; name: string }[] = [];
  for (const m of list) {
    const r = art.rects[m.id];
    if (r) placed.push({ id: m.id, name: nameOf(m), ...r });
    else unplaced.push({ id: m.id, name: nameOf(m) });
  }
  return { placed, unplaced };
}

/** 내 위치 점: 구간 안 칸 좌표(local)를 구간 사각형 안 비율로 옮긴 그림 픽셀. 사각형이 없으면 null. */
export function artDot(art: RegionArt, mapId: string, area: { w: number; h: number }, local: { x: number; y: number }): { x: number; y: number } | null {
  const r = art.rects[mapId];
  if (!r || area.w <= 0 || area.h <= 0) return null;
  return { x: r.x + ((local.x + 0.5) / area.w) * r.w, y: r.y + ((local.y + 0.5) / area.h) * r.h };
}
