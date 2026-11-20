import { createContext, useContext } from "react";
import type { ChatMessage } from "@kant/shared";
import type { BoxReward, Creature } from "./hooks";
import type { WorldFocus } from "./WorldMap";

/** 위 화면(Frame)과 아래 화면(Game)이 같이 쓰는 상태. */
export type UiState = {
  townName: string;
  setTownName: (name: string) => void;
  reward: BoxReward | null;
  setReward: (r: BoxReward | null) => void;
  /** 포켓몬 화면의 "강점 보기": 위 화면에 요약을 보인다. null 이면 필드. */
  summary: Creature | null;
  setSummary: (c: Creature | null) => void;
  /** 요약 쪽: 0 정보, 1 능력치, 2 기술. */
  summaryPage: number;
  setSummaryPage: (p: number) => void;
  /** 타운맵: 위 화면에 세계 지도를 보인다. null 이면 필드. */
  worldFocus: WorldFocus | null;
  setWorldFocus: (f: WorldFocus | null) => void;
  /** 채팅 화면: 위 화면에 고른 탭의 대화를 보인다. null 이면 필드. */
  chatView: ChatView | null;
  setChatView: (v: ChatView | null) => void;
  /** 가방 화면: 위 화면에 가방 그림과 고른 물건 설명을 보인다. null 이면 필드. */
  bagView: BagView | null;
  setBagView: (v: BagView | null) => void;
  /** 내 주인공 모습 id. 고르기 전·로그아웃 상태는 null. 필드가 이 그림으로 걷는다. */
  trainer: string | null;
  setTrainer: (t: string | null) => void;
  scene: OnboardScene | null;
  setScene: (s: OnboardScene | null) => void;
  /** 가진 중요한 물건 id(러닝슈즈·자전거). 사기 전에는 x·c 가 안 된다. */
  owned: string[];
  setOwned: (o: string[]) => void;
};

/** 처음 시작 흐름의 위 화면 장면. null 이면 보통 화면. */
export type OnboardScene = {
  /** 서버 주소 뒤에 붙는 그림 경로 */
  art: string | null;
  /** 바뀔 때마다 등장 연출이 다시 돈다 */
  artKey: string;
  anim: "slide" | "fade";
  caption?: string;
  text: string;
  /** 있으면 Enter·z·클릭으로 다 찍힌 뒤 호출 */
  onAdvance?: () => void;
};

export type BagView = {
  pocketKey: string;
  pocketLabel: string;
  item: { nameKo: string; sprite: string; desc: string; count: number | null } | null;
};
export type ChatView = { title: string; messages: ChatMessage[] };

export const UiContext = createContext<UiState>({
  townName: "",
  setTownName: () => {},
  reward: null,
  setReward: () => {},
  summary: null,
  setSummary: () => {},
  summaryPage: 0,
  setSummaryPage: () => {},
  worldFocus: null,
  setWorldFocus: () => {},
  chatView: null,
  setChatView: () => {},
  bagView: null,
  setBagView: () => {},
  trainer: null,
  setTrainer: () => {},
  scene: null,
  setScene: () => {},
  owned: [],
  setOwned: () => {},
});

export const useUi = () => useContext(UiContext);
