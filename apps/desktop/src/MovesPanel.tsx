import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { CreatureMovesResponse, MoveDetail } from "@kant/shared";
import { MAX_MOVE_SLOTS, MOVE_RELEARN_COST } from "@kant/shared";
import { TYPE_COLOR, TYPE_KO } from "./BattleScreen";
import { sfx } from "./sound";
import { aLabel, arrowOf, bLabel, isA, isB, useControls } from "./keymap";
import { isTyping } from "./typing";
import { ForgetList, MoveCompare, moveStats } from "./MoveForget";

const ERRORS: Record<string, string> = {
  battle_active: "전투 중에는 기술을 바꿀 수 없다",
  not_learnable: "지금은 떠올릴 수 없는 기술이다",
  already_known: "이미 알고 있는 기술이다",
  slots_full: "기술이 가득 차 있다",
  not_enough_input: "입력 횟수가 모자랍니다",
};

type Phase = "list" | "confirm" | "forget" | "forgetConfirm";

/** 기술 관리: 지금 아는 기술(최대 4개)과 떠올릴 수 있는 기술. 칸이 가득이면 잊을 기술을 고른다(포기도 가능). */
export function MovesPanel({ creatureId, nameKo, onClose }: { creatureId: string; nameKo: string; onClose: () => void }) {
  useControls();
  const [data, setData] = useState<CreatureMovesResponse | null>(null);
  const [sel, setSel] = useState(0);
  const [phase, setPhase] = useState<Phase>("list");
  const [target, setTarget] = useState<MoveDetail | null>(null);
  const [fSel, setFSel] = useState(0);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    invoke<CreatureMovesResponse>("get_moves", { creatureId })
      .then(setData)
      .catch(() => setMsg({ text: "기술을 불러오지 못했다", err: true }));
  }, [creatureId]);

  const rows = data ? [...data.current.map((m) => ({ ...m, kind: "current" as const })), ...data.learnable.map((m) => ({ ...m, kind: "learn" as const }))] : [];
  const cur = rows[Math.min(sel, Math.max(0, rows.length - 1))];

  const learn = async (m: MoveDetail, forgetSlot?: number) => {
    try {
      const r = await invoke<CreatureMovesResponse>("learn_move", { creatureId, moveId: m.moveId, forgetSlot });
      setData(r);
      setMsg({ text: forgetSlot === undefined ? `${nameKo}은(는) ${m.nameKo}을(를) 배웠다!` : `${nameKo}은(는) 기술을 잊고 ${m.nameKo}을(를) 배웠다!`, err: false });
      sfx("levelUp");
      setPhase("list");
      setTarget(null);
      setSel(0);
    } catch (e) {
      sfx("deny");
      setMsg({ text: ERRORS[String(e)] ?? "배울 수 없었다", err: true });
      setPhase("list");
    }
  };
  const act = useRef({ learn });
  act.current = { learn };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || !data) return;
      const ak = arrowOf(e);
      if (phase === "confirm") {
        if (isA(e) && !e.repeat) {
          e.preventDefault();
          if (!target) return;
          if (data.current.length < MAX_MOVE_SLOTS) void act.current.learn(target);
          else {
            setFSel(0);
            setPhase("forget");
          }
        } else if (isB(e)) {
          e.preventDefault();
          e.stopPropagation();
          setPhase("list");
          setTarget(null);
        }
        return;
      }
      if (phase === "forgetConfirm") {
        if (isA(e) && !e.repeat) {
          e.preventDefault();
          if (target) void act.current.learn(target, fSel);
        } else if (isB(e)) {
          e.preventDefault();
          e.stopPropagation();
          setPhase("forget");
        }
        return;
      }
      if (phase === "forget") {
        if (ak === "ArrowUp" || ak === "ArrowDown") {
          e.preventDefault();
          setFSel((n) => Math.min(data.current.length - 1, Math.max(0, n + (ak === "ArrowDown" ? 1 : -1))));
        } else if (isA(e) && !e.repeat) {
          e.preventDefault();
          if (target) setPhase("forgetConfirm");
        } else if (isB(e)) {
          e.preventDefault();
          e.stopPropagation();
          setMsg({ text: `${target?.nameKo ?? "새 기술"}을(를) 배우는 것을 포기했다`, err: false });
          setPhase("list");
          setTarget(null);
        }
        return;
      }
      if (ak === "ArrowUp" || ak === "ArrowDown") {
        e.preventDefault();
        sfx("select");
        setSel((n) => Math.min(rows.length - 1, Math.max(0, n + (ak === "ArrowDown" ? 1 : -1))));
      } else if (isA(e) && !e.repeat && cur?.kind === "learn") {
        e.preventDefault();
        if ((cur as { cost?: number }).cost) {
          setTarget(cur);
          setMsg(null);
          setPhase("confirm");
        } else if (data.current.length < MAX_MOVE_SLOTS) void act.current.learn(cur);
        else {
          setTarget(cur);
          setFSel(0);
          setPhase("forget");
        }
      } else if (isB(e)) {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [data, phase, rows.length, cur?.moveId, target?.moveId, fSel]);

  // 키보드로 고른 항목이 보이는 영역 밖이면 목록 스크롤이 따라간다(이미 보이면 움직이지 않는다).
  useEffect(() => {
    rootRef.current?.querySelector(".bs-move.on")?.scrollIntoView({ block: "nearest" });
  }, [sel, fSel, phase, data]);

  if (!data) return <div className="moves">{msg ? <p className="moves-note err">{msg.text}</p> : <p className="hint">불러오는 중...</p>}</div>;
  return (
    <div className="moves" ref={rootRef}>
      <p className="moves-title">{nameKo} Lv.{data.level} · 기술 {data.current.length}/{MAX_MOVE_SLOTS}</p>
      {phase === "confirm" && target && <p className="moves-note">입력 {MOVE_RELEARN_COST.toLocaleString()}회를 써서 {target.nameKo}을(를) 다시 떠올릴까요? ({aLabel()} 예 · {bLabel()} 아니요)</p>}
      {phase === "forget" && target && <p className="moves-note">{target.nameKo}을(를) 배우려면 잊을 기술을 고르세요 ({bLabel()} 포기)</p>}
      {phase === "forgetConfirm" && target && data.current[fSel] && <p className="moves-note">{data.current[fSel]!.nameKo}을(를) 잊고 {target.nameKo}을(를) 배울까요? ({aLabel()} 예 · {bLabel()} 아니요)</p>}
      <ul className="moves-list">
        {phase !== "forget" &&
          rows.map((m, i) => (
            <li key={`${m.kind}-${m.moveId}`}>
              {i === data.current.length && data.learnable.length > 0 && <p className="moves-sep">떠올릴 수 있는 기술</p>}
              <button className={i === sel ? "bs-move on" : "bs-move"} onClick={() => setSel(i)}>
                <span className="bs-type" style={{ background: TYPE_COLOR[m.typeId] ?? "#999" }}>{TYPE_KO[m.typeId] ?? "?"}</span>
                <span className="bs-mname">{m.nameKo}</span>
                <span className="bs-pp">{m.kind === "learn" ? `Lv.${(m as { level: number }).level}${(m as { cost?: number }).cost ? ` · 입력 ${(m as { cost: number }).cost.toLocaleString()}회` : ""}` : `PP ${(m as { curPp: number }).curPp}/${m.pp}`}</span>
              </button>
            </li>
          ))}
        {(phase === "forget" || phase === "forgetConfirm") && <ForgetList current={data.current} sel={fSel} onSel={setFSel} onPick={() => setPhase("forgetConfirm")} />}
        {rows.length === 0 && <li className="hint">아는 기술이 없다</li>}
      </ul>
      {(phase === "forget" || phase === "forgetConfirm") && target && <MoveCompare forget={data.current[fSel]} incoming={target} />}
      {cur && phase === "list" && (
        <div className="moves-info">
          <p>{moveStats(cur)}</p>
          {cur.desc && <p className="moves-desc">{cur.desc}</p>}
        </div>
      )}
      {msg && <p className={msg.err ? "moves-note err" : "moves-note"}>{msg.text}</p>}
      <p className="hint moves-hint">{phase === "confirm" ? `${aLabel()} 예 · ${bLabel()} 아니요` : phase === "list" ? `▲ ▼ 고르기 · ${aLabel()} 로 떠올려 배우기 · ${bLabel()} 돌아가기` : phase === "forgetConfirm" ? `${aLabel()} 예 · ${bLabel()} 아니요` : `▲ ▼ · ${aLabel()} 로 고르기 · ${bLabel()} 포기`}</p>
    </div>
  );
}
