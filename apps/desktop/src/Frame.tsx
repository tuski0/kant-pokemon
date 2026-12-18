import { useEffect, useState } from "react";
import { isA } from "./keymap";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { App } from "./App";
import { type BoxReward, type Creature, ItemImage, Sprite, useServerUrl } from "./hooks";
import { withObjectParticle, withSubjectParticle } from "./josa";
import { ShinyMark } from "./shiny";
import { SummaryView } from "./Summary";
import { ChatLog } from "./ChatScreen";
import { QuickChatInput, RecentChatLines } from "./QuickChat";
import { FieldView } from "./FieldView";
import { OnboardTop } from "./Onboarding";
import { type BoxView, type BoxTabsView, type DexView, type InteriorState, type BagView, type BattleSession, type Place, type ChatView, type OnboardScene, UiContext } from "./ui";
import { BattleTop, TYPE_COLOR, TYPE_KO } from "./BattleScreen";
import { BagTop } from "./BagTop";
import { DexTop } from "./DexTop";
import { InteriorView } from "./InteriorView";
import { Toast } from "./Toast";
import { DuelBottom, DuelTop } from "./DuelOverlay";
import { initDuel, useDuel } from "./duelState";
import { TradeBottom, TradeTop } from "./TradeOverlay";
import { initTrade, useTrade } from "./tradeState";
import { UpdateBottom, UpdateTop } from "./UpdateOverlay";
import { startUpdateChecks } from "./updateNotice";
import { BoxPartyTop } from "./BoxPartyTop";
import { type WorldFocus, WorldMapView } from "./WorldMap";
import "./frame.css";
import "./gamewin.css";

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

/** 부화 결과: 알이 잠깐 흔들린 뒤 태어난 포켓몬이 나온다. */
const HATCH_SHAKE_MS = 1300;

/** 위 화면의 상자 결과 장면: 스프라이트 + 대화창. 클릭·A 키로 닫는다. 부화 결과는 알이 흔들린 뒤에 나온다. */
function ResultScene({ reward, onClose }: { reward: BoxReward; onClose: () => void }) {
  const url = useServerUrl();
  const hatched = reward.kind === "hatched";
  const [shaking, setShaking] = useState(hatched);
  useEffect(() => {
    if (!hatched) return;
    setShaking(true);
    const t = setTimeout(() => setShaking(false), HATCH_SHAKE_MS);
    return () => clearTimeout(t);
  }, [hatched, reward]);
  const close = () => {
    if (!shaking) onClose();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (isA(e)) {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const c = reward.kind === "creature" || reward.kind === "hatched" ? reward.creature : null;
  return (
    <div className="result">
      <div className="result-art">
        {c && !shaking ? <Sprite url={url} speciesId={c.speciesId} size={128} shiny={c.shiny} form={c.form} /> : <span className={shaking ? "egg-shake" : undefined}><ItemImage url={url} name="egg" size={96} /></span>}
      </div>
      <button className="dialog" onClick={close}>
        {shaking ? (
          <div>알이 흔들리고 있다…</div>
        ) : reward.kind === "hatched" ? (
          <>
            <div>알에서 {withSubjectParticle(reward.creature.nameKo)} 태어났다!{reward.creature.shiny ? <ShinyMark shiny /> : null}</div>
            <div className="dialog-sub">
              Lv.{reward.creature.level} · {reward.creature.nature.nameKo} · {reward.creature.ability.nameKo}
              {reward.creature.ability.hidden ? " (숨겨진 특성)" : ""}
            </div>
          </>
        ) : c ? (
          <>
            <div>{withObjectParticle(c.nameKo)} 얻었다!{c.shiny ? <ShinyMark shiny /> : null}</div>
            <div className="dialog-sub">
              Lv.{c.level} · {c.nature.nameKo} · {c.ability.nameKo}
              {c.ability.hidden ? " (숨겨진 특성)" : ""}
            </div>
          </>
        ) : (
          <div>전설·환상 포켓몬의 알을 얻었다!</div>
        )}
        {!shaking && reward.cd && (
          <div className="dialog-sub" data-testid="box-cd">
            기술머신 CD 「{reward.cd.nameKo}」<span style={{ color: TYPE_COLOR[reward.cd.typeId] ?? "#999" }}>({TYPE_KO[reward.cd.typeId] ?? "?"})</span>도 얻었다!
          </div>
        )}
      </button>
    </div>
  );
}

/** DS형 게임 창 틀: 제목 줄 24 + 위 화면(보기) + 경첩 12 + 아래 화면(메뉴·조작, App). */
export function Frame() {
  const [townName, setTownName] = useState("");
  const [reward, setReward] = useState<BoxReward | null>(null);
  const [summary, setSummary] = useState<Creature | null>(null);
  const [summaryPage, setSummaryPage] = useState(0);
  const [worldFocus, setWorldFocus] = useState<WorldFocus | null>(null);
  const [chatView, setChatView] = useState<ChatView | null>(null);
  const [bagView, setBagView] = useState<BagView | null>(null);
  const [boxView, setBoxView] = useState<BoxView | null>(null);
  const [boxTabs, setBoxTabs] = useState<BoxTabsView | null>(null);
  const [dexView, setDexView] = useState<DexView | null>(null);
  const [interior, setInterior] = useState<InteriorState | null>(null);
  const [trainer, setTrainer] = useState<string | null>(null);
  const [owned, setOwned] = useState<string[]>([]);
  const [battle, setBattle] = useState<BattleSession | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [scene, setScene] = useState<OnboardScene | null>(null);
  // 플레이어 대전 중이면 필드를 숨기고 걷기를 막는다. 대전 전투 화면은 위 화면 분기(DuelTop)와 아래 화면(DuelBottom)에 붙인다.
  const duelState = useDuel();
  const inDuel = duelState.duel !== null;
  useEffect(() => initDuel(), []);
  // 플레이어 교환 중이면 필드를 숨기고 걷기를 막는다(위 화면 TradeTop, 아래 화면 TradeBottom).
  const tradeState = useTrade();
  const inTrade = tradeState.trade !== null || tradeState.end !== null;
  useEffect(() => initTrade(), []);
  // 새 버전 자동 확인(켤 때·30분마다). 알림 창은 전투·대전·교환(신청 창 포함) 중에는 미뤄 둔다.
  useEffect(() => startUpdateChecks(), []);
  const updateBlocked = !!battle || inDuel || inTrade || duelState.ui.kind !== "none" || tradeState.ui.kind !== "none";
  // 대표 옆 몬스터볼에서 상자를 열면 Rust 가 게임 창을 보이고 결과를 보내 준다.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    listen<BoxReward>("box-opened", (e) => setReward(e.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  return (
    <UiContext.Provider value={{ townName, setTownName, reward, setReward, summary, setSummary, summaryPage, setSummaryPage, worldFocus, setWorldFocus, chatView, setChatView, bagView, setBagView, dexView, setDexView, boxView, setBoxView, boxTabs, setBoxTabs, trainer, setTrainer, scene, setScene, owned, setOwned, battle, setBattle, place, setPlace, interior, setInterior }}>
      <div className="frame">
        <div className="titlebar" data-tauri-drag-region>
          <span className="title">KANT Poké</span>
          <button aria-label="게임 창 숨기기" onClick={() => invoke("hide_main").catch(() => {})}>
            –
          </button>
        </div>
        <div className={reward || scene ? "screen screen-top screen-result" : "screen screen-top"}>
          <FieldView visible={!reward && !scene && !summary && !chatView && !bagView && !dexView && !boxView && !worldFocus && !battle && !interior && !inDuel && !inTrade} fallbackLabel={townName} />
          <InteriorView visible={!!interior && !reward && !scene && !summary && !chatView && !bagView && !dexView && !boxView && !worldFocus && !battle && !inDuel && !inTrade} />
          {battle ? (
            <BattleTop session={battle} />
          ) : scene ? (
            <OnboardTop />
          ) : reward ? (
            <ResultScene reward={reward} onClose={() => setReward(null)} />
          ) : boxView ? (
            <BoxPartyTop view={boxView} />
          ) : summary ? (
            <SummaryView creature={summary} page={summaryPage} onPage={setSummaryPage} />
          ) : chatView ? (
            <ChatLog title={chatView.title} messages={chatView.messages} me={chatView.me} dm={chatView.dm} />
          ) : bagView ? (
            <BagTop view={bagView} />
          ) : dexView ? (
            <DexTop view={dexView} />
          ) : worldFocus ? (
            <WorldMapView focus={worldFocus} />
          ) : null}
          {boxTabs && !boxView && (
            <div className="boxtabs" role="tablist" aria-label="박스 세대 탭">
              <span className="boxtabs-key">Tab</span>
              {boxTabs.tabs.map((t) => (
                <button key={t.id} role="tab" aria-label={t.label} aria-selected={t.id === boxTabs.current} className={t.id === boxTabs.current ? "dexbw-tab on" : "dexbw-tab"} onClick={() => boxTabs.onPick(t.id)}>
                  {t.short}
                </button>
              ))}
            </div>
          )}
          {!chatView && <RecentChatLines />}
          <QuickChatInput />
          <DuelTop />
          <TradeTop />
          <UpdateTop blocked={updateBlocked} />
        </div>
        <Toast />
        <div className="hinge" />
        <div className="screen screen-bottom">
          <App />
          <DuelBottom />
          <TradeBottom />
          <UpdateBottom blocked={updateBlocked} />
        </div>
      </div>
    </UiContext.Provider>
  );
}
