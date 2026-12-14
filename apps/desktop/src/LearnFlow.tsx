import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { CreatureMovesResponse, MoveDetail } from "@kant/shared";
import { MAX_MOVE_SLOTS } from "@kant/shared";
import { withObjectParticle, withTopicParticle } from "./josa";
import { sfx } from "./sound";
import { aLabel, arrowOf, bLabel, isA, isB, useControls } from "./keymap";
import { isTyping } from "./typing";
import { useUi } from "./ui";
import { ForgetList, MoveCompare } from "./MoveForget";

/** 이 레벨에 새로 배우는 기술(입력 비용 없는 것, 예전에 잊은 기술은 제외). 기술 관리의 "떠올릴 수 있는 기술"과 같은 자료에서 고른다. */
export function newMovesAt(data: CreatureMovesResponse, level: number): MoveDetail[] {
  return data.learnable.filter((l) => l.level === level && !l.cost);
}

type Phase = "load" | "start" | "msg" | "ask" | "forget" | "forgetConfirm" | "done";

/**
 * 이상한사탕으로 레벨이 오른 뒤 원작처럼 그 자리에서 기술 배우기: 새 기술마다 차례로
 * 칸이 비어 있으면 바로 배우고, 4개면 "다른 기술을 잊게 할까요?" 예/아니요 → 예면 잊을 기술 고르기(B 포기).
 * 서버는 기존 learn_move 를 쓴다. 끝나면 onDone.
 */
export function LearnFlow({ creature, level, onDone }: { creature: { id: string; nameKo: string; speciesId: number }; level: number; onDone: () => void }) {
  const { setScene } = useUi();
  useControls();
  const [phase, setPhase] = useState<Phase>("load");
  const [data, setData] = useState<CreatureMovesResponse | null>(null);
  const [queue, setQueue] = useState<MoveDetail[]>([]);
  const [i, setI] = useState(0);
  const [yes, setYes] = useState(true);
  const [fSel, setFSel] = useState(0);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const cur = queue[i];
  const art = `/sprites/${creature.speciesId}.png`;

  const say = (text: string, then: () => void) => setScene({ art, artKey: `learn-${creature.id}-${i}-${text.length}`, anim: "fade", text, onAdvance: then });
  const next = () => {
    if (i + 1 >= queue.length) setPhase("done");
    else {
      setI(i + 1);
      setPhase("start");
    }
  };

  useEffect(() => {
    invoke<CreatureMovesResponse>("get_moves", { creatureId: creature.id })
      .then((d) => {
        setData(d);
        const q = newMovesAt(d, level);
        setQueue(q);
        setPhase(q.length ? "start" : "done");
      })
      .catch(() => setPhase("done"));
  }, [creature.id, level]);
  useEffect(() => {
    if (phase === "done") {
      setScene(null);
      doneRef.current();
    }
  }, [phase, setScene]);
  useEffect(() => () => setScene(null), [setScene]);

  const learn = async (m: MoveDetail, slot?: number) => {
    setPhase("msg"); // 곧바로 바꿔 두어야 기술 자료가 갱신돼도 같은 기술을 두 번 배우지 않는다
    try {
      const r = await invoke<CreatureMovesResponse>("learn_move", { creatureId: creature.id, moveId: m.moveId, forgetSlot: slot });
      setData(r);
      sfx("levelUp");
      say(slot === undefined ? `${withTopicParticle(creature.nameKo)} ${withObjectParticle(m.nameKo)} 배웠다!` : `${withTopicParticle(creature.nameKo)} 기술을 잊고 ${withObjectParticle(m.nameKo)} 배웠다!`, next);
    } catch {
      sfx("deny");
      say(`${withObjectParticle(m.nameKo)} 배울 수 없었다`, next);
    }
  };
  const giveUp = (m: MoveDetail) => {
    say(`${withObjectParticle(m.nameKo)} 배우는 것을 포기했다`, next);
    setPhase("msg");
  };

  // 새 기술 차례가 오면: 빈 칸이면 바로 배우고, 가득이면 묻는다.
  useEffect(() => {
    if (!data || !cur || phase !== "start") return;
    if (data.current.length < MAX_MOVE_SLOTS) void learn(cur);
    else {
      setScene({ art, artKey: `ask-${creature.id}-${i}`, anim: "fade", text: `${creature.nameKo}은(는) ${withObjectParticle(cur.nameKo)} 배우고 싶다… 하지만 기술이 가득이다. 다른 기술을 잊게 할까요?` });
      setYes(true);
      setPhase("ask");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, phase, data, cur]);

  const act = useRef({ learn, giveUp });
  act.current = { learn, giveUp };
  useEffect(() => {
    if (phase !== "ask" && phase !== "forget" && phase !== "forgetConfirm") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || !cur || !data) return;
      const k = arrowOf(e);
      if (phase === "ask") {
        if (k === "ArrowLeft" || k === "ArrowRight" || k === "ArrowUp" || k === "ArrowDown") setYes((y) => !y);
        else if (isA(e) && !e.repeat) {
          if (yes) {
            setFSel(0);
            setPhase("forget");
          } else act.current.giveUp(cur);
        } else if (isB(e)) act.current.giveUp(cur);
        else return;
      } else if (phase === "forgetConfirm") {
        if (isA(e) && !e.repeat) void act.current.learn(cur, fSel);
        else if (isB(e)) setPhase("forget");
        else return;
      } else {
        if (k === "ArrowUp" || k === "ArrowDown") setFSel((n) => Math.min(data.current.length - 1, Math.max(0, n + (k === "ArrowDown" ? 1 : -1))));
        else if (isA(e) && !e.repeat) setPhase("forgetConfirm");
        else if (isB(e)) act.current.giveUp(cur);
        else return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  if (phase === "ask" && cur)
    return (
      <div className="shop-confirm" role="dialog" aria-modal="true">
        <p>다른 기술을 잊게 할까요?</p>
        <p className="shop-confirm-hint">◀ ▶ 로 고르고 {aLabel()} · {bLabel()} 포기</p>
        <div className="onboard-yn">
          <button className={yes ? "on" : ""} onClick={() => (setFSel(0), setPhase("forget"))}>{yes ? "▶ " : "　"}예</button>
          <button className={!yes ? "on" : ""} onClick={() => giveUp(cur)}>{!yes ? "▶ " : "　"}아니요</button>
        </div>
      </div>
    );
  if ((phase === "forget" || phase === "forgetConfirm") && cur && data)
    return (
      <div className="party">
        <div className="moves">
          <p className="moves-title">{creature.nameKo} · {cur.nameKo}을(를) 배우려면 잊을 기술을 고르세요</p>
          {phase === "forgetConfirm" && data.current[fSel] && <p className="moves-note">{data.current[fSel]!.nameKo}을(를) 잊고 {cur.nameKo}을(를) 배울까요? ({aLabel()} 예 · {bLabel()} 아니요)</p>}
          <ul className="moves-list">
            <ForgetList current={data.current} sel={fSel} onSel={setFSel} onPick={() => setPhase("forgetConfirm")} />
          </ul>
          <MoveCompare forget={data.current[fSel]} incoming={cur} />
          <p className="hint moves-hint">{phase === "forgetConfirm" ? `${aLabel()} 예 · ${bLabel()} 아니요` : `▲ ▼ · ${aLabel()} 로 고르기 · ${bLabel()} 포기`}</p>
        </div>
      </div>
    );
  return null;
}
