import type { AlphPuzzleId, DexEntry, InteriorKind, WildBattleView, WildMonView, WildMoveView } from "@kant/shared";
import type { FxCall } from "./fxKinds";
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
  /** 도감 화면: 위 화면에 고른 포켓몬의 상세를 보인다. null 이면 필드. */
  dexView: DexView | null;
  setDexView: (v: DexView | null) => void;
  /** 박스 화면: 위 화면에 파티 목록을 보이고 고르게 한다. null 이면 보통 화면. */
  boxView: BoxView | null;
  setBoxView: (v: BoxView | null) => void;
  /** 박스 화면의 세대 탭 줄: 위 화면 맨 아래에 그린다. null 이면 숨긴다. */
  boxTabs: BoxTabsView | null;
  setBoxTabs: (v: BoxTabsView | null) => void;
  /** 내 주인공 모습 id. 고르기 전·로그아웃 상태는 null. 필드가 이 그림으로 걷는다. */
  trainer: string | null;
  setTrainer: (t: string | null) => void;
  scene: OnboardScene | null;
  setScene: (s: OnboardScene | null) => void;
  /** 가진 중요한 물건 id(러닝슈즈·자전거). 사기 전에는 x·c 가 안 된다. */
  owned: string[];
  setOwned: (o: string[]) => void;
  /** 진행 중인 야생 전투. 있으면 위 화면은 전투 장면, 아래 화면은 전투 메뉴다. */
  battle: BattleSession | null;
  setBattle: (b: BattleSession | null) => void;
  /** 건물 문에 들어섰을 때 여는 곳(센터·상점). 있으면 아래 화면이 그 화면이 된다. */
  place: Place | null;
  setPlace: (p: Place | null) => void;
  /** 센터·상점 건물 안. 있으면 위 화면은 실내를 걷는 장면이다(말을 걸면 place 가 열린다). */
  interior: InteriorState | null;
  setInterior: (i: InteriorState | null) => void;
};

/** door: 들어온 문의 월드 칸 좌표(나올 때 그 앞으로 돌아간다). arrive: 있으면 spawn 대신 이 칸에서 시작한다(알프 지하 홀↔입구 방 사다리 이동). */
/** puzzle: 알프 퍼즐 방이면 어느 퍼즐인지(들어온 문이 정한다, 없으면 투구) */
export type InteriorState = { kind: InteriorKind; name: string; door: { x: number; y: number }; arrive?: { x: number; y: number; dir?: "up" | "down" }; puzzle?: AlphPuzzleId };

/** healed: 전멸해서 센터로 옮겨진 경우(이미 회복되어 있다). */
export type Place = { kind: "center" | "shop" | "locked" | "championRoad" | "alphPuzzle" | "alphHidden" | "hallOfFame" | "hallBoard"; name: string; healed?: boolean; puzzle?: AlphPuzzleId };

/** 전투 화면 상태: 서버의 최신 상태(view)와, 사건을 차례로 보여 주는 동안의 표시용 값(disp). */
export type BattleSession = {
  view: WildBattleView;
  /** 기술 고르기에서 커서를 올린 기술. 있으면 위 화면 아래 칸이 문장 대신 기술 정보를 보인다. */
  moveHint?: WildMoveView | null;
  disp: {
    active: number;
    hp: number[];
    status: (string | null)[];
    enemyHp: number;
    enemyStatus: string | null;
    /** 트레이너가 다음 포켓몬을 내보내는 동안 화면에 보일 상대(없으면 view.enemy) */
    enemyShown?: WildMonView;
    message: string;
    /** 스프라이트 연출: CSS 클래스 이름. mk·ek 가 바뀔 때마다 그쪽 연출을 다시 시작한다. */
    fx: { me: string; enemy: string; mk: number; ek: number };
    /** 기술·상태 연출(알갱이 효과). k 가 바뀔 때마다 한 번 재생한다. */
    effect: FxCall | null;
  };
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
  /** 있으면 A 키·클릭으로 다 찍힌 뒤 호출 */
  onAdvance?: () => void;
  /** 있으면 B(취소) 키로 호출한다("예/아니오" 확인에서 아니오). 다 찍힌 뒤에만 받는다. */
  onCancel?: () => void;
  /** 로그인 전 위 화면: 그림 대신 몬스터볼과 게임 이름을 보인다. */
  title?: boolean;
  /** 대화창 글자 색(오류). */
  tone?: "err";
};

export type BoxView = {
  title: string;
  rows: { speciesId: number; nameKo: string; level: number; shiny?: boolean; hp?: number; maxHp?: number; expPct?: number }[];
  sel: number;
  onSelect: (i: number) => void;
};

export type BoxTabsView = {
  tabs: { id: number; label: string; short: string }[];
  current: number;
  onPick: (id: number) => void;
};

export type BagView = {
  pocketKey: string;
  pocketLabel: string;
  item: { nameKo: string; sprite: string; desc: string; count: number | null } | null;
};
/** 도감 위 화면: 고른 종의 정보와 설명 문장. 본 수·잡은 수는 머리줄에 보인다. */
export type DexView = { entry: DexEntry | null; seen: number; caught: number; shinyCaught?: number; total: number };
export type ChatView = { title: string; messages: ChatMessage[]; me: string; /** 귓속말 탭이면 true(모든 글에 시간을 보인다). */ dm?: boolean };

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
  dexView: null,
  setDexView: () => {},
  boxView: null,
  setBoxView: () => {},
  boxTabs: null,
  setBoxTabs: () => {},
  trainer: null,
  setTrainer: () => {},
  scene: null,
  setScene: () => {},
  owned: [],
  setOwned: () => {},
  battle: null,
  setBattle: () => {},
  place: null,
  setPlace: () => {},
  interior: null,
  setInterior: () => {},
});

export const useUi = () => useContext(UiContext);
