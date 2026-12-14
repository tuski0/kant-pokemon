import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PLAZA, type GymTrainersResponse } from "@kant/shared";
import { ShopScreen } from "./ShopScreen";
import { AlphPuzzlePlace } from "./AlphPuzzleScreen";
import { AlphHiddenPlace } from "./AlphHiddenPlace";
import { HallBoardPlace, HallOfFamePlace } from "./HallScreen";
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
function LockedScreen({ place, onClose }: { place: Place; onClose: () => void }) {
  useControls();
  const { setScene } = useUi();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    let live = true;
    const show = (text: string) => {
      if (live) setScene({ art: null, artKey: "locked", anim: "fade", text, onAdvance: () => closeRef.current() });
    };
    if (place.kind === "championRoad") {
      const rule = (required: number) => `챔피언로드에 들어가려면 뱃지가 ${required}개 이상 필요합니다.`;
      show("보유한 뱃지를 확인하고 있습니다.");
      invoke<GymTrainersResponse>("trainers_get")
        .then(({ badges, championRoadBadges: required = PLAZA.championRoadBadges }) => {
          const count = badges.length;
          show(count < required
            ? `${rule(required)} 현재 ${count}개를 모았습니다. ${required - count}개 남았습니다.`
            : `뱃지 조건을 충족했습니다. 챔피언로드로 들어갈 수 있습니다.`);
        })
        .catch(() => show(`${rule(PLAZA.championRoadBadges)} 지금은 보유한 뱃지를 확인할 수 없습니다.`));
    } else {
      show(`${place.name}에는 아직 들어갈 수 없습니다. (업데이트로 열릴 예정입니다)`);
    }
    return () => {
      live = false;
      setScene(null);
    };
  }, [place.kind, place.name, setScene]);
  return <p className="onboard-hint">{aLabel()} 로 닫기</p>;
}

export function PlaceScreen({ place, balance, onClose }: { place: Place; balance: number | null; onClose: () => void }) {
  if (place.kind === "center") return <CenterScreen onClose={onClose} healed={place.healed} />;
  if (place.kind === "shop") return <ShopScreen balance={balance} onBack={onClose} />;
  if (place.kind === "alphPuzzle") return <AlphPuzzlePlace puzzle={place.puzzle ?? "kabuto"} onClose={onClose} />;
  if (place.kind === "alphHidden") return <AlphHiddenPlace puzzle={place.puzzle ?? "kabuto"} onClose={onClose} />;
  if (place.kind === "hallOfFame") return <HallOfFamePlace onClose={onClose} />;
  if (place.kind === "hallBoard") return <HallBoardPlace onClose={onClose} />;
  return <LockedScreen place={place} onClose={onClose} />;
}
