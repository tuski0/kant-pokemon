import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { type Candidate, type StarterState, useServerUrl } from "./hooks";
import { MAX_STARTER_REROLLS } from "@kant/shared";
import { useUi } from "./ui";

const ERRORS: Record<string, string> = {
  no_rerolls_left: "더 이상 다시 뽑을 수 없습니다",
  already_chosen: "이미 스타팅을 골랐습니다",
  gamedata_missing: "서버에 게임 데이터가 없습니다. 운영자에게 알려 주세요",
  trainer_required: "먼저 주인공을 골라야 합니다",
  name_required: "이름을 먼저 정해야 합니다",
  not_in_offer: "후보에 없는 포켓몬입니다. 화면을 새로 고칩니다",
};

const PICK_LINE = "마음에 드는 볼을 하나 골라 보렴. 첫 친구는 신중하게 정하는 게 좋단다.";
const isAccept = (e: KeyboardEvent) => e.key === "Enter" || e.key === "z" || e.key === "Z";

/** 포커스 칸 이동: 볼 3개(0~2) + 다시 뽑기 버튼(3). */
export function moveStarterFocus(sel: number, key: string, hasReroll = MAX_STARTER_REROLLS > 0): number {
  if (key === "ArrowLeft") return sel === 3 ? 2 : Math.max(0, sel - 1);
  if (key === "ArrowRight") return sel === 3 ? 3 : Math.min(2, sel + 1);
  if (key === "ArrowDown") return hasReroll ? 3 : sel;
  if (key === "ArrowUp") return sel === 3 ? 1 : sel;
  return sel;
}

type Phase = "pick" | "confirm" | "saving";

/** 스타팅 고르기: 아래 화면에 몬스터볼 3개. 볼을 열면 위 화면에 포켓몬이 튀어나온다. */
export function StarterStep({ state, onChange }: { state: Extract<StarterState, { status: "choosing" }>; onChange: () => void }) {
  const url = useServerUrl();
  const { setScene } = useUi();
  const [sel, setSel] = useState(0);
  const [phase, setPhase] = useState<Phase>("pick");
  const [yes, setYes] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<Candidate | null>(null);

  useEffect(() => {
    if (phase === "pick" || !opened) {
      setScene({ art: null, artKey: "starter-pick", anim: "fade", text: PICK_LINE });
      return;
    }
    setScene({
      art: `/sprites/${opened.speciesId}.png`,
      artKey: `starter-${opened.speciesId}`,
      anim: "fade",
      caption: `${opened.nameKo} · ${opened.types.map((t) => t.nameKo).join("/")}`,
      text: "이 포켓몬으로 할까요? 나중에 바꿀 수 없습니다",
    });
  }, [phase, opened, setScene]);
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
      await invoke("choose_starter", { speciesId: opened.speciesId });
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
  const act = useRef({ open, choose, reroll });
  act.current = { open, choose, reroll };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (phase === "pick") {
        if (e.key.startsWith("Arrow")) {
          e.preventDefault();
          setSel((s) => moveStarterFocus(s, e.key));
        } else if (isAccept(e) && !e.repeat) {
          e.preventDefault();
          if (sel === 3) void act.current.reroll();
          else act.current.open(sel);
        }
      } else if (phase === "confirm") {
        if (e.key.startsWith("Arrow")) {
          e.preventDefault();
          setYes((y) => !y);
        } else if (isAccept(e) && !e.repeat) {
          e.preventDefault();
          if (yes) void act.current.choose();
          else setPhase("pick");
        } else if (e.key === "Escape" || e.key === "x" || e.key === "X") setPhase("pick");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, sel, yes]);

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
          <p className="onboard-hint">화살표로 고르고 Enter 또는 z</p>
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
      {error && <p style={{ color: "#b3261e", textAlign: "center", fontSize: 12, margin: "4px 0" }}>{error}</p>}
    </section>
  );
}
