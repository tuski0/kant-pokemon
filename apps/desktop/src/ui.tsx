import { createContext, useContext } from "react";
import type { BoxReward } from "./hooks";

/** 위 화면(Frame)과 아래 화면(Game)이 같이 쓰는 상태. */
export type UiState = {
  townName: string;
  setTownName: (name: string) => void;
  reward: BoxReward | null;
  setReward: (r: BoxReward | null) => void;
};

export const UiContext = createContext<UiState>({
  townName: "",
  setTownName: () => {},
  reward: null,
  setReward: () => {},
});

export const useUi = () => useContext(UiContext);
