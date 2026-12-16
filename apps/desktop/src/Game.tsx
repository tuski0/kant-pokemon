import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  type CreaturesState,
  type Creature,
  type TownsState,
  type GiftState,
  CropSprite,
  PartyIcon,
  ItemImage,
  formatDuration,
  useActiveTime,
  useBoxState,
  useConnection,
  useInputSnapshot,
  useRemainingMs,
  useServerUrl,
  type EggHatchResponse,
} from "./hooks";
import { treasureMapEntries } from "./treasure";
import { useUi } from "./ui";
import { setFieldKeysEnabled } from "./fieldInput";
import { type PanelAction, type PartyMode, PARTY_SLOTS, backStep, menuItems, movePanel, partyErrorText, wrapPage } from "./party";
import { ChatScreen, useChat } from "./ChatScreen";
import { ShopScreen } from "./ShopScreen";
import { EvolveFlow } from "./EvolveFlow";
import { PostBattleEvo } from "./PostBattleEvo";
import { LearnFlow } from "./LearnFlow";
import { type EvoTarget, pickEvolutionTargets } from "./evoTargets";
import { PartyPanel } from "./PartyPanel";
import { BoxScreen } from "./BoxScreen";
import { DexScreen } from "./DexScreen";
import { hasClaimable } from "./dexGen";
import { sfx } from "./sound";
import { SettingsScreen } from "./SettingsScreen";
import { aLabel, arrowOf, bLabel, dirLabel, dirOf, isA, isB, isEnter, isEsc, isRegionKey, isSpaceKey, useControls } from "./keymap";
import { BattleScreen, startSession, TYPE_COLOR, TYPE_KO } from "./BattleScreen";
import { PlaceScreen } from "./PlaceScreen";
import { StarterStep } from "./StarterStep";
import { MovesPanel } from "./MovesPanel";
import type { CdListResponse, DexResponse, EvolutionOption, EvolutionsResponse, WildBattleView } from "@kant/shared";
import { BAG_COLOR, BagArt } from "./BagTop";
import { BOX_OPEN_COST as BOX_COST, cdSprite, EGG_HATCH_COST, HM_ITEMS, KEY_ITEM_INFO, SHOP_ITEMS } from "@kant/shared";
import { GLOBAL_TAB, canOpenQuickChat, dmUnread } from "./chat";
import { getOverlay, setQuickOpen, setQuickSender } from "./chatOverlay";
import { HmTeach, ownedHms } from "./HmTeach";
import { useFly } from "./useFly";
import { FLY_HERE_TEXT, FLY_TOWNS, type FlyDetail, flyTownOfMap } from "./flyTown";
import { getFacing, useFieldLoc } from "./fieldLoc";
import { areaMapAt } from "./worldAreas";
import { type ViewExit, allMapEntries, buildingsOf, listWindow, pickExit, exitLabel, exitsOf, hereView, neighborMap, regionMaps, shortName, stepIndex } from "./townView";
import { artDot, placeMaps, regionArtOf } from "./townmap/regionArt";
import { PERIOD_LABEL, useGameClock } from "./timePeriod";
import type { TimePeriod } from "@kant/shared";
import "./game.css";

const TOWN_ERROR_TEXT: Record<string, string> = {
  starter_required: "먼저 첫 포켓몬을 골라야 합니다",
  network: "서버에 연결할 수 없습니다",
};

type Screen = "home" | "creatures" | "bag" | "dex" | "box" | "towns" | "chat" | "settings" | "gift";

const icon = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const MENU: { key: Exclude<Screen, "home">; label: string; svg: ReactNode }[] = [
  { key: "creatures", label: "포켓몬", svg: icon(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><circle cx="12" cy="12" r="2.5" /></>) },
  { key: "bag", label: "가방", svg: icon(<><path d="M6 8h12l1 12H5z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>) },
  { key: "dex", label: "도감", svg: icon(<><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M9 8h6M9 12h6" /></>) },
  { key: "box", label: "박스", svg: icon(<><path d="M4 9h16v11H4z" /><path d="M3 5h18v4H3z" /><path d="M10 13h4" /></>) },
  { key: "towns", label: "타운맵", svg: icon(<><path d="M4 11l8-6 8 6" /><path d="M6 10v10h12V10" /><path d="M10 20v-5h4v5" /></>) },
  { key: "chat", label: "채팅", svg: icon(<><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></>) },
];

type GameData = {
  conn: ReturnType<typeof useConnection>;
  input: ReturnType<typeof useInputSnapshot>;
  active: ReturnType<typeof useActiveTime>;
  box: ReturnType<typeof useBoxState>;
  remaining: number | null;
  stopReason: string;
};

const CD_CLASS_KO = { physical: "물리", special: "특수", status: "변화" } as const;
/** 가방 기술머신 CD 설명: 타입·분류·위력·명중·PP 와 원작 설명문. 옛 서버는 숫자를 안 보내므로 있는 것만 쓴다. */
function cdDesc(c: CdListResponse["cds"][number]): string {
  const head = `${TYPE_KO[c.typeId] ?? "?"}타입 ${c.damageClass ? `${CD_CLASS_KO[c.damageClass]} ` : ""}기술.`;
  const stats = c.pp ? ` 위력 ${c.power ?? "―"} · 명중 ${c.accuracy ?? "필중"} · PP ${c.pp}.` : "";
  return `${head}${stats}${c.flavor ? ` ${c.flavor}` : ""} 한 번 가르치면 사라진다.`;
}

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

function useTowns() {
  const ui = useUi();
  const [data, setData] = useState<TownsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      invoke<TownsState>("get_towns")
        .then((d) => { setData(d); setError(null); })
        .catch((e) => setError(TOWN_ERROR_TEXT[String(e)] ?? "서버에 연결할 수 없습니다")),
    [],
  );
  useEffect(() => { load(); }, [load]);
  const cur = data?.towns.find((t) => t.generation === data.selected);
  const { setTownName } = ui;
  useEffect(() => {
    if (cur) setTownName(cur.nameKo);
  }, [cur?.nameKo, setTownName]);
  return { data, cur, error, reload: load };
}
type TownsApi = ReturnType<typeof useTowns>;

/** 2세대 열기 선물(이미 가입한 계정이 한 번): 받을 선물이 있을 때만 홈에 버튼이 뜬다. 상태는 앱을 켤 때와 선물 화면을 닫을 때 서버에서 다시 읽는다. */
function useGift() {
  const [state, setState] = useState<GiftState | null>(null);
  const load = useCallback(() => {
    invoke<GiftState>("get_gift").then(setState).catch(() => {});
  }, []);
  useEffect(load, [load]);
  return { state, reload: load };
}
type GiftApi = ReturnType<typeof useGift>;

function GiftScreen({ gift, onBack, onClaimed }: { gift: GiftApi; onBack: () => void; onClaimed: () => void }) {
  useControls();
  const s = gift.state;
  if (!s || s.status !== "available")
    return (
      <SubScreen title="선물" onBack={onBack}>
        <p className="tm-row">받을 선물이 없습니다.</p>
      </SubScreen>
    );
  return (
    <SubScreen title="선물" onBack={onBack}>
      <StarterStep
        state={{ status: "choosing", candidates: s.candidates, rerollsLeft: 0 }}
        gift={{ onBack }}
        onChange={() => {
          gift.reload();
          onClaimed(); // 파티·박스가 바뀌었으니 다시 읽는다
        }}
      />
    </SubScreen>
  );
}

function SubScreen({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="sub">
      <div className="sub-head">
        <h2>{title}</h2>
        <button className="btn back" onClick={onBack} aria-label="돌아가기">✕ 돌아가기</button>
      </div>
      <div className="sub-body">{children}</div>
    </div>
  );
}

/** 건물 안에 있는 동안의 아래 화면: 조작 안내만 보인다. */
function InteriorHint({ name }: { name: string }) {
  useControls();
  return (
    <div className="home">
      <p className="hint" style={{ fontSize: 14, textAlign: "center", marginTop: 40 }}>{name} 안</p>
      <p className="hint" style={{ textAlign: "center" }}>{dirLabel()}로 걷기 · 사람·물건을 마주 보고 {aLabel()} 로 말 걸기</p>
      <p className="hint" style={{ textAlign: "center" }}>아래쪽 빨간 매트를 밟으면 밖으로 나갑니다</p>
    </div>
  );
}

function Home({ g, onGo, chatUnread, giftReady, dexReward }: { g: GameData; onGo: (s: Screen) => void; chatUnread: number; giftReady: boolean; dexReward: boolean }) {
  const { conn, input, box, remaining, stopReason } = g;
  const canOpen = !!box?.hasBox && !!input && input.count >= BOX_COST;
  const url = useServerUrl();
  const { period, clock } = useGameClock(url);
  return (
    <div className="home">
      {conn && conn.state !== "connected" && (
        <p className="warn">
          연결 확인 중 ({conn.secondsLeft ?? 0}초 안에 복구되지 않으면 종료)
          <br />
          연결을 확인하는 동안에는 입력 적립이 보류됩니다.
        </p>
      )}
      {input && !input.listening && (
        <p className="warn">
          입력 감시가 꺼져 있습니다. 시스템 설정 → 개인정보 보호 및 보안 → <b>입력 모니터링</b>에서 이 앱을
          실행한 프로그램(터미널 등)을 허용한 뒤 앱을 다시 실행하세요.
        </p>
      )}
      <div className="status">
        <div className="cell">
          <span className="cell-label">입력</span>
          <strong>{input ? input.count.toLocaleString() : "-"}</strong>
        </div>
        <div className={canOpen ? "cell cell-hot" : "cell"}>
          <span className="cell-label">다음 상자</span>
          <strong>{box?.hasBox ? "도착!" : remaining === null ? "-" : formatDuration(remaining)}</strong>
          {box?.hasBox ? <span className="cell-note">대표 옆에서 열기</span> : stopReason && <span className="cell-note">{stopReason}</span>}
        </div>
        <button className="cell cell-btn" onClick={() => onGo("settings")} aria-label="설정">
          <span className="cell-label">7</span>
          <strong>설정</strong>
        </button>
      </div>
      {giftReady && (
        <button className="btn gift-btn" onClick={() => onGo("gift")}>
          선물이 도착했습니다! 2세대 스타팅 받기
        </button>
      )}
      <div className="menu">
        {MENU.map((m, i) => (
          <button key={m.key} className="btn menu-btn" onClick={() => onGo(m.key)}>
            <span className="menu-num">{i + 1}</span>
            {m.svg}
            <span>{m.label}</span>
            {m.key === "dex" && dexReward && <span className="menu-dot" role="img" aria-label="받을 도감 보상이 있다" />}
            {m.key === "chat" && chatUnread > 0 && <span className="badge menu-badge">{chatUnread > 99 ? "99+" : chatUnread}</span>}
          </button>
        ))}
      </div>
      <DigitalClock period={period} clock={clock} />
    </div>
  );
}

/** 홈 아래 빈 곳의 전자시계: 게임 시각(1분 = 실제 1초)과 시간대. 시계를 못 받으면(옛 서버) 시간대만 보인다. */
function DigitalClock({ period, clock }: { period: TimePeriod; clock: string }) {
  const [hh, mm] = clock.split(":");
  return (
    <div className={`digi digi-${period}`} role="timer" aria-label={`게임 시각 ${clock}, ${PERIOD_LABEL[period].name}`}>
      <span className="digi-period">{PERIOD_LABEL[period].icon} {PERIOD_LABEL[period].name}</span>
      <span className="digi-time">
        {hh}
        <span className="digi-colon">:</span>
        {mm}
      </span>
    </div>
  );
}

type TmItem = { kind: "exit"; exit: ViewExit } | { kind: "here" };

/**
 * 타운맵: 위 화면은 지금 있는 **지역** 안 구간 한 장(필드 그림)과 내 위치·방향, 출구·건물 이름표.
 * 방향키는 그 쪽 가장자리 출구로 바로 넘기고(그 쪽 출구가 여럿이면 처음엔 고르기, 또 누르면 다음 출구, A 로 넘김), 가장자리가 아닌 출구는 그 방향으로 고른 뒤 A.
 * B 는 넘겨 보는 중이면 지금 위치로 돌아오고, 아니면 닫는다. 다른 지역으로 가는 출구는 이름만 보이고 넘겨 보지 않는다.
 * R 은 지금 지역 전체를 한 장으로 보는 화면: 방향키로 구간을 고르고 A 로 그 구간 자세히 보기, R·B 로 돌아간다.
 * Space 는 "모든 지도" 목록(바깥·동굴·지하층 전부): ↑↓ 로 고르면 위 화면이 바로 그 지도로 바뀌고, ◀▶ 는 지역(광장·태초·연두) 단위로 건너뛰며, A·Space·B 로 닫는다.
 * Tab 은 공중날기 마을 목록: 방향키로 고르고 A 로 날아가며(조건·이동은 서버), B·Tab 은 목록을 닫는다.
 */
export function TownMapScreen({ onBack }: { onBack: () => void }) {
  useControls();
  const { setWorldFocus, place, interior } = useUi();
  const loc = useFieldLoc();
  const here = useMemo(
    () => (loc ? hereView(loc.maps, loc.exits, loc.attach, loc.x, loc.y) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loc?.x, loc?.y, loc?.maps, loc?.exits, loc?.attach],
  );
  const [viewMap, setViewMap] = useState<string | null>(null);
  const [sel, setSel] = useState(-1); // -1: 고른 출구 없음
  const [regionOpen, setRegionOpen] = useState(false);
  const [regionSel, setRegionSel] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [listSel, setListSel] = useState(0);
  const [flyOpen, setFlyOpen] = useState(false);
  const [flySel, setFlySel] = useState(0);
  const mapId = viewMap ?? here?.mapId ?? null;
  const info = mapId ? loc?.maps.find((m) => m.id === mapId) : undefined;
  const exits = useMemo(() => (loc && mapId ? exitsOf(loc.exits ?? [], loc.maps, mapId) : []), [loc?.exits, loc?.maps, mapId]); // eslint-disable-line react-hooks/exhaustive-deps
  const buildings = useMemo(() => (loc && mapId ? buildingsOf(loc.doors, loc.maps, loc.exits, mapId) : []), [loc?.doors, loc?.maps, loc?.exits, mapId]); // eslint-disable-line react-hooks/exhaustive-deps
  const atHere = !!here && mapId === here.mapId;
  const items = useMemo<TmItem[]>(
    () => [...exits.filter((e) => !e.cross).map((exit): TmItem => ({ kind: "exit", exit })), ...(here && !atHere ? [{ kind: "here" } as TmItem] : [])],
    [exits, here, atHere],
  );
  const cur = sel >= 0 ? items[Math.min(sel, items.length - 1)] : undefined;
  const curSel = cur ? items.indexOf(cur) : -1;
  // 지역 전체 보기: 지금 보는 구간과 같은 지역의 바깥 구간들. 점은 내가 그 지역 바깥에 있을 때만.
  // 원작 지역 지도 그림이 있는 지역(연두·태초)만 R 보기가 열린다. 구간은 그림 위 자리표(townmap/regionArt.ts)에 놓고, 표에 없는 구간은 가장자리 목록으로.
  const regionArt = regionArtOf(info?.region);
  const regionList = useMemo(() => (loc && info && regionArt ? regionMaps(loc.maps, info.region) : []), [loc?.maps, info, regionArt]); // eslint-disable-line react-hooks/exhaustive-deps
  const regionPlaced = useMemo(() => (regionArt ? placeMaps(regionList, regionArt, (m) => shortName(m.name, m.id)) : null), [regionList, regionArt]);
  const hereArea = loc ? areaMapAt(loc.maps, loc.x, loc.y) : null;
  const regionDot = loc && hereArea && regionArt ? artDot(regionArt, hereArea.id, hereArea, { x: loc.x - hereArea.x, y: loc.y - hereArea.y }) : null;
  const regionOn = regionOpen && regionList.length > 0;
  const hereTown = here ? flyTownOfMap(here.mapId)?.id ?? null : null;

  const fly = useFly((r) => {
    // 필드가 어두워졌다 밝아지며 센터 앞으로 옮기고, 타운맵을 닫아 필드로 돌아간다.
    window.dispatchEvent(new CustomEvent<FlyDetail>("kant:fly", { detail: { x: r.x, y: r.y, nameKo: r.nameKo, byNameKo: r.byNameKo } }));
    onBack();
  });
  // 출구로 넘겨 본 뒤에는 방금 온 쪽으로 돌아가는 출구를 미리 골라 둔다(A 한 번이면 되돌아감).
  const cameFrom = useRef<string | null>(null);
  const go = useCallback(
    (id: string, from: string | null = null) => {
      cameFrom.current = from;
      setViewMap(id);
      setSel(-1);
      setRegionOpen(false);
      fly.clear();
    },
    [fly],
  );
  const act = (it: TmItem | undefined) => {
    if (!it) return;
    if (it.kind === "exit") go(it.exit.target, mapId);
    else go(here!.mapId);
  };
  useEffect(() => {
    const from = cameFrom.current;
    if (!from || !mapId) return;
    cameFrom.current = null;
    const k = items.findIndex((it) => it.kind === "exit" && it.exit.target === from);
    setSel(k);
  }, [mapId, items]);
  const entries = useMemo(() => (loc ? allMapEntries(loc.maps) : []), [loc?.maps]); // eslint-disable-line react-hooks/exhaustive-deps
  const openList = () => {
    if (entries.length === 0) return;
    fly.clear();
    setRegionOpen(false);
    setListSel(Math.max(0, entries.findIndex((e) => e.id === mapId)));
    setListOpen(true);
  };
  const listTo = (i: number) => {
    const e = entries[i];
    if (!e) return;
    setListSel(i);
    setViewMap(e.id);
    setSel(-1);
  };
  const listDir = (dir: "up" | "right" | "down" | "left") => {
    const n = entries.length;
    if (dir === "up" || dir === "down") return listTo(stepIndex(listSel, n, dir === "up" ? -1 : 1));
    // 좌우: 다음·이전 지역의 첫 지도(이전은 지금 지역 처음이 아니면 지금 지역 처음)
    const g = entries[listSel]?.group;
    const first = (name: string) => entries.findIndex((e) => e.group === name);
    const groups = [...new Set(entries.map((e) => e.group))];
    const gi = groups.indexOf(g ?? "");
    if (dir === "right") return listTo(first(groups[(gi + 1) % groups.length]!));
    const cur0 = first(g ?? "");
    listTo(listSel !== cur0 ? cur0 : first(groups[(gi - 1 + groups.length) % groups.length]!));
  };
  const openRegion = () => {
    if (regionList.length === 0) return;
    fly.clear();
    setListOpen(false);
    setRegionSel(regionList.some((m) => m.id === mapId) ? mapId : regionList[0]!.id);
    setRegionOpen(true);
  };
  const doDir = (dir: "up" | "right" | "down" | "left") => {
    if (listOpen) return listDir(dir);
    if (regionOn) {
      // 그림 위 사각형 중심 기준 이웃. 고른 구간이 그림에 없으면(목록 구간) 그림 위 첫 구간부터.
      const n = regionPlaced ? (regionSel && regionPlaced.placed.some((m) => m.id === regionSel) ? neighborMap(regionPlaced.placed, regionSel, dir) : regionPlaced.placed[0]?.id ?? null) : null;
      if (n) setRegionSel(n);
      return;
    }
    if (flyOpen) return setFlySel(stepIndex(flySel, FLY_TOWNS.length, dir === "up" || dir === "left" ? -1 : 1));
    if (!info) return;
    // 방향키는 고르기만 한다(넘기기는 A). 그 쪽에 출구가 없으면 그대로 두고 거절음.
    const r = pickExit(exits.filter((e) => !e.cross), cur?.kind === "exit" ? cur.exit : null, atHere ? here!.dot : null, dir, info.w, info.h);
    const k = r ? items.findIndex((it) => it.kind === "exit" && it.exit === r) : -1;
    if (k >= 0) setSel(k);
    else sfx("deny");
  };
  const openFly = () => {
    fly.clear();
    const i = FLY_TOWNS.findIndex((t) => t.id !== hereTown);
    setFlySel(i < 0 ? 0 : i);
    setFlyOpen(true);
  };
  const doFly = (i: number) => {
    const t = FLY_TOWNS[i];
    if (!t) return;
    if (t.id === hereTown) return fly.show(FLY_HERE_TEXT);
    fly.fly(t.id, !!place || !!interior);
  };

  useEffect(() => {
    if (!loc || !mapId || !info) return setWorldFocus(null);
    const dot = atHere ? here!.dot : null;
    const rs = regionOn ? regionList.find((m) => m.id === regionSel) : undefined;
    setWorldFocus({
      mapId,
      title: rs ? `지역 전체 · ${shortName(rs.name, rs.id)}` : shortName(info.name, mapId),
      ...(regionOn && regionArt && regionPlaced && info?.region
        ? {
            region: {
              region: info.region,
              w: regionArt.w,
              h: regionArt.h,
              maps: regionPlaced.placed,
              unplaced: regionPlaced.unplaced,
              selected: regionSel ?? "",
              dot: regionDot,
              onSelect: (id: string) => setRegionSel(id),
            },
          }
        : {}),
      w: info.w,
      h: info.h,
      dot: regionOn ? null : dot,
      here: regionOn ? (regionDot ? "지금 여기" : null) : dot ? "지금 여기" : null,
      facing: dot ? getFacing() ?? null : null,
      buildings,
      exits,
      selected: cur?.kind === "exit" ? exits.indexOf(cur.exit) : null,
      onSelect: (i) => {
        const k = items.findIndex((it) => it.kind === "exit" && it.exit === exits[i]);
        if (k >= 0) setSel(k);
      },
    });
  }, [loc, mapId, info, exits, buildings, items, atHere, here, cur, regionOn, regionList, regionArt, regionPlaced, regionSel, regionDot, setWorldFocus]);
  useEffect(() => () => setWorldFocus(null), [setWorldFocus]);

  const keys = useRef<{ onBack: () => void; dir: (d: "up" | "right" | "down" | "left") => void; act: () => void; tab: () => void; space: () => void; region: () => void }>({ onBack, dir: () => {}, act: () => {}, tab: () => {}, space: () => {}, region: () => {} });
  keys.current = {
    onBack: () => {
      if (flyOpen) setFlyOpen(false);
      else if (listOpen) setListOpen(false);
      else if (regionOn) setRegionOpen(false);
      else if (here && !atHere) go(here.mapId);
      else onBack();
    },
    dir: doDir,
    act: () => {
      if (flyOpen) doFly(flySel);
      else if (listOpen) setListOpen(false);
      else if (regionOn) regionSel && go(regionSel);
      else act(cur);
    },
    tab: () => {
      setListOpen(false);
      if (regionOn) setRegionOpen(false);
      if (flyOpen) setFlyOpen(false);
      else openFly();
    },
    space: () => {
      if (flyOpen) return;
      if (listOpen) setListOpen(false);
      else openList();
    },
    region: () => {
      if (flyOpen) return;
      if (regionOn) setRegionOpen(false);
      else openRegion();
    },
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const dir = dirOf(e);
      if (dir) keys.current.dir(dir);
      else if (e.key === "Tab") keys.current.tab();
      else if (isSpaceKey(e)) {
        if (!e.repeat) keys.current.space();
      } else if (isRegionKey(e)) {
        if (!e.repeat) keys.current.region();
      }
      else if (isA(e)) {
        if (!e.repeat) keys.current.act();
      } else if (isB(e)) keys.current.onBack();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const label = (it: TmItem) => (it.kind === "exit" ? exitLabel(it.exit) : "◎ 지금 위치로");
  const desc = !cur
    ? loc?.exits ? (exits.some((e) => !e.cross) ? `${dirLabel()}로 출구를 고르고 ${aLabel().toUpperCase()} 키로 그 쪽 지도를 넘겨 봅니다.` : "이 지역 안에서 더 넘겨 볼 구간이 없습니다.") : "지도 정보를 불러오는 중이거나 서버 갱신 전입니다."
    : cur.kind === "exit"
      ? `${aLabel()} 키로 ${cur.exit.name} 지도를 넘겨 봅니다.`
      : "내가 서 있는 곳의 지도로 돌아옵니다.";
  if (flyOpen) {
    const t = FLY_TOWNS[flySel];
    return (
      <SubScreen title="공중날기" onBack={() => setFlyOpen(false)}>
        <div className="tm-card">
          <p className="tm-title">갈 마을 고르기</p>
          <ul className="tm-items" aria-label="공중날기 마을">
            {FLY_TOWNS.map((town, i) => (
              <li key={town.id}>
                <button className={i === flySel ? "btn tm-item on" : "btn tm-item"} onClick={() => { setFlySel(i); doFly(i); }}>
                  {i === flySel ? "▶ " : ""}✈ {town.nameKo}
                  {town.id === hereTown ? " (지금 여기)" : ""}
                </button>
              </li>
            ))}
          </ul>
          <p className="tm-row">{t ? `${t.nameKo}의 포켓몬센터 앞으로 날아갑니다. (뱃지·공중날기·가 본 마을 필요)` : ""}</p>
          {fly.msg && <p className="tm-row" role="status">{fly.msg}</p>}
        </div>
        <p className="hint">{dirLabel()}로 고르기 · {aLabel()} 날아가기 · Tab·{bLabel()} 닫기</p>
      </SubScreen>
    );
  }
  if (listOpen) {
    const [from, to] = listWindow(entries.length, listSel, 9);
    return (
      <SubScreen title="타운맵" onBack={() => setListOpen(false)}>
        <div className="tm-card">
          <p className="tm-title">모든 지도 ({listSel + 1}/{entries.length})</p>
          <ul className="tm-items" aria-label="모든 지도">
            {from > 0 && <li className="tm-row">▲ 더 있음</li>}
            {entries.slice(from, to).map((en, k) => {
              const i = from + k;
              return (
                <li key={en.id}>
                  <button className={i === listSel ? "btn tm-item on" : "btn tm-item"} onClick={() => listTo(i)}>
                    {i === listSel ? "▶ " : ""}[{en.group}] {en.name}
                    {en.indoor ? " (안)" : ""}
                    {here?.mapId === en.id ? " · 지금 여기" : ""}
                  </button>
                </li>
              );
            })}
            {to < entries.length && <li className="tm-row">▼ 더 있음</li>}
          </ul>
        </div>
        <p className="hint">↑↓ 고르면 위 화면이 바뀜 · ◀▶ 지역 건너뛰기 · {aLabel()}·Space·{bLabel()} 닫기</p>
      </SubScreen>
    );
  }
  if (regionOn) {
    const rs = regionList.find((m) => m.id === regionSel);
    return (
      <SubScreen title="타운맵" onBack={() => setRegionOpen(false)}>
        <div className="tm-card">
          <p className="tm-title">
            지역 전체{rs ? ` · ${shortName(rs.name, rs.id)}` : ""}
            {regionDot && <span className="tm-here">지금 여기</span>}
          </p>
          <p className="tm-row">{dirLabel()}로 구간을 고르고 {aLabel()} 로 그 지도를 자세히 봅니다.</p>
          <button className="btn tm-flybtn" onClick={() => setRegionOpen(false)}>✕ 돌아가기 (R)</button>
        </div>
        <p className="hint">{dirLabel()}로 구간 고르기 · {aLabel()} 그 구간 보기 · R·{bLabel()} 돌아가기</p>
      </SubScreen>
    );
  }
  return (
    <SubScreen title="타운맵" onBack={onBack}>
      <div className="tm-card">
        <p className="tm-title">
          {info ? shortName(info.name, info.id) : "타운맵"}
          {atHere && <span className="tm-here">지금 여기</span>}
        </p>
        {items.length > 0 && (
          <ul className="tm-items" aria-label="출구와 이동">
            {items.map((it, i) => (
              <li key={i}>
                <button className={i === curSel ? "btn tm-item on" : "btn tm-item"} onClick={() => { setSel(i); act(it); }}>
                  {i === curSel ? "▶ " : ""}
                  {label(it)}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="tm-row">{desc}</p>
        {entries.length > 0 && <button className="btn tm-flybtn" onClick={openList}>☰ 모든 지도 (Space)</button>}
        {regionList.length > 0 && <button className="btn tm-flybtn" onClick={openRegion}>▦ 지역 한 장 (R)</button>}
        <button className="btn tm-flybtn" onClick={openFly}>✈ 공중날기 (Tab)</button>
      </div>
      <p className="hint">{dirLabel()}로 출구 고르기 · {aLabel()} 넘겨 보기 · Space 모든 지도 · R 지역 한 장 · Tab 공중날기 · {bLabel()} {here && !atHere ? "지금 위치로" : "돌아가기"}</p>
    </SubScreen>
  );
}

/** 4세대식 파티 화면: 아래에 패널 6개, 강점 보기는 위 화면에 요약으로 보인다. */
function CreaturesScreen({ version, onBack }: { version: number; onBack: () => void }) {
  useControls();
  const url = useServerUrl();
  const { setSummary, setSummaryPage } = useUi();
  const [data, setData] = useState<CreaturesState | null>(null);
  const [sel, setSel] = useState(0);
  const [mode, setMode] = useState<PartyMode>("panels");
  const [menuIdx, setMenuIdx] = useState(0);
  const [from, setFrom] = useState(0);
  const [showing, setShowing] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const { summaryPage, summary } = useUi();
  // 진화: 지금 할 수 있는 경로(개체 id → 경로). 진화가 끝나면 다시 받는다.
  const [evos, setEvos] = useState<Record<string, EvolutionOption[]>>({});
  const [evoPick, setEvoPick] = useState<EvolutionOption[]>([]);
  const [evoIdx, setEvoIdx] = useState(0);
  const [evoOpt, setEvoOpt] = useState<EvolutionOption | null>(null);
  const [evoVer, setEvoVer] = useState(0);
  useEffect(() => {
    invoke<EvolutionsResponse>("get_evolutions")
      .then((r) => setEvos(Object.fromEntries(Object.entries(r.creatures).map(([id, o]) => [id, o.filter((x) => x.ready)]).filter(([, o]) => (o as EvolutionOption[]).length > 0))))
      .catch(() => setEvos({}));
  }, [version, evoVer]);

  useEffect(() => {
    invoke<CreaturesState>("get_creatures").then(setData).catch((e) => setMsg({ text: partyErrorText(e), err: true }));
  }, [version]);

  const slots: (Creature | null)[] = Array.from({ length: PARTY_SLOTS }, (_, i) => {
    if (!data) return null;
    const id = data.party?.[i];
    if (data.party) return (id && data.creatures.find((c) => c.id === id)) || null;
    return data.creatures[i] ?? null;
  });
  const count = slots.filter(Boolean).length;
  const cur = slots[sel] ?? null;
  const hasStats = slots.some((c) => c?.stats);

  // 요약을 보는 중이면 고른 포켓몬으로 위 화면을 맞춘다.
  useEffect(() => {
    if (showing && cur) setSummary(cur);
  }, [showing, cur, setSummary]);
  // 위 화면의 닫기 버튼으로 요약이 닫히면 아래 화면도 패널 상태로 돌아간다.
  useEffect(() => {
    if (!summary && mode === "summary") {
      setShowing(false);
      setMode("panels");
    }
  }, [summary, mode]);
  // 화면을 나가면 위 화면은 필드로 돌아간다.
  useEffect(
    () => () => {
      setSummary(null);
      setSummaryPage(0);
    },
    [setSummary, setSummaryPage],
  );

  const apply = (p: Promise<CreaturesState>, nextSel: number, ok: string) => {
    setBusy(true);
    p.then((d) => { setData(d); setSel(nextSel); setMsg({ text: ok, err: false }); })
      .catch((e) => setMsg({ text: partyErrorText(e), err: true }))
      .finally(() => { setBusy(false); setMode("panels"); });
  };
  const swapTo = (to: number) => {
    const a = slots[from];
    if (!a || to === from) { setMode("panels"); return; }
    if (!slots[to]) { setMsg({ text: "빈 칸으로는 옮길 수 없습니다", err: true }); return; }
    apply(invoke<CreaturesState>("move_creature", { creatureId: a.id, to: { kind: "party", slot: to } }), to, "순서를 바꿨습니다");
  };
  const runAction = (action: PanelAction) => {
    if (!cur) return;
    if (action === "summary") {
      setShowing(true);
      setSummary(cur);
      setMode("summary");
    } else if (action === "moves") {
      setMode("moves");
    } else if (action === "evolve") {
      const o = evos[cur.id] ?? [];
      if (o.length === 1) {
        setEvoOpt(o[0]!);
        setMode("evolve");
      } else if (o.length > 1) {
        setEvoPick(o);
        setEvoIdx(0);
        setMode("evopick");
      } else setMode("panels");
    } else if (action === "swap") {
      setFrom(sel);
      setMode("swap");
      setMsg({ text: "바꿀 자리를 고르세요", err: false });
    } else if (action === "leader") {
      apply(invoke<CreaturesState>("set_representative_creature", { creatureId: cur.id }), 0, `${cur.nameKo}가 대표가 되었습니다`);
    } else {
      setMode("panels");
    }
  };
  const items = menuItems(sel, !!cur && (evos[cur.id]?.length ?? 0) > 0);

  const clickPanel = (i: number) => {
    if (busy) return;
    if (mode === "swap") return swapTo(i);
    if (!slots[i]) return;
    setSel(i);
    if (mode === "summary") return;
    setMenuIdx(0);
    setMode("menu");
    setMsg(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || busy || mode === "moves" || mode === "evolve") return;
      const ak = arrowOf(e);
      const k: string = ak ?? "";
      const isArrow = ak !== null;
      const ok = isA(e);
      const back = isB(e);
      let handled = true;
      if (mode === "menu") {
        if (k === "ArrowUp" || k === "ArrowDown") setMenuIdx((m) => (m + (k === "ArrowDown" ? 1 : -1) + items.length) % items.length);
        else if (ok) runAction(items[menuIdx]!.action);
        else if (back) setMode(backStep("menu").mode);
        else handled = false;
      } else if (mode === "evopick") {
        if (k === "ArrowUp" || k === "ArrowDown") setEvoIdx((m) => (m + (k === "ArrowDown" ? 1 : -1) + evoPick.length) % evoPick.length);
        else if (ok) {
          setEvoOpt(evoPick[evoIdx]!);
          setMode("evolve");
        } else if (back) setMode("panels");
        else handled = false;
      } else if (mode === "summary") {
        if (k === "ArrowLeft" || k === "ArrowRight") setSummaryPage(wrapPage(summaryPage, k === "ArrowRight" ? 1 : -1));
        else if (k === "ArrowUp") setSel((s) => Math.max(0, s - 1));
        else if (k === "ArrowDown") setSel((s) => Math.min(count - 1, s + 1));
        else if (back) {
          const r = backStep("summary");
          setShowing(false);
          setSummary(null);
          setSummaryPage(0);
          setMode(r.mode);
        }
        else handled = false;
      } else if (mode === "swap") {
        if (isArrow) setSel((s) => movePanel(s, ak!));
        else if (ok) swapTo(sel);
        else if (back) { setMode("panels"); setMsg(null); }
        else handled = false;
      } else {
        if (isArrow) setSel((s) => movePanel(s, ak!));
        else if (ok) { if (cur) { setMenuIdx(0); setMode("menu"); setMsg(null); } }
        else if (back) onBack();
        else handled = false;
      }
      if (handled) e.preventDefault();
    };
    // 캡처 단계: Game 의 전역 Esc(홈으로)보다 먼저 받아서, 메뉴·교환 중 Esc 는 한 단계만 뒤로 간다.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  return (
    <div className="party">
      {mode === "moves" && cur ? (
        <MovesPanel creatureId={cur.id} nameKo={cur.nameKo} onClose={() => setMode("panels")} />
      ) : (<>
      <div className="party-grid">
        {slots.map((c, i) => (
          <PartyPanel
            key={i}
            c={c ? { speciesId: c.speciesId, nameKo: c.nameKo, level: c.level, shiny: c.shiny, form: c.form, hp: c.hp ?? c.stats?.hp, maxHp: c.stats?.hp, expPct: c.expToNext == null || c.levelBaseExp == null || c.exp == null ? undefined : Math.min(100, Math.max(0, ((c.exp - c.levelBaseExp) / Math.max(1, c.expToNext - c.levelBaseExp)) * 100)) } : null}
            lead={i === 0}
            url={url}
            showHp={hasStats}
            canEvolve={!!c && (evos[c.id]?.length ?? 0) > 0}
            state={mode === "swap" && i === from ? "moving" : i === sel ? "sel" : ""}
            onClick={() => clickPanel(i)}
          />
        ))}
      </div>
      <div className="party-foot">
        <p className={mode !== "summary" && msg?.err ? "party-msg err" : "party-msg"} style={mode === "summary" ? { color: "#2f5f9a" } : undefined}>
          {mode === "summary" ? `강점 보기 중 · ${bLabel()} 닫기` : msg?.text ?? ""}
        </p>
        <button className="btn party-quit" onClick={onBack}>그만두기</button>
      </div>
      </>)}
      {mode === "evopick" && cur && (
        <div className="party-menu" role="menu">
          {evoPick.map((o, i) => (
            <button key={o.to} role="menuitem" className={i === evoIdx ? "on" : ""} onClick={() => (setEvoOpt(o), setMode("evolve"))}>
              {o.nameKo}
            </button>
          ))}
        </div>
      )}
      {mode === "evolve" && cur && evoOpt && (
        <EvolveFlow
          creature={cur}
          option={evoOpt}
          onDone={(changed) => {
            setMode("panels");
            setEvoOpt(null);
            if (changed) {
              setEvoVer((n) => n + 1);
              invoke<CreaturesState>("get_creatures").then(setData).catch(() => {});
            }
          }}
        />
      )}
      {mode === "menu" && cur && (
        <div className="party-menu" role="menu">
          {items.map((m, i) => (
            <button key={m.action} role="menuitem" className={i === menuIdx ? "on" : ""} onClick={() => runAction(m.action)}>
              {m.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// 도구 주머니는 상점 종류와 같게 나눈다(볼·회복약·상태 회복·진화). 기술머신은 아직 비어 있다.
const POCKETS = [
  { key: "ball", label: "볼" },
  { key: "heal", label: "회복약" },
  { key: "status", label: "상태 회복" },
  { key: "evo", label: "진화" },
  { key: "tool", label: "도구" },
  { key: "tm", label: "기술머신" },
  { key: "key", label: "중요한 물건" },
] as const;
type PocketKey = (typeof POCKETS)[number]["key"];

type BagEntry = { id: string; nameKo: string; sprite: string; desc: string; count: number | null; /** 기술머신 CD 의 기술 타입(줄 앞 색 점) */ typeId?: number };

function BagScreen({ version, onBack }: { version: number; onBack: () => void }) {
  useControls();
  const { owned, setBagView } = useUi();
  const [eggs, setEggs] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [bonusKeys, setBonusKeys] = useState<string[]>([]);
  const [treasure, setTreasure] = useState(0);
  const [pocket, setPocket] = useState<PocketKey>("ball");
  const [sel, setSel] = useState<Record<string, number>>({});
  // 회복 물건을 쓸 때 고르는 파티(체력 표시)와 결과 문장
  const [picking, setPicking] = useState<BagEntry | null>(null);
  const [party, setParty] = useState<{ id: string; speciesId?: number; nameKo: string; level: number; hp: number; maxHp: number; status: string | null }[]>([]);
  // 진화의 돌: 고른 포켓몬과 그 진화 경로. 있으면 진화 장면이 아래 화면 위에 뜬다.
  const [evoMap, setEvoMap] = useState<Record<string, EvolutionOption>>({});
  const [evolving, setEvolving] = useState<{ id: string; nameKo: string; speciesId: number; option: EvolutionOption } | null>(null);
  const [pSel, setPSel] = useState(0);
  const [note, setNote] = useState<{ text: string; err: boolean } | null>(null);
  const [reload, setReload] = useState(0);
  // 비전머신: 가진 것 목록과, 가르치는 중인 비전머신(있으면 아래 화면이 파티 고르기로 바뀐다)
  const [hms, setHms] = useState<string[]>([]);
  // 기술머신 CD(1회용): 가진 것 목록(기술 이름·타입·수량)
  const [cds, setCds] = useState<CdListResponse["cds"]>([]);
  const [teaching, setTeaching] = useState<BagEntry | null>(null);
  // 알 부화: 확인 창(예/아니요)과 진행 중 표시. 같은 확인에서 다시 보내도 서버가 한 번만 처리하게 요청 번호를 들고 있는다.
  const bagInput = useInputSnapshot();
  const { setReward } = useUi();
  const [hatchAsk, setHatchAsk] = useState<{ yes: boolean } | null>(null);
  const [hatching, setHatching] = useState(false);
  const hatchReq = useRef("");
  const hatch = async () => {
    setHatchAsk(null);
    setHatching(true);
    setNote(null);
    try {
      await invoke("sync_input_now").catch(() => {}); // 방금 친 횟수까지 서버에 맞춘 뒤 부화시킨다
      const r = await invoke<EggHatchResponse>("hatch_egg", { requestId: hatchReq.current });
      hatchReq.current = "";
      setEggs(r.eggs);
      setReward({ kind: "hatched", creature: r.creature });
    } catch (e) {
      sfx("deny");
      const why: Record<string, string> = {
        not_enough_input: `입력 횟수가 모자라서 부화시킬 수 없다 (${EGG_HATCH_COST.toLocaleString()}회 필요)`,
        no_egg: "부화시킬 알이 없다",
        duel_active: "대전 중에는 부화시킬 수 없다",
        trade_active: "교환 중에는 부화시킬 수 없다",
      };
      if (String(e) === "no_egg" || String(e) === "not_enough_input") hatchReq.current = "";
      setNote({ text: why[String(e)] ?? "서버에 연결할 수 없다", err: true });
    }
    setHatching(false);
  };
  const askHatch = () => {
    if (hatching) return;
    if (bagInput && bagInput.count < EGG_HATCH_COST) {
      sfx("deny");
      setNote({ text: `입력 횟수가 모자라서 부화시킬 수 없다 (${EGG_HATCH_COST.toLocaleString()}회 필요, 지금 ${bagInput.count.toLocaleString()}회)`, err: true });
      return;
    }
    setNote(null);
    if (!hatchReq.current) hatchReq.current = crypto.randomUUID();
    setHatchAsk({ yes: true });
  };
  const useIt = async (entry: BagEntry, target: { id: string; nameKo: string; speciesId?: number }) => {
    const evo = evoMap[target.id];
    if (evo && SHOP_ITEMS.find((i) => i.id === entry.id)?.cat === "evo") {
      setEvolving({ id: target.id, nameKo: target.nameKo, speciesId: target.speciesId ?? 0, option: evo });
      return;
    }
    try {
      const r = await invoke<{ hp: number; maxHp: number; status: string | null; healed: number; cured: boolean; revived: boolean; level?: number; learnable?: number }>("use_bag_item", { item: entry.id, creatureId: target.id });
      sfx("heal");
      setParty((p) => p.map((m) => (m.id === target.id ? { ...m, hp: r.hp, status: r.status, ...(r.level ? { level: r.level } : {}) } : m)));
      setNote({ text: r.level ? `${target.nameKo}의 레벨이 ${r.level}(으)로 올랐다!` : r.revived ? `${target.nameKo}이(가) 되살아났다!` : r.healed > 0 ? `${target.nameKo}의 체력이 ${r.healed} 회복되었다!` : `${target.nameKo}의 상태이상이 나았다!`, err: false });
      setReload((n) => n + 1);
      setPicking(null);
      // 이상한사탕으로 레벨이 올랐으면 원작처럼 그 자리에서: 새 기술 배우기 → 진화 장면(Game 의 candy 흐름)
      if (r.level) window.dispatchEvent(new CustomEvent<{ id: string; nameKo: string; speciesId: number; level: number }>("kant:candy-level", { detail: { id: target.id, nameKo: target.nameKo, speciesId: target.speciesId ?? 0, level: r.level } }));
    } catch (e) {
      sfx("deny");
      const why: Record<string, string> = { full: "체력이 가득 차 있어서 쓸 수 없다", fainted: "쓰러진 포켓몬에게는 쓸 수 없다", no_effect: "써도 효과가 없을 것 같다", no_item: "그 물건이 없다", max_level: "이미 최고 레벨이라 쓸 수 없다", battle_active: "전투 중에는 쓸 수 없다", not_usable: "여기서는 쓸 수 없는 물건이다" };
      setNote({ text: why[String(e)] ?? "쓸 수 없었다", err: true });
    }
  };
  const startPick = async (entry: BagEntry) => {
    try {
      const st = await invoke<CreaturesState>("get_creatures");
      const ids = st.party ?? [];
      let rows = ids.flatMap((id) => st.creatures.filter((c) => c.id === id).map((c) => ({ id: c.id, speciesId: c.speciesId, nameKo: c.nameKo, level: c.level, hp: c.hp ?? c.stats?.hp ?? 1, maxHp: c.stats?.hp ?? 1, status: c.status ?? null })));
      if (SHOP_ITEMS.find((i) => i.id === entry.id)?.cat === "evo") {
        // 진화의 돌은 그 돌로 진화할 수 있는 포켓몬만 고를 수 있다.
        const ev = await invoke<EvolutionsResponse>("get_evolutions");
        rows = rows.filter((m) => ev.creatures[m.id]?.some((o) => o.item === entry.id && o.ready));
        if (rows.length === 0) {
          setNote({ text: "이 돌로 진화할 수 있는 포켓몬이 파티에 없다", err: true });
          return;
        }
        setEvoMap(Object.fromEntries(rows.map((m) => [m.id, ev.creatures[m.id]!.find((o) => o.item === entry.id && o.ready)!])));
      }
      setParty(rows);
      setPSel(0);
      setNote(null);
      setPicking(entry);
    } catch {
      setNote({ text: "서버에 연결할 수 없습니다", err: true });
    }
  };
  useEffect(() => {
    invoke<{ eggs: number }>("get_inventory").then((i) => setEggs(i.eggs)).catch(() => {});
    invoke<{ progress: number }>("treasure_get").then((t) => setTreasure(t.progress)).catch(() => {});
    invoke<{ items: { id: string; stack: boolean; count: number }[]; bonusKeys?: string[] }>("get_shop")
      .then((s) => {
        setCounts(Object.fromEntries(s.items.filter((i) => i.stack).map((i) => [i.id, i.count])));
        setBonusKeys(s.bonusKeys ?? []);
      })
      .catch(() => {});
  }, [version, reload]);
  useEffect(() => {
    void ownedHms().then(setHms);
    invoke<CdListResponse>("get_cds").then((r) => setCds(r.cds)).catch(() => setCds([]));
  }, [version, reload]);

  // 주머니별 물건 목록. 기술머신 주머니에는 가진 비전머신이 들어간다.
  const entries: BagEntry[] =
    pocket === "ball" || pocket === "heal" || pocket === "status" || pocket === "evo" || pocket === "tool"
      ? SHOP_ITEMS.filter((i) => i.cat === pocket && i.stack && (counts[i.id] ?? 0) > 0).map((i) => ({ id: i.id, nameKo: i.nameKo, sprite: i.id, desc: i.hint, count: counts[i.id]! }))
      : pocket === "tm"
      ? [
          ...HM_ITEMS.filter((h) => hms.includes(h.id)).map((h): BagEntry => ({ id: h.id, nameKo: h.nameKo, sprite: h.sprite, desc: h.hint, count: null })),
          ...cds.map((c): BagEntry => ({ id: c.item, nameKo: `CD ${c.nameKo}`, sprite: cdSprite(c.typeId), desc: cdDesc(c), count: c.qty, typeId: c.typeId })),
        ]
      : pocket === "key"
      ? [
          ...[...owned, ...bonusKeys.filter((k) => !owned.includes(k))].flatMap((id) => (KEY_ITEM_INFO[id] ? [{ ...KEY_ITEM_INFO[id]!, count: null }] : [])),
          ...treasureMapEntries(treasure).map((t) => ({ ...t, sprite: "dex-certificate", count: null })), // 이스터에그 ④: 찾은 단서마다 한 줄
          ...(eggs > 0 && KEY_ITEM_INFO.egg ? [{ ...KEY_ITEM_INFO.egg, count: eggs }] : []),
        ]
      : [];
  const cur = Math.min(sel[pocket] ?? 0, Math.max(0, entries.length - 1));
  const label = POCKETS.find((p) => p.key === pocket)!.label;
  const picked = entries[cur] ?? null;

  // 위 화면: 가방 그림 + 고른 물건 설명
  useEffect(() => {
    setBagView({ pocketKey: pocket, pocketLabel: label, item: picked ? { nameKo: picked.nameKo, sprite: picked.sprite, desc: picked.desc, count: picked.count ?? 1 } : null });
  }, [pocket, label, picked?.id, picked?.count, setBagView]);
  useEffect(() => () => setBagView(null), [setBagView]);

  // 좌우 = 주머니, 위아래 = 물건
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || evolving || teaching) return;
      const ak = arrowOf(e);
      if (hatching) return;
      if (hatchAsk) {
        // 부화 확인: 위아래로 예/아니요, A 로 결정, B 로 취소
        if (ak === "ArrowUp" || ak === "ArrowDown") {
          e.preventDefault();
          setHatchAsk((a) => (a ? { yes: !a.yes } : a));
        } else if (isA(e) && !e.repeat) {
          e.preventDefault();
          if (hatchAsk.yes) void hatch();
          else setHatchAsk(null);
        } else if (isB(e)) {
          e.preventDefault();
          e.stopPropagation();
          setHatchAsk(null);
        }
        return;
      }
      if (picking) {
        // 누구에게 쓸지 고르는 중: 게임 전체의 Esc(홈으로)보다 먼저 받는다
        if (ak === "ArrowUp" || ak === "ArrowDown") {
          e.preventDefault();
          setPSel((n) => Math.min(party.length - 1, Math.max(0, n + (ak === "ArrowDown" ? 1 : -1))));
        } else if (isA(e) && !e.repeat) {
          e.preventDefault();
          const t = party[pSel];
          if (t) void useIt(picking, t);
        } else if (isB(e)) {
          e.preventDefault();
          e.stopPropagation();
          setPicking(null);
        }
        return;
      }
      if (isA(e) && !e.repeat && picked && pocket === "key" && picked.id === "egg") {
        e.preventDefault();
        askHatch();
        return;
      }
      if (isA(e) && !e.repeat && picked && pocket === "tm") {
        e.preventDefault();
        setNote(null);
        setTeaching(picked);
        return;
      }
      if (isA(e) && !e.repeat && picked && (pocket === "ball" || pocket === "heal" || pocket === "status" || pocket === "evo" || pocket === "tool")) {
        e.preventDefault();
        if (pocket === "ball") setNote({ text: "볼은 전투에서 던진다", err: false });
        else if (pocket === "tool") setNote({ text: "여기서는 쓸 수 없는 물건이다", err: true });
        else void startPick(picked);
        return;
      }
      if (ak === "ArrowLeft" || ak === "ArrowRight") {
        e.preventDefault();
        setPocket((c) => {
          const i = POCKETS.findIndex((p) => p.key === c);
          return POCKETS[(i + (ak === "ArrowRight" ? 1 : -1) + POCKETS.length) % POCKETS.length]!.key;
        });
      } else if (ak === "ArrowUp" || ak === "ArrowDown") {
        e.preventDefault();
        setSel((m) => ({ ...m, [pocket]: Math.min(Math.max(0, entries.length - 1), Math.max(0, cur + (ak === "ArrowDown" ? 1 : -1))) }));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pocket, cur, entries.length, picking, party, pSel, picked?.id, evolving, evoMap, teaching, hatchAsk, hatching, bagInput?.count]);

  const col = BAG_COLOR[pocket] ?? BAG_COLOR.items!; // 색이 없는 새 주머니가 생겨도 화면이 멈추지 않게
  const curRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    curRef.current?.scrollIntoView({ block: "nearest" });
  }, [cur, pocket]);
  const turn = (d: number) => setPocket((c) => POCKETS[(POCKETS.findIndex((p) => p.key === c) + d + POCKETS.length) % POCKETS.length]!.key);
  return (
    <div className="bagbw" style={{ backgroundColor: col.bg }}>
      <div className="bagbw-main">
        <div className="bagbw-art">
          <BagArt pocket={pocket} size={144} />
        </div>
        {teaching && (
          <HmTeach
            key={teaching.id}
            item={teaching.id}
            nameKo={teaching.typeId !== undefined ? teaching.nameKo.replace(/^CD /, "") : teaching.nameKo}
            kind={teaching.typeId !== undefined ? "cd" : "hm"}
            onClose={() => (setTeaching(null), setReload((n) => n + 1))}
            onNote={setNote}
            onTaught={() => setReload((n) => n + 1)}
          />
        )}
        {!teaching && picking && (
          <ul className="bagbw-list">
            <li className="bagbw-empty">{picking.nameKo}을(를) 누구에게 쓸까요?</li>
            {party.map((m, i) => (
              <li key={m.id}>
                <button className={i === pSel ? "bagbw-row on" : "bagbw-row"} onClick={() => (setPSel(i), void useIt(picking, m))}>
                  <span className="bagbw-dot" />
                  <span className="bagbw-name">{m.nameKo} Lv.{m.level}</span>
                  <span className="bagbw-n">{m.hp}/{m.maxHp}{m.status ? ` ${m.status}` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {hatchAsk && !picking && !teaching && (
          <ul className="bagbw-list">
            <li className="bagbw-empty">알을 부화시킬까요? (입력 {EGG_HATCH_COST.toLocaleString()}회)</li>
            {([true, false] as const).map((yes) => (
              <li key={String(yes)}>
                <button className={hatchAsk.yes === yes ? "bagbw-row on" : "bagbw-row"} onClick={() => (yes ? void hatch() : setHatchAsk(null))}>
                  <span className="bagbw-dot" />
                  <span className="bagbw-name">{yes ? "예" : "아니요"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {!picking && !teaching && !hatchAsk && <ul className="bagbw-list">
          {entries.length === 0 && <li className="bagbw-empty">비어 있음</li>}
          {entries.map((it, i) => (
            <li key={it.id} ref={i === cur ? curRef : undefined}>
              <button className={i === cur ? "bagbw-row on" : "bagbw-row"} onClick={() => setSel((m) => ({ ...m, [pocket]: i }))}>
                <span className="bagbw-dot" style={it.typeId !== undefined ? { background: TYPE_COLOR[it.typeId] ?? "#999" } : undefined} />
                <span className="bagbw-name">{it.nameKo}</span>
                {it.count !== null && <span className="bagbw-n">×{it.count}</span>}
              </button>
            </li>
          ))}
        </ul>}
      </div>
      {evolving && (
        <EvolveFlow
          creature={evolving}
          option={evolving.option}
          onDone={(changed) => {
            setEvolving(null);
            if (changed) {
              setPicking(null);
              setReload((n) => n + 1);
              setNote({ text: `${evolving.nameKo}이(가) 진화했다!`, err: false });
            }
          }}
        />
      )}
      {note && <p className={note.err ? "bagbw-note err" : "bagbw-note"}>{note.text}</p>}
      <div className="bagbw-foot">
        <button onClick={() => turn(-1)} aria-label="이전 주머니">«</button>
        <span className="bagbw-pocket">{label}</span>
        <button onClick={() => turn(1)} aria-label="다음 주머니">»</button>
        <button className="bagbw-back" onClick={onBack} aria-label="돌아가기">✕</button>
      </div>
    </div>
  );
}

/** 스타팅을 고른 뒤의 아래 화면: 홈 메뉴와 하위 화면. */
export function Game({ loginId, onLogout, loggingOut }: { loginId: string; onLogout: () => void; loggingOut: boolean }) {
  const [screen, setScreen] = useState<Screen>("home");
  const [version, setVersion] = useState(0);
  const [dexReward, setDexReward] = useState(false);
  // 홈 도감 버튼의 작은 점: 받을 세대 보상이 있을 때. 홈이 보일 때(게임 데이터가 바뀌었을 때도) 도감을 다시 읽어 맞춘다.
  useEffect(() => {
    if (screen !== "home") return;
    let alive = true;
    invoke<DexResponse>("get_pokedex").then((r) => alive && setDexReward(hasClaimable(r.rewards))).catch(() => {});
    return () => {
      alive = false;
    };
  }, [screen, version]);
  const ui = useUi();
  const towns = useTowns();
  const gift = useGift();
  const conn = useConnection();
  const input = useInputSnapshot();
  const active = useActiveTime();
  const box = useBoxState();
  const stopped = conn ? conn.state !== "connected" : true;
  const remaining = useRemainingMs(box, !stopped);
  const stopReason =
    stopped || !box?.running
      ? conn && conn.state !== "connected"
        ? "서버 연결 확인 중 - 멈춤"
        : active?.status === "locked" || active?.status === "displayAsleep"
          ? "화면 잠금 - 멈춤"
          : box && !box.running
            ? "멈춤"
            : ""
      : "";
  const g: GameData = { conn, input, active, box, remaining, stopReason };
  const chat = useChat(loginId);
  // 빠른 전체 채팅: 게임 화면이 떠 있는 동안에만 보내는 함수가 등록된다(가입 전에는 Enter 가 아무 동작도 하지 않는다).
  const chatSend = chat.send;
  useEffect(() => {
    setQuickSender((raw) => chatSend(GLOBAL_TAB, raw));
    return () => setQuickSender(null);
  }, [chatSend]);
  // Enter: 어느 화면에서든(전투 포함) 전체 채팅 입력칸을 연다. 이미 글자 입력칸에 있으면 그 칸이 Enter 를 처리한다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isEnter(e) || e.repeat || e.isComposing) return;
      const o = getOverlay();
      if (!canOpenQuickChat({ joined: o.sender !== null, typing: isTyping(e.target), open: o.quickOpen })) return;
      e.preventDefault();
      setQuickOpen(true);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  // 가진 물건(러닝슈즈·자전거)을 미리 읽어 둔다: 필드에서 달리기·자전거 키를 쓸 수 있는지 정한다.
  const { setOwned, battle, setBattle, place, setPlace, interior, setInterior } = useUi();
  const battleRef = useRef(false);
  battleRef.current = !!battle;
  const placeRef = useRef(false);
  placeRef.current = !!place || !!interior;
  // 이어서 하던 야생 전투가 있으면(앱을 껐다 켠 경우) 전투 화면으로 돌아간다.
  useEffect(() => {
    invoke<{ battle: WildBattleView | null }>("wild_get")
      .then((r) => r.battle && setBattle(startSession(r.battle)))
      .catch(() => {});
  }, [setBattle]);
  useEffect(() => {
    invoke<{ items: { id: string; owned: boolean }[]; bonusKeys?: string[] }>("get_shop")
      .then((s) => setOwned([...s.items.filter((i) => i.owned).map((i) => i.id), ...(s.bonusKeys ?? [])]))
      .catch(() => {});
  }, [setOwned]);
  // 채팅 화면에서는 메뉴 단축키를 끄기 위해 현재 화면을 ref 로도 들고 있다.
  const screenRef = useRef<Screen>(screen);
  screenRef.current = screen;

  // 홈 화면일 때만 위 화면 필드의 걷기 키(방향·B·자전거 키)를 켠다.
  const [evoQueue, setEvoQueue] = useState<EvoTarget<Creature>[]>([]);
  const evoRunning = evoQueue.length > 0;
  // 이상한사탕 뒤 흐름: 기술 배우기(learn) → 진화 장면(evo) → 진화했으면 새 모습의 기술 배우기(learn2)
  const [candy, setCandy] = useState<{ id: string; nameKo: string; speciesId: number; level: number; stage: "learn" | "evo" | "learn2" } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setCandy({ ...(e as CustomEvent<{ id: string; nameKo: string; speciesId: number; level: number }>).detail, stage: "learn" });
    window.addEventListener("kant:candy-level", on);
    return () => window.removeEventListener("kant:candy-level", on);
  }, []);
  const afterCandyLearn = () => {
    const c = candy;
    if (!c) return;
    if (c.stage === "learn2") return setCandy(null);
    void Promise.all([invoke<CreaturesState>("get_creatures"), invoke<EvolutionsResponse>("get_evolutions")])
      .then(([cs, ev]) => {
        const byId = new Map(cs.creatures.map((x) => [x.id, x]));
        const party = (cs.party ?? []).map((id) => byId.get(id)).filter((x): x is Creature => !!x);
        const targets = pickEvolutionTargets([c.id], party, ev.creatures);
        if (targets.length > 0) {
          setCandy({ ...c, stage: "evo" });
          setEvoQueue(targets);
        } else setCandy(null);
      })
      .catch(() => setCandy(null));
  };
  const afterCandyEvo = () => {
    const c = candy;
    if (!c || c.stage !== "evo") return;
    void invoke<CreaturesState>("get_creatures")
      .then((cs) => {
        const now = cs.creatures.find((x) => x.id === c.id);
        // 진화했으면(종이 바뀜) 새 모습이 이 레벨에 배우는 기술도 같은 식으로
        setCandy(now && now.speciesId !== c.speciesId ? { ...c, nameKo: now.nameKo, speciesId: now.speciesId, stage: "learn2" } : null);
      })
      .catch(() => setCandy(null));
  };
  useEffect(() => {
    setFieldKeysEnabled(screen === "home" && !place && !interior && !evoRunning);
    return () => setFieldKeysEnabled(false);
  }, [screen, place, interior, evoRunning]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (screenRef.current === "chat" || battleRef.current || placeRef.current) return;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping(e.target)) return;
      if (isEsc(e)) {
        setScreen("home");
      } else if (e.key === "7") {
        e.preventDefault();
        setScreen("settings");
      } else if (e.key >= "1" && e.key <= String(MENU.length)) {
        // 채팅처럼 입력칸이 바로 포커스되는 화면으로 가도 이 키 글자가 입력칸에 들어가지 않게 한다.
        e.preventDefault();
        setScreen(MENU[Number(e.key) - 1]!.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 상자를 열어 결과가 나오면 파티·가방 화면이 다시 읽도록 한다.
  useEffect(() => {
    if (ui.reward) setVersion((v) => v + 1);
  }, [ui.reward]);

  // 플레이어 대전이 끝나면 HP·PP·상태가 바뀌어 있으니 파티·가방 화면이 다시 읽도록 한다.
  useEffect(() => {
    const onOver = () => setVersion((v) => v + 1);
    window.addEventListener("kant:duel-over", onOver);
    window.addEventListener("kant:trade-over", onOver); // 교환이 끝나면 파티·박스가 바뀌었으니 다시 읽는다
    return () => {
      window.removeEventListener("kant:duel-over", onOver);
      window.removeEventListener("kant:trade-over", onOver);
    };
  }, []);

  // 전투에서 레벨이 오른 포켓몬이 레벨 진화를 할 수 있으면 필드로 돌아가기 전에 진화 장면을 차례로 보여 준다.
  useEffect(() => {
    const onUps = (e: Event) => {
      const ids = (e as CustomEvent<string[]>).detail ?? [];
      void Promise.all([invoke<CreaturesState>("get_creatures"), invoke<EvolutionsResponse>("get_evolutions")])
        .then(([cs, ev]) => {
          const byId = new Map(cs.creatures.map((c) => [c.id, c]));
          const party = (cs.party ?? []).map((id) => byId.get(id)).filter((c): c is Creature => !!c);
          const targets = pickEvolutionTargets(ids, party, ev.creatures);
          if (targets.length > 0) setEvoQueue(targets);
        })
        .catch(() => {});
    };
    window.addEventListener("kant:battle-levelups", onUps);
    return () => window.removeEventListener("kant:battle-levelups", onUps);
  }, []);

  const home = () => setScreen("home");
  if (battle) return <BattleScreen />;
  if (evoRunning) return <PostBattleEvo queue={evoQueue} onDone={() => { setEvoQueue([]); setVersion((v) => v + 1); afterCandyEvo(); }} />;
  if (candy && (candy.stage === "learn" || candy.stage === "learn2")) return <LearnFlow key={candy.stage} creature={candy} level={candy.level} onDone={() => { setVersion((v) => v + 1); afterCandyLearn(); }} />;
  if (!place && interior) return <InteriorHint name={interior.name} />;
  if (place) return <PlaceScreen place={place} balance={input ? input.count : null} onClose={() => {
    setPlace(null);
    // 전당 장면이 끝나면 포켓몬리그 로비 문 앞으로(원작처럼 처음 자리로 보내되 우리는 로비)
    if (place.kind === "hallOfFame" && interior) setInterior({ ...interior, kind: "leagueLobby", name: "포켓몬리그 로비", arrive: { x: 10, y: 3 } });
  }} />;
  switch (screen) {
    case "box":
      return <BoxScreen version={version} onBack={home} />;
    case "towns":
      return <TownMapScreen onBack={home} />;
    case "gift":
      return <GiftScreen gift={gift} onBack={home} onClaimed={() => setVersion((v) => v + 1)} />;
    case "creatures":
      return <CreaturesScreen version={version} onBack={home} />;
    case "bag":
      return <BagScreen version={version} onBack={home} />;
    case "dex":
      return <DexScreen version={version} onBack={home} />;
    case "chat":
      return <ChatScreen chat={chat} me={loginId} onBack={home} />;
    case "settings":
      return <SettingsScreen conn={conn} input={input} loginId={loginId} onLogout={onLogout} loggingOut={loggingOut} onBack={home} />;
    default:
      return <Home g={g} onGo={setScreen} chatUnread={dmUnread(chat.state)} dexReward={dexReward} giftReady={gift.state?.status === "available"} />;
  }
}
