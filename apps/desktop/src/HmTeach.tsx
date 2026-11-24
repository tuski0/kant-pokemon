import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { CdTargetsResponse, CreatureMovesResponse, HmTargetsResponse } from "@kant/shared";
import { HM_ITEMS, MAX_MOVE_SLOTS } from "@kant/shared";
import { TYPE_COLOR, TYPE_KO } from "./BattleScreen";
import { sfx } from "./sound";
import { arrowOf, bLabel, isA, isB, useControls } from "./keymap";
import { isTyping } from "./typing";

export const HM_ERRORS: Record<string, string> = {
  battle_active: "전투 중에는 가르칠 수 없다",
  duel_active: "대전 중에는 가르칠 수 없다",
  trade_active: "교환 중에는 가르칠 수 없다",
  cannot_learn: "이 포켓몬은 배울 수 없다",
  already_known: "이미 배웠다",
  forget_required: "잊을 기술을 골라야 한다",
  invalid_slot: "잘못된 칸이다",
  no_item: "그 기술머신이 없다",
  invalid_item: "그 기술머신이 없다",
  creature_not_found: "그 포켓몬을 찾을 수 없다",
};
const STATUS_KO = { can: "배울 수 있다", knows: "이미 배웠다", cannot: "배울 수 없다" } as const;

/** 가방에 있는 비전머신 id 목록. 서버에 목록 API 가 없어서 대상 API(없으면 404 no_item)로 가졌는지 확인한다. */
export async function ownedHms(): Promise<string[]> {
  const out: string[] = [];
  for (const hm of HM_ITEMS) {
    try {
      await invoke<HmTargetsResponse>("hm_targets", { item: hm.id });
      out.push(hm.id);
    } catch {
      /* 없음 */
    }
  }
  return out;
}

type Phase = "pick" | "forget";

/**
 * 비전머신 가르치기: 파티 목록에서 포켓몬을 고른다. 기술이 4개면 잊을 기술을 고른다.
 * 비전머신은 줄지 않으므로 다른 포켓몬에게도 이어서 가르칠 수 있다. B 로 돌아간다.
 */
export function HmTeach({ item, nameKo, kind = "hm", onClose, onNote, onTaught }: { item: string; nameKo: string; /** cd = 1회용 기술머신 CD(가르치면 1개 줄고, 0개가 되면 닫힌다) */ kind?: "hm" | "cd"; onClose: () => void; onNote?: (n: { text: string; err: boolean } | null) => void; onTaught?: () => void }) {
  useControls();
  const [targets, setTargets] = useState<HmTargetsResponse | CdTargetsResponse | null>(null);
  const [sel, setSel] = useState(0);
  const [phase, setPhase] = useState<Phase>("pick");
  const [moves, setMoves] = useState<CreatureMovesResponse | null>(null);
  const [fSel, setFSel] = useState(0);
  const [msg, setMsgState] = useState<{ text: string; err: boolean } | null>(null);
  const setMsg = (n: { text: string; err: boolean } | null) => {
    setMsgState(n);
    onNote?.(n);
  };
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLUListElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const load = () =>
    invoke<HmTargetsResponse | CdTargetsResponse>(kind === "cd" ? "cd_targets" : "hm_targets", { item })
      .then(setTargets)
      .catch((e) => setMsg({ text: HM_ERRORS[String(e)] ?? "불러오지 못했다", err: true }));
  useEffect(() => {
    void load();
  }, [item]);

  const rows = targets?.creatures ?? [];
  const cur = rows[Math.min(sel, Math.max(0, rows.length - 1))];
  const moveName = targets?.nameKo ?? nameKo;

  const teach = async (creatureId: string, who: string, forgetSlot?: number) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await invoke<CreatureMovesResponse>(kind === "cd" ? "teach_cd" : "teach_hm", { creatureId, item, forgetSlot });
      sfx("levelUp");
      setMsg({ text: forgetSlot === undefined ? `${who}은(는) ${moveName}을(를) 배웠다!` : `${who}은(는) 기술을 잊고 ${moveName}을(를) 배웠다!`, err: false });
      setPhase("pick");
      setMoves(null);
      if (kind === "cd") {
        onTaught?.();
        // 마지막 CD 를 썼으면 CD 가 사라졌으니 가방으로 돌아간다(안내 문장은 남는다).
        if ((res.left ?? 0) < 1) {
          closeRef.current();
          return;
        }
      }
      await load();
    } catch (e) {
      sfx("deny");
      setMsg({ text: HM_ERRORS[String(e)] ?? "배울 수 없었다", err: true });
      setPhase("pick");
      setMoves(null);
    } finally {
      setBusy(false);
    }
  };
  const choose = async () => {
    if (!cur || busy) return;
    if (cur.status === "knows") return setMsg({ text: `${cur.nameKo}은(는) 이미 ${moveName}을(를) 배웠다`, err: true });
    if (cur.status === "cannot") return setMsg({ text: `${cur.nameKo}은(는) ${moveName}을(를) 배울 수 없다`, err: true });
    try {
      const m = await invoke<CreatureMovesResponse>("get_moves", { creatureId: cur.id });
      if (m.current.length < MAX_MOVE_SLOTS) await teach(cur.id, cur.nameKo);
      else {
        setMoves(m);
        setFSel(0);
        setMsg(null);
        setPhase("forget");
      }
    } catch (e) {
      sfx("deny");
      setMsg({ text: HM_ERRORS[String(e)] ?? "기술을 불러오지 못했다", err: true });
    }
  };
  const act = useRef({ choose, teach });
  act.current = { choose, teach };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const ak = arrowOf(e);
      if (phase === "forget" && moves) {
        if (ak === "ArrowUp" || ak === "ArrowDown") {
          e.preventDefault();
          setFSel((n) => Math.min(moves.current.length - 1, Math.max(0, n + (ak === "ArrowDown" ? 1 : -1))));
        } else if (isA(e) && !e.repeat) {
          e.preventDefault();
          if (cur) void act.current.teach(cur.id, cur.nameKo, fSel);
        } else if (isB(e)) {
          e.preventDefault();
          e.stopPropagation();
          setMsg({ text: `${moveName}을(를) 배우는 것을 포기했다`, err: false });
          setPhase("pick");
          setMoves(null);
        }
        return;
      }
      if (ak === "ArrowUp" || ak === "ArrowDown") {
        e.preventDefault();
        sfx("select");
        setSel((n) => Math.min(Math.max(0, rows.length - 1), Math.max(0, n + (ak === "ArrowDown" ? 1 : -1))));
      } else if (isA(e) && !e.repeat) {
        e.preventDefault();
        void act.current.choose();
      } else if (isB(e)) {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [phase, moves, rows.length, cur?.id, fSel, moveName]);

  useEffect(() => {
    rootRef.current?.querySelector(".bagbw-row.on")?.scrollIntoView({ block: "nearest" });
  }, [sel, fSel, phase, targets]);

  return (
    <>
      <ul className="bagbw-list" ref={rootRef}>
        {phase === "pick" && <li className="bagbw-empty">{moveName}을(를) 누구에게 가르칠까요?</li>}
        {phase === "forget" && cur && <li className="bagbw-empty">{cur.nameKo}: {moveName}을(를) 배우려면 잊을 기술을 고르세요 ({bLabel()} 포기)</li>}
        {phase === "pick" &&
          rows.map((m, i) => (
            <li key={m.id}>
              <button
                className={i === sel ? "bagbw-row on" : "bagbw-row"}
                style={m.status === "can" ? undefined : { opacity: 0.5 }}
                data-status={m.status}
                onClick={() => {
                  setSel(i);
                  window.setTimeout(() => void act.current.choose(), 0);
                }}
              >
                <span className="bagbw-dot" />
                <span className="bagbw-name">{m.nameKo} Lv.{m.level}</span>
                <span className="bagbw-n">{STATUS_KO[m.status]}</span>
              </button>
            </li>
          ))}
        {phase === "forget" &&
          moves?.current.map((m, i) => (
            <li key={m.moveId}>
              <button className={i === fSel ? "bagbw-row on" : "bagbw-row"} onClick={() => (setFSel(i), cur && void act.current.teach(cur.id, cur.nameKo, i))}>
                <span className="bagbw-dot" style={{ background: TYPE_COLOR[m.typeId] ?? "#999" }} />
                <span className="bagbw-name">{m.nameKo} <small>({TYPE_KO[m.typeId] ?? "?"})</small></span>
                <span className="bagbw-n">잊기</span>
              </button>
            </li>
          ))}
        {phase === "pick" && targets && rows.length === 0 && <li className="bagbw-empty">파티가 비어 있다</li>}
        {!targets && !msg && <li className="bagbw-empty">불러오는 중...</li>}
      </ul>
    </>
  );
}
