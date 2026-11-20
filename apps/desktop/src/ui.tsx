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
  /** 내 주인공 모습 id. 고르기 전·로그아웃 상태는 null. 필드가 이 그림으로 걷는다. */
  trainer: string | null;
  setTrainer: (t: string | null) => void;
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
  trainer: null,
  setTrainer: () => {},
});

export const useUi = () => useContext(UiContext);
