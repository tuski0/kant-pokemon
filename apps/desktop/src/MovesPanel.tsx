import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { CreatureMovesResponse, MoveDetail } from "@kant/shared";
import { MAX_MOVE_SLOTS } from "@kant/shared";
import { TYPE_COLOR, TYPE_KO } from "./BattleScreen";
import { sfx } from "./sound";

const CLS_KO = { physical: "물리", special: "특수", status: "변화" } as const;
const ERRORS: Record<string, string> = {
  battle_active: "전투 중에는 기술을 바꿀 수 없다",
  not_learnable: "지금은 떠올릴 수 없는 기술이다",
  already_known: "이미 알고 있는 기술이다",
  slots_full: "기술이 가득 차 있다",
};
const isAccept = (e: KeyboardEvent) => e.key === "Enter" || e.key === "z" || e.key === "Z";

type Phase = "list" | "forget";

/** 기술 관리: 지금 아는 기술(최대 4개)과 떠올릴 수 있는 기술. 칸이 가득이면 잊을 기술을 고른다(포기도 가능). */
export function MovesPanel({ creatureId, nameKo, onClose }: { creatureId: string; nameKo: string; onClose: () => void }) {
  const [data, setData] = useState<CreatureMovesResponse | null>(null);
  const [sel, setSel] = useState(0);
  const [phase, setPhase] = useState<Phase>("list");
  const [target, setTarget] = useState<MoveDetail | null>(null);
  const [fSel, setFSel] = useState(0);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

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
      if (e.ctrlKey || e.metaKey || e.altKey || !data) return;
      if (phase === "forget") {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          setFSel((n) => Math.min(data.current.length - 1, Math.max(0, n + (e.key === "ArrowDown" ? 1 : -1))));
        } else if (isAccept(e) && !e.repeat) {
          e.preventDefault();
          if (target) void act.current.learn(target, fSel);
        } else if (e.key === "Escape" || e.key === "x" || e.key === "X") {
          e.preventDefault();
          e.stopPropagation();
          setMsg({ text: `${target?.nameKo ?? "새 기술"}을(를) 배우는 것을 포기했다`, err: false });
          setPhase("list");
          setTarget(null);
        }
        return;
      }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        sfx("select");
        setSel((n) => Math.min(rows.length - 1, Math.max(0, n + (e.key === "ArrowDown" ? 1 : -1))));
      } else if (isAccept(e) && !e.repeat && cur?.kind === "learn") {
        e.preventDefault();
        if (data.current.length < MAX_MOVE_SLOTS) void act.current.learn(cur);
        else {
          setTarget(cur);
          setFSel(0);
          setPhase("forget");
        }
      } else if (e.key === "Escape" || e.key === "x" || e.key === "X" || e.key === "Backspace") {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [data, phase, rows.length, cur?.moveId, target?.moveId, fSel]);

  const info = (m: MoveDetail) => `${TYPE_KO[m.typeId] ?? "?"} · ${CLS_KO[m.cls]} · 위력 ${m.power ?? "-"} · 명중 ${m.accuracy ?? "-"} · PP ${m.pp}`;
  if (!data) return <div className="moves">{msg ? <p className="moves-note err">{msg.text}</p> : <p className="hint">불러오는 중...</p>}</div>;
  return (
    <div className="moves">
      <p className="moves-title">{nameKo} Lv.{data.level} · 기술 {data.current.length}/{MAX_MOVE_SLOTS}</p>
      {phase === "forget" && target && <p className="moves-note">{target.nameKo}을(를) 배우려면 잊을 기술을 고르세요 (x 포기)</p>}
      <ul className="moves-list">
        {phase === "list" &&
          rows.map((m, i) => (
            <li key={`${m.kind}-${m.moveId}`}>
              {i === data.current.length && data.learnable.length > 0 && <p className="moves-sep">떠올릴 수 있는 기술</p>}
              <button className={i === sel ? "bs-move on" : "bs-move"} onClick={() => setSel(i)}>
                <span className="bs-type" style={{ background: TYPE_COLOR[m.typeId] ?? "#999" }}>{TYPE_KO[m.typeId] ?? "?"}</span>
                <span className="bs-mname">{m.nameKo}</span>
                <span className="bs-pp">{m.kind === "learn" ? `Lv.${(m as { level: number }).level}` : `PP ${(m as { curPp: number }).curPp}/${m.pp}`}</span>
              </button>
            </li>
          ))}
        {phase === "forget" &&
          data.current.map((m, i) => (
            <li key={m.moveId}>
              <button className={i === fSel ? "bs-move on" : "bs-move"} onClick={() => (setFSel(i), void act.current.learn(target!, i))}>
                <span className="bs-type" style={{ background: TYPE_COLOR[m.typeId] ?? "#999" }}>{TYPE_KO[m.typeId] ?? "?"}</span>
                <span className="bs-mname">{m.nameKo}</span>
                <span className="bs-pp">잊기</span>
              </button>
            </li>
          ))}
        {rows.length === 0 && <li className="hint">아는 기술이 없다</li>}
      </ul>
      {cur && phase === "list" && <p className="moves-info">{info(cur)}</p>}
      {msg && <p className={msg.err ? "moves-note err" : "moves-note"}>{msg.text}</p>}
      <p className="hint moves-hint">{phase === "list" ? "▲ ▼ 고르기 · Enter 로 떠올려 배우기 · x 돌아가기" : "▲ ▼ · Enter 로 잊고 배우기 · x 포기"}</p>
    </div>
  );
}
