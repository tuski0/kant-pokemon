import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { App } from "./App";
import { type BoxReward, type Creature, ItemImage, Sprite, useServerUrl } from "./hooks";
import { withObjectParticle } from "./josa";
import { SummaryView } from "./Summary";
import { ChatLog } from "./ChatScreen";
import { FieldView } from "./FieldView";
import { OnboardTop } from "./Onboarding";
import { type BoxView, type InteriorState, type BagView, type BattleSession, type Place, type ChatView, type OnboardScene, UiContext } from "./ui";
import { BattleTop } from "./BattleScreen";
import { BagTop } from "./BagTop";
import { InteriorView } from "./InteriorView";
import { Toast } from "./Toast";
import { BoxPartyTop } from "./BoxPartyTop";
import { type WorldFocus, WorldMapView } from "./WorldMap";
import "./frame.css";

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

/** 위 화면의 상자 결과 장면: 스프라이트 + 대화창. 클릭·Enter·z 로 닫는다. */
function ResultScene({ reward, onClose }: { reward: BoxReward; onClose: () => void }) {
  const url = useServerUrl();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (e.key === "Enter" || e.key === "z" || e.key === "Z") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const c = reward.kind === "creature" ? reward.creature : null;
  return (
    <div className="result">
      <div className="result-art">
        {c ? <Sprite url={url} speciesId={c.speciesId} size={128} /> : <ItemImage url={url} name="egg" size={96} />}
      </div>
      <button className="dialog" onClick={onClose}>
        {c ? (
          <>
            <div>{withObjectParticle(c.nameKo)} 얻었다!</div>
            <div className="dialog-sub">
              Lv.{c.level} · {c.nature.nameKo} · {c.ability.nameKo}
              {c.ability.hidden ? " (숨겨진 특성)" : ""}
            </div>
          </>
        ) : (
          <div>전설·환상 포켓몬의 알을 얻었다!</div>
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
  const [interior, setInterior] = useState<InteriorState | null>(null);
  const [trainer, setTrainer] = useState<string | null>(null);
  const [owned, setOwned] = useState<string[]>([]);
  const [battle, setBattle] = useState<BattleSession | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [scene, setScene] = useState<OnboardScene | null>(null);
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
    <UiContext.Provider value={{ townName, setTownName, reward, setReward, summary, setSummary, summaryPage, setSummaryPage, worldFocus, setWorldFocus, chatView, setChatView, bagView, setBagView, boxView, setBoxView, trainer, setTrainer, scene, setScene, owned, setOwned, battle, setBattle, place, setPlace, interior, setInterior }}>
      <div className="frame">
        <div className="titlebar" data-tauri-drag-region>
          <span className="title">KANT Poké</span>
          <button aria-label="게임 창 숨기기" onClick={() => invoke("hide_main").catch(() => {})}>
            –
          </button>
        </div>
        <div className={reward || scene ? "screen screen-top screen-result" : "screen screen-top"}>
          <FieldView visible={!reward && !scene && !summary && !chatView && !bagView && !boxView && !worldFocus && !battle && !interior} fallbackLabel={townName} />
          <InteriorView visible={!!interior && !reward && !scene && !summary && !chatView && !bagView && !boxView && !worldFocus && !battle} />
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
            <ChatLog title={chatView.title} messages={chatView.messages} />
          ) : bagView ? (
            <BagTop view={bagView} />
          ) : worldFocus ? (
            <WorldMapView focus={worldFocus} />
          ) : null}
        </div>
        <Toast />
        <div className="hinge" />
        <div className="screen screen-bottom">
          <App />
        </div>
      </div>
    </UiContext.Provider>
  );
}
