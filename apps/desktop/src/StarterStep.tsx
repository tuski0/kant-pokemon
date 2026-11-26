import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { type Candidate, type StarterState, useServerUrl } from "./hooks";
import { MAX_STARTER_REROLLS } from "@kant/shared";
import { useUi } from "./ui";
import { aLabel, arrowOf, bLabel, dirLabel, isA, isB, useControls } from "./keymap";

const ERRORS: Record<string, string> = {
  no_rerolls_left: "더 이상 다시 뽑을 수 없습니다",
  already_chosen: "이미 스타팅을 골랐습니다",
  gamedata_missing: "서버에 게임 데이터가 없습니다. 운영자에게 알려 주세요",
  trainer_required: "먼저 주인공을 골라야 합니다",
  name_required: "이름을 먼저 정해야 합니다",
  not_in_offer: "후보에 없는 포켓몬입니다. 화면을 새로 고칩니다",
  no_gift: "받을 선물이 없습니다",
};

const PICK_LINE = "마음에 드는 볼을 하나 골라 보렴. 첫 친구는 신중하게 정하는 게 좋단다.";
const GIFT_PICK_LINE = "연두 지역이 열린 기념이란다. 마음에 드는 볼을 하나 골라 보렴. 선물은 한 번만 받을 수 있단다.";

/** 포커스 칸 이동: 볼 3개(0~2) + 다시 뽑기 버튼(3). */
export function moveStarterFocus(sel: number, key: string, hasReroll = MAX_STARTER_REROLLS > 0): number {
  if (key === "ArrowLeft") return sel === 3 ? 2 : Math.max(0, sel - 1);
  if (key === "ArrowRight") return sel === 3 ? 3 : Math.min(2, sel + 1);
  if (key === "ArrowDown") return hasReroll ? 3 : sel;
  if (key === "ArrowUp") return sel === 3 ? 1 : sel;
  return sel;
}

type Phase = "pick" | "confirm" | "saving" | "done";

/**
 * 스타팅 고르기: 아래 화면에 몬스터볼 3개. 볼을 열면 위 화면에 포켓몬이 튀어나온다.
 * gift 를 주면 2세대 열기 선물 화면이 된다(이미 가입한 계정이 한 번 받는다): choose_gift 를 부르고, B 로 나중에 돌아갈 수 있고, 받은 뒤 결과 문장을 보인다.
 */
export function StarterStep({ state, onChange, gift }: { state: Extract<StarterState, { status: "choosing" }>; onChange: () => void; gift?: { onBack: () => void } }) {
  const url = useServerUrl();
  useControls();
  const { setScene } = useUi();
  const [sel, setSel] = useState(0);
  const [phase, setPhase] = useState<Phase>("pick");
  const [yes, setYes] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<Candidate | null>(null);
  const [received, setReceived] = useState<string | null>(null);

  useEffect(() => {
    if (phase === "pick" || !opened) {
      setScene({ art: null, artKey: "starter-pick", anim: "fade", text: gift ? GIFT_PICK_LINE : PICK_LINE });
      return;
    }
    if (phase === "done") {
      setScene({ art: `/sprites/${opened.speciesId}.png`, artKey: `starter-${opened.speciesId}`, anim: "fade", caption: opened.nameKo, text: `${received ?? opened.nameKo}을(를) 선물로 받았다!` });
      return;
    }
    setScene({
      art: `/sprites/${opened.speciesId}.png`,
      artKey: `starter-${opened.speciesId}`,
      anim: "fade",
      caption: `${opened.nameKo} · ${opened.types.map((t) => t.nameKo).join("/")}`,
      text: gift ? "이 포켓몬을 받을까요? 선물은 한 번만 받을 수 있습니다" : "이 포켓몬으로 할까요? 나중에 바꿀 수 없습니다",
    });
  }, [phase, opened, received, gift, setScene]);
  useEffect(() => () => setScene(null), [setScene]);

  const fail = (e: unknown) => {
    const code = String(e);
    setError(ERRORS[code] ?? "서버에 연결할 수 없습니다");
    if (code === "already_chosen" || code === "not_in_offer") onChange();
  };
  const open = (i: number) => {
    const c = state.candidates[i];
    if (!c) return;
    setError(null);
    setOpened(c);
    setYes(true);
    setPhase("confirm");
  };
  const choose = async () => {
    if (!opened) return;
    setPhase("saving");
    try {
      const r = await invoke<{ creature?: { nameKo?: string } } | undefined>(gift ? "choose_gift" : "choose_starter", { speciesId: opened.speciesId });
      if (gift) {
        setReceived(r?.creature?.nameKo ?? opened.nameKo);
        setPhase("done");
        return;
      }
      onChange();
    } catch (e) {
      fail(e);
      setPhase("pick");
    }
  };
  const reroll = async () => {
    if (state.rerollsLeft <= 0) return;
    setError(null);
    try {
      await invoke("reroll_starter");
      setSel(0);
      onChange();
    } catch (e) {
      fail(e);
    }
  };
  const finish = () => {
    onChange();
    gift?.onBack();
  };
  const act = useRef({ open, choose, reroll, finish });
  act.current = { open, choose, reroll, finish };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (phase === "pick") {
        const ak = arrowOf(e);
        if (ak) {
          e.preventDefault();
          setSel((s) => moveStarterFocus(s, ak));
        } else if (isA(e) && !e.repeat) {
          e.preventDefault();
          if (sel === 3) void act.current.reroll();
          else act.current.open(sel);
        } else if (isB(e) && gift) {
          e.preventDefault();
          gift.onBack();
        }
      } else if (phase === "done") {
        if ((isA(e) || isB(e)) && !e.repeat) {
          e.preventDefault();
          act.current.finish();
        }
      } else if (phase === "confirm") {
        if (arrowOf(e)) {
          e.preventDefault();
          setYes((y) => !y);
        } else if (isA(e) && !e.repeat) {
          e.preventDefault();
          if (yes) void act.current.choose();
          else setPhase("pick");
        } else if (isB(e)) setPhase("pick");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, sel, yes, gift]);

  return (
    <section className="starter">
      <div className="starter-balls">
        {state.candidates.map((c, i) => (
          <button
            key={c.speciesId}
            className={`starter-ball${i === sel && phase === "pick" ? " on" : ""}${opened?.speciesId === c.speciesId && phase !== "pick" ? " opened" : ""}`}
            disabled={phase === "saving"}
            onClick={() => {
              setSel(i);
              if (phase === "pick") open(i);
            }}
            aria-label={`몬스터볼 ${i + 1}`}
          >
            <img src={`${url}/sprites/items/poke-ball.png`} width={72} height={72} alt="" style={{ imageRendering: "pixelated", display: "block" }} />
          </button>
        ))}
      </div>
      {phase === "pick" && (
        <>
          {MAX_STARTER_REROLLS > 0 && (
            <button className={`starter-reroll${sel === 3 ? " on" : ""}`} disabled={state.rerollsLeft <= 0} onClick={() => void reroll()}>
              {sel === 3 ? "▶ " : ""}다시 뽑기 (남은 {state.rerollsLeft})
            </button>
          )}
          <p className="onboard-hint">{dirLabel()}로 고르고 {aLabel()}{gift ? " · 나중에: " + bLabel() : ""}</p>
        </>
      )}
      {(phase === "confirm" || phase === "saving") && (
        <div className="onboard-yn">
          <button className={yes ? "on" : ""} disabled={phase === "saving"} onClick={() => void choose()}>
            {yes ? "▶ " : "　"}예
          </button>
          <button className={!yes ? "on" : ""} disabled={phase === "saving"} onClick={() => setPhase("pick")}>
            {!yes ? "▶ " : "　"}아니요
          </button>
        </div>
      )}
      {phase === "done" && (
        <div className="onboard-yn">
          <button className="on" onClick={finish}>▶ 확인</button>
        </div>
      )}
      {error && <p style={{ color: "#b3261e", textAlign: "center", fontSize: 12, margin: "4px 0" }}>{error}</p>}
    </section>
  );
}
