import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { EvolutionOption, EvolveResponse } from "@kant/shared";
import { withDirectionParticle, withSubjectParticle, withTopicParticle } from "./josa";
import { sfx } from "./sound";
import { useUi } from "./ui";

type Phase = "ask" | "evolving" | "done" | "error";
const isAccept = (e: KeyboardEvent) => e.key === "Enter" || e.key === "z" || e.key === "Z";
const ERRORS: Record<string, string> = {
  not_ready: "아직 진화할 수 없습니다",
  no_item: "필요한 물건이 없습니다",
  battle_active: "전투 중에는 진화할 수 없습니다",
  creature_not_found: "포켓몬을 찾을 수 없습니다",
};

/** 진화 장면: 위 화면은 그림과 대화, 아래 화면은 예/아니요. 아니요·x 로 취소하면 아무것도 바뀌지 않는다. */
export function EvolveFlow({ creature, option, onDone }: { creature: { id: string; nameKo: string; speciesId: number }; option: EvolutionOption; onDone: (changed: boolean) => void }) {
  const { setScene } = useUi();
  const [phase, setPhase] = useState<Phase>("ask");
  const [yes, setYes] = useState(true);
  const [result, setResult] = useState<EvolveResponse | null>(null);
  const [error, setError] = useState("");
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const old = `/sprites/${creature.speciesId}.png`;
    if (phase === "ask") {
      const how = option.item ? `${option.itemNameKo}을(를) 써서 ` : "";
      setScene({ art: old, artKey: `ask-${creature.id}`, anim: "fade", text: `${withSubjectParticle(creature.nameKo)} ${how}${withDirectionParticle(option.nameKo)} 진화할 수 있다! 진화시킬까요?` });
    } else if (phase === "evolving") {
      setScene({ art: old, artKey: `evolving-${creature.id}`, anim: "fade", text: `어라...? ${creature.nameKo}의 모습이...!` });
    } else if (phase === "done" && result) {
      setScene({
        art: `/sprites/${result.creature.speciesId}.png`,
        artKey: `done-${result.creature.id}`,
        anim: "fade",
        text: `축하합니다! ${withTopicParticle(result.fromNameKo)} ${withDirectionParticle(result.creature.nameKo)} 진화했다!`,
        onAdvance: () => doneRef.current(true),
      });
    } else if (phase === "error") {
      setScene({ art: null, artKey: "evo-error", anim: "fade", text: error, onAdvance: () => doneRef.current(false) });
    }
  }, [phase, result, error, creature.id, creature.nameKo, creature.speciesId, option.item, option.itemNameKo, option.nameKo, setScene]);
  useEffect(() => () => setScene(null), [setScene]);

  const go = async () => {
    setPhase("evolving");
    sfx("select");
    try {
      const [r] = await Promise.all([invoke<EvolveResponse>("evolve_creature", { creatureId: creature.id, to: option.to }), new Promise((res) => setTimeout(res, 2200))]);
      sfx("levelUp");
      setResult(r);
      setPhase("done");
    } catch (e) {
      sfx("deny");
      setError(ERRORS[String(e)] ?? "서버에 연결할 수 없습니다");
      setPhase("error");
    }
  };
  const goRef = useRef(go);
  goRef.current = go;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || phase !== "ask") return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setYes((y) => !y);
      } else if (isAccept(e) && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        if (yes) void goRef.current();
        else doneRef.current(false);
      } else if (e.key === "Escape" || e.key === "x" || e.key === "X") {
        e.preventDefault();
        e.stopPropagation();
        doneRef.current(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [phase, yes]);

  return (
    <div className="shop-confirm" role="dialog" aria-modal="true">
      {phase === "ask" ? (
        <>
          <p>{withDirectionParticle(option.nameKo)} 진화시킬까요?</p>
          <p className="shop-confirm-hint">◀ ▶ 로 고르고 Enter · x 취소</p>
          <div className="onboard-yn">
            <button className={yes ? "on" : ""} onClick={() => void go()}>
              {yes ? "▶ " : "　"}예
            </button>
            <button className={!yes ? "on" : ""} onClick={() => onDone(false)}>
              {!yes ? "▶ " : "　"}아니요
            </button>
          </div>
        </>
      ) : (
        <p>{phase === "evolving" ? "진화 중..." : phase === "done" ? "위 화면을 확인하세요" : error}</p>
      )}
    </div>
  );
}
