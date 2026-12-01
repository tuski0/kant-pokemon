import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ShopScreen } from "./ShopScreen";
import { AlphPuzzlePlace } from "./AlphPuzzleScreen";
import { AlphHiddenPlace } from "./AlphHiddenPlace";
import { sfx } from "./sound";
import { aLabel, arrowOf, isA, isB, useControls } from "./keymap";
import { type Place, useUi } from "./ui";
import { isTyping } from "./typing";

type Phase = "ask" | "healing" | "done" | "bye";

/** 포켓몬센터: 파티를 무료로 회복한다. 위 화면은 대화, 아래 화면은 예/아니요와 회복 연출. */
function CenterScreen({ onClose, healed }: { onClose: () => void; healed?: boolean }) {
  useControls();
  const { setScene } = useUi();
  const [phase, setPhase] = useState<Phase>(healed ? "done" : "ask");
  const [yes, setYes] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const text =
      phase === "ask" ? "포켓몬센터에 어서 오세요! 포켓몬들을 회복시켜 드릴까요?" : phase === "healing" ? "그럼 포켓몬들을 맡아 두겠습니다..." : phase === "done" && healed ? "정신을 차려 보니 포켓몬센터였다. 포켓몬들이 모두 건강해졌습니다! 또 힘내세요!" : phase === "done" ? "기다리셨습니다! 포켓몬들이 모두 건강해졌습니다. 또 오세요!" : "그럼 또 오세요!";
    setScene({
      art: null,
      artKey: "center",
      anim: "fade",
      text,
      onAdvance: phase === "done" || phase === "bye" ? () => closeRef.current() : undefined,
    });
  }, [phase, setScene]);
  useEffect(() => () => setScene(null), [setScene]);

  const heal = async () => {
    setPhase("healing");
    setError(null);
    sfx("heal");
    try {
      await Promise.all([invoke("center_heal"), new Promise((r) => setTimeout(r, 2200))]);
      sfx("levelUp");
      setPhase("done");
    } catch {
      setError("서버에 연결할 수 없습니다");
      setPhase("ask");
    }
  };
  const healRef = useRef(heal);
  healRef.current = heal;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || phase !== "ask") return;
      if (arrowOf(e)) {
        e.preventDefault();
        setYes((y) => !y);
      } else if (isA(e) && !e.repeat) {
        e.preventDefault();
        if (yes) void healRef.current();
        else setPhase("bye");
      } else if (isB(e)) {
        e.preventDefault();
        setPhase("bye");
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [phase, yes]);

  return (
    <section className="center">
      {phase === "ask" && (
        <div className="onboard-yn">
          <button className={yes ? "on" : ""} onClick={() => void heal()}>
            {yes ? "▶ " : "　"}예
          </button>
          <button className={!yes ? "on" : ""} onClick={() => setPhase("bye")}>
            {!yes ? "▶ " : "　"}아니요
          </button>
        </div>
      )}
      {phase === "healing" && <div className="center-balls" aria-label="회복 중">{"●".repeat(6).split("").map((c, i) => <span key={i} style={{ animationDelay: `${i * 0.15}s` }}>{c}</span>)}</div>}
      {(phase === "done" || phase === "bye") && <p className="onboard-hint">{aLabel()} 로 나가기</p>}
      {error && <p style={{ color: "#b3261e", textAlign: "center", fontSize: 12 }}>{error}</p>}
    </section>
  );
}

/** 아직 들어갈 수 없는 건물 */
function LockedScreen({ name, onClose }: { name: string; onClose: () => void }) {
  useControls();
  const { setScene } = useUi();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    setScene({ art: null, artKey: "locked", anim: "fade", text: `${name}에는 아직 들어갈 수 없습니다. (업데이트로 열릴 예정입니다)`, onAdvance: () => closeRef.current() });
    return () => setScene(null);
  }, [name, setScene]);
  return <p className="onboard-hint">{aLabel()} 로 닫기</p>;
}

export function PlaceScreen({ place, balance, onClose }: { place: Place; balance: number | null; onClose: () => void }) {
  if (place.kind === "center") return <CenterScreen onClose={onClose} healed={place.healed} />;
  if (place.kind === "shop") return <ShopScreen balance={balance} onBack={onClose} />;
  if (place.kind === "alphPuzzle") return <AlphPuzzlePlace puzzle={place.puzzle ?? "kabuto"} onClose={onClose} />;
  if (place.kind === "alphHidden") return <AlphHiddenPlace puzzle={place.puzzle ?? "kabuto"} onClose={onClose} />;
  return <LockedScreen name={place.name} onClose={onClose} />;
}
