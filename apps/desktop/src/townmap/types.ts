/** 도식 타운맵(원작 포켓기어 지도 스타일) 데이터 형식. 원본은 `<지역>.src.json`, 그림과 장소 목록은 `pnpm townmap` 이 `<지역>.gen.ts` 로 만든다. */
export type TownNodeKind = "city" | "route" | "place" | "cave" | "mountain" | "plaza" | "forest" | "island";

export interface TownNode {
  id: string;
  name: string;
  kind: TownNodeKind;
  /** 그림 위의 칸(도트 좌표) 사각형. 선택 커서가 이 둘레를 감싼다. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 이 장소에 해당하는 지도 id 들(내 위치 표시에 쓴다). 없으면 위치 표시가 안 된다. */
  maps: string[];
  /** 공중날기로 갈 수 있는 마을. */
  fly?: boolean;
  /** 아직 들어갈 수 없는 곳(흐리게). */
  closed?: boolean;
  desc: string;
}

export interface TownMapData {
  region: string;
  /** 그림 크기(도트). */
  w: number;
  h: number;
  /** 그림(PNG data URI). */
  png: string;
  nodes: TownNode[];
}
