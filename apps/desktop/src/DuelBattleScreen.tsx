// 플레이어 대전 전투 화면(DuelBattleScreen). 위 화면은 야생 전투 장면(BattleTop)을 그대로 쓰고, 아래 화면은 싸운다 / 포켓몬 / 도망 메뉴다(가방은 대전에서 쓸 수 없다).
// 서버가 사건을 보내면(duelState 의 재생 줄) 위 화면에서 차례로 보여 주고, 끝나면 다음 선택을 받는다.
import { useEffect, useRef, useState } from "react";
import { BattleTop, TYPE_COLOR, TYPE_KO } from "./BattleScreen";
import { PartyPanel } from "./PartyPanel";
import { PARTY_SLOTS, movePanel } from "./party";
import { moveGridNext } from "./battleMoves";
import { clockOf, clockText, promptText, waitText } from "./duelBattle";
import { closeDuelResult, forfeitDuel, sendDuelAction, setDuelMoveHint, setDuelServerUrl, skipDuelPlayback, useDuel } from "./duelState";
import { useServerUrl } from "./hooks";
import { aLabel, arrowOf, bLabel, dirLabel, isA, isB, isEnter, useControls } from "./keymap";
import { playCry, sfx, startBgm, stopBgm } from "./sound";
import { isTyping } from "./typing";

type Menu = "main" | "moves" | "party" | "confirm";
export const DUEL_MAIN_ITEMS = ["싸운다", "포켓몬", "도망"] as const;
export const FORFEIT_QUESTION = "정말 도망치겠습니까?";

/** 위 화면: 야생 전투와 같은 장면 + 모서리의 시간 표시. 상대를 기다리는 중·내 차례 문장은 여기서 갈아 끼운다. */
export function DuelBattleTop() {
  const { duel, play } = useDuel();
  const [now, setNow] = useState(() => Date.now());
  // 시간 표시는 1초에 한 번만 다시 그린다
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!duel || !play.session) return null;
  const busy = play.queue.length > 0;
  let session = play.session;
  if (!busy && !play.end) {
    // 첫 턴 전에는 "승부를 걸어왔다!" 문장을 그대로 둔다
    const text = waitText(duel) ?? (duel.turn > 0 ? promptText(duel) : null);
    if (text) session = { ...session, disp: { ...session.disp, message: text } };
  }
  return (
    <div className="duel-battle">
      <BattleTop session={session} />
      {!play.end && (
        <div className="duel-clock" aria-label="남은 시간">
          {clockText(clockOf(duel, play.syncedAt, now))}
        </div>
      )}
    </div>
  );
}

/** 아래 화면: 메뉴·기술·교체·도망 확인. 키는 이 화면이 먼저 받는다(전체 채팅 Enter 는 지나가게 둔다). */
export function DuelBattleBottom() {
  useControls();
  const { duel, play } = useDuel();
  const url = useServerUrl();
  const [menu, setMenu] = useState<Menu>("main");
  const [sel, setSel] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setDuelServerUrl(url), [url]);
  useEffect(() => {
    startBgm(url, "battle");
    return () => stopBgm();
  }, [url]);
  const foeId = useRef(duel?.foe.active.speciesId);
  useEffect(() => {
    if (foeId.current) playCry(url, foeId.current);
  }, [url]);

  const busy = play.queue.length > 0;
  const result = !!play.end && !busy;
  const forced = !!duel && duel.phase === "force_switch" && duel.needAction;
  const waiting = !!duel && (duel.submitted || (duel.phase === "force_switch" && !duel.needAction));
  const locked = busy || result || waiting || sending;
  const shown: Menu = forced ? "party" : locked && menu !== "main" ? "main" : menu;

  const me = duel?.me.party[duel.me.active];
  const moves = me?.moves ?? [];

  // 새 턴이 시작되면 처음 메뉴로
  useEffect(() => {
    setMenu("main");
    setSel(0);
    setError(null);
  }, [duel?.turn, forced]);

  // 기술 고르기에서 커서를 올린 기술을 위 화면 정보창에 알린다
  const hint = shown === "moves" && !locked ? (moves[sel] ?? null) : null;
  useEffect(() => {
    setDuelMoveHint(hint);
  }, [hint]);

  const act = async (a: { kind: "move"; slot: number } | { kind: "switch"; to: number }) => {
    setSending(true);
    setError(null);
    const err = await sendDuelAction(a);
    setSending(false);
    if (err) setError(err);
    else {
      setMenu("main");
      setSel(0);
    }
  };
  const giveUp = async () => {
    setSending(true);
    setError(null);
    const err = await forfeitDuel();
    setSending(false);
    if (err) setError(err);
    setMenu("main");
    setSel(0);
  };

  const choose = (i: number) => {
    if (!duel || locked) return;
    if (shown === "main") {
      if (i === 0) {
        setMenu("moves");
        setSel(0);
      } else if (i === 1) {
        setMenu("party");
        setSel(duel.me.active);
      } else {
        setMenu("confirm");
        setSel(1); // 실수로 눌러도 "아니요"가 먼저 골라져 있다
      }
    } else if (shown === "moves") {
      const m = moves[i];
      if (!m) return;
      if (m.pp <= 0 && moves.some((x) => x.pp > 0)) setError("PP가 없는 기술은 고를 수 없습니다");
      else void act({ kind: "move", slot: i });
    } else if (shown === "party") {
      const m = duel.me.party[i];
      if (!m || m.hp <= 0) setError("쓰러진 포켓몬은 내보낼 수 없습니다");
      else if (i === duel.me.active && !forced) setError("이미 나와 있습니다");
      else void act({ kind: "switch", to: i });
    } else if (i === 0) void giveUp();
    else {
      setMenu("main");
      setSel(0);
    }
  };

  const onKeyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  onKeyRef.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    // Enter 는 전체 채팅(빠른 입력)이 받는다
    if (isEnter(e)) return;
    // 이 화면이 떠 있는 동안 걷기·메뉴 단축키가 같이 반응하지 않게 먼저 받는다
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e.repeat) return;
    if (result) {
      if (isA(e)) closeDuelResult();
      return;
    }
    if (busy) {
      if (isA(e) || e.key === " ") skipDuelPlayback();
      return;
    }
    if (locked) return;
    const ak = arrowOf(e);
    if (ak) {
      sfx("select");
      if (shown === "party") setSel((s) => (movePanel(s, ak) < (duel?.me.party.length ?? 0) ? movePanel(s, ak) : s));
      else if (shown === "moves") setSel((s) => moveGridNext(s, ak, moves.length));
      else if (shown === "confirm") setSel(ak === "ArrowLeft" || ak === "ArrowUp" ? 0 : 1);
      else
        setSel((s) => {
          if (ak === "ArrowLeft") return s % 2 === 1 ? s - 1 : s;
          if (ak === "ArrowRight") return s % 2 === 0 ? Math.min(DUEL_MAIN_ITEMS.length - 1, s + 1) : s;
          if (ak === "ArrowUp") return Math.max(0, s - 2);
          return Math.min(DUEL_MAIN_ITEMS.length - 1, s + 2);
        });
    } else if (isA(e)) choose(sel);
    else if (isB(e) && shown !== "main" && !forced) {
      setMenu("main");
      setSel(0);
    }
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, []);

  if (!duel || !me) return null;
  return (
    <div className="duel-battle-bottom">
      <div className="bs">
        {result ? (
          <div className="bs-grid">
            <button className="bs-btn on" onClick={closeDuelResult}>
              ▶ 필드로 돌아가기
            </button>
          </div>
        ) : shown === "main" ? (
          <div className="bs-grid">
            {DUEL_MAIN_ITEMS.map((t, i) => (
              <button key={t} className={i === sel && !locked ? "bs-btn on" : "bs-btn"} disabled={locked} onClick={() => (setSel(i), choose(i))}>
                {i === sel && !locked ? "▶ " : ""}
                {t}
              </button>
            ))}
          </div>
        ) : null}
        {!result && shown === "moves" && (
          <>
            <div className="bs-moves">
              {moves.map((m, i) => (
                <button
                  key={m.moveId}
                  className={`bs-mv${i === sel ? " on" : ""}${m.pp <= 0 ? " empty" : ""}`}
                  style={{ background: TYPE_COLOR[m.typeId] ?? "#999" }}
                  disabled={locked}
                  onClick={() => (setSel(i), choose(i))}
                >
                  <span className="bs-mv-type">{TYPE_KO[m.typeId] ?? "?"}</span>
                  <span className="bs-mv-name">{m.nameKo}</span>
                  <span className="bs-mv-pp">PP {m.pp}/{m.maxPp}</span>
                </button>
              ))}
            </div>
            <button className="bs-cancel" disabled={locked} onClick={() => (setMenu("main"), setSel(0))}>
              취소
            </button>
          </>
        )}
        {!result && shown === "confirm" && (
          <div className="bs-confirm" role="alertdialog" aria-label={FORFEIT_QUESTION}>
            <p className="bs-confirm-q">{FORFEIT_QUESTION}</p>
            <div className="bs-grid">
              {["예", "아니요"].map((t, i) => (
                <button key={t} className={i === sel ? "bs-btn on" : "bs-btn"} disabled={locked} onClick={() => (setSel(i), choose(i))}>
                  {i === sel ? "▶ " : ""}
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}
        {!result && shown === "party" && (
          <>
            {forced && !waiting && <p className="hint">쓰러진 포켓몬 대신 내보낼 포켓몬을 고르세요</p>}
            <div className="party-grid bs-party">
              {Array.from({ length: PARTY_SLOTS }, (_, i) => {
                const m = duel.me.party[i];
                return (
                  <PartyPanel
                    key={i}
                    c={m ? { speciesId: m.speciesId, nameKo: m.nameKo, level: m.level, hp: m.hp, maxHp: m.maxHp } : null}
                    lead={i === duel.me.active}
                    url={url}
                    state={i === sel ? "sel" : ""}
                    disabled={locked}
                    onClick={() => m && (setSel(i), choose(i))}
                  />
                );
              })}
            </div>
          </>
        )}
        <p className="hint bs-hint">
          {result
            ? `${aLabel()} · 클릭으로 닫기`
            : busy
              ? `${aLabel()} 로 빨리 넘기기`
              : waiting
                ? "상대를 기다리는 중…"
                : shown === "main"
                  ? `${dirLabel()}로 고르고 ${aLabel()}`
                  : forced
                    ? `${aLabel()} 선택`
                    : `${aLabel()} 선택 · ${bLabel()} 뒤로`}
        </p>
        {error && <p className="bs-err">{error}</p>}
      </div>
    </div>
  );
}
