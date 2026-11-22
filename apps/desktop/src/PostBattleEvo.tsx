import { useEffect, useState } from "react";
import type { EvolutionOption } from "@kant/shared";
import { EvolveFlow } from "./EvolveFlow";
import { arrowOf, isA, isB, useControls } from "./keymap";
import { isTyping } from "./typing";
import { useUi } from "./ui";
import type { EvoTarget } from "./evoTargets";

type Cr = { id: string; nameKo: string; speciesId: number };

/** 전투 뒤 자동 진화: 대상을 차례로 하나씩 묻는다. 진화 후보가 둘 이상이면 먼저 고르고(취소하면 건너뜀), 그다음 기존 진화 장면. */
export function PostBattleEvo({ queue, onDone }: { queue: EvoTarget<Cr>[]; onDone: () => void }) {
  useControls();
  const { setScene } = useUi();
  const [i, setI] = useState(0);
  const [opt, setOpt] = useState<EvolutionOption | null>(null);
  const [pickIdx, setPickIdx] = useState(0);
  const cur = queue[i];
  const next = () => {
    setOpt(null);
    setPickIdx(0);
    if (i + 1 >= queue.length) onDone();
    else setI(i + 1);
  };
  const picking = !!cur && !opt && cur.options.length > 1;
  // 후보가 하나뿐이면 바로 진화 장면
  useEffect(() => {
    if (cur && !opt && cur.options.length === 1) setOpt(cur.options[0]!);
  }, [cur, opt]);
  useEffect(() => {
    if (picking && cur) setScene({ art: `/sprites/${cur.creature.speciesId}.png`, artKey: `evopick-${cur.creature.id}`, anim: "fade", text: `${cur.creature.nameKo}이(가) 진화할 수 있다! 어떤 모습으로 진화시킬까요?` });
  }, [picking, cur, setScene]);
  useEffect(() => {
    if (!picking || !cur) return;
    const n = cur.options.length;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const k = arrowOf(e);
      if (k === "ArrowUp" || k === "ArrowDown") setPickIdx((m) => (m + (k === "ArrowDown" ? 1 : -1) + n) % n);
      else if (isA(e) && !e.repeat) setOpt(cur.options[pickIdx]!);
      else if (isB(e)) next();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  useEffect(() => () => { if (picking) setScene(null); }, [picking, setScene]);

  if (!cur) return null;
  if (picking) {
    return (
      <div className="party">
        <div className="party-menu" role="menu">
          {cur.options.map((o, idx) => (
            <button key={o.to} role="menuitem" className={idx === pickIdx ? "on" : ""} onClick={() => setOpt(o)}>
              {o.nameKo}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (!opt) return null;
  return <EvolveFlow key={`${cur.creature.id}-${opt.to}`} creature={cur.creature} option={opt} onDone={() => next()} />;
}
