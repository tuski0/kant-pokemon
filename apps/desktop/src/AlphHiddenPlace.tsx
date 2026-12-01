// 알프 퍼즐 방 벽 글씨 판 앞의 질문(아래 화면): "동굴탈출로프를 사용할까?" / "플래시를 사용할까?" → 예면 서버에 숨은 방을 열어 달라고 한다.
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { AlphHiddenOpenResponse, AlphPuzzleId } from "@kant/shared";
import { hiddenAskText, hiddenErrorText, hiddenOpenedText } from "./alphHidden";
import { aLabel, arrowOf, isA, isB, useControls } from "./keymap";
import { sfx } from "./sound";
import { isTyping } from "./typing";
import { useUi } from "./ui";

export function AlphHiddenPlace({ puzzle, onClose }: { puzzle: AlphPuzzleId; onClose: () => void }) {
  useControls();
  const { setScene } = useUi();
  const [phase, setPhase] = useState<"ask" | "working" | "done">("ask");
  const [yes, setYes] = useState(true);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const busy = useRef(false);

  useEffect(() => {
    if (phase !== "ask") return;
    setScene({ art: null, artKey: "alph-hidden-ask", anim: "fade", text: hiddenAskText(puzzle) });
  }, [phase, puzzle, setScene]);
  useEffect(() => () => setScene(null), [setScene]);

  const say = (text: string) => {
    setPhase("done");
    setScene({ art: null, artKey: `alph-hidden-${Date.now()}`, anim: "fade", text, onAdvance: () => closeRef.current() });
  };

  const open = () => {
    if (busy.current) return;
    busy.current = true;
    setPhase("working");
    invoke<AlphHiddenOpenResponse>("alph_hidden_open", { puzzle })
      .then((r) => {
        sfx("hit");
        say(hiddenOpenedText(r));
      })
      .catch((e) => {
        sfx("deny");
        say(hiddenErrorText(e));
      });
  };
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || phase !== "ask") return;
      if (arrowOf(e)) {
        e.preventDefault();
        setYes((y) => !y);
      } else if (isA(e) && !e.repeat) {
        e.preventDefault();
        if (yes) openRef.current();
        else closeRef.current();
      } else if (isB(e)) {
        e.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [phase, yes]);

  return (
    <section className="center">
      {phase === "ask" && (
        <div className="onboard-yn">
          <button className={yes ? "on" : ""} onClick={() => openRef.current()}>
            {yes ? "▶ " : "　"}예
          </button>
          <button className={!yes ? "on" : ""} onClick={() => closeRef.current()}>
            {!yes ? "▶ " : "　"}아니요
          </button>
        </div>
      )}
      {phase === "done" && <p className="onboard-hint">{aLabel()} 로 계속</p>}
    </section>
  );
}
