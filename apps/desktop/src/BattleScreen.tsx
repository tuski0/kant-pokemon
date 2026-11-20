import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { BattleEvent } from "@kant/battle";
import type { WildAction, WildBattleView, WildResponse } from "@kant/shared";
import { eventTexts, type TextCtx } from "./battleText";
import { useServerUrl } from "./hooks";
import { type BattleSession, useUi } from "./ui";
import "./battle.css";

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
const TYPE_KO: Record<number, string> = { 1: "노말", 2: "격투", 3: "비행", 4: "독", 5: "땅", 6: "바위", 7: "벌레", 8: "고스트", 9: "강철", 10: "불꽃", 11: "물", 12: "풀", 13: "전기", 14: "에스퍼", 15: "얼음", 16: "드래곤", 17: "악", 18: "페어리" };
const TYPE_COLOR: Record<number, string> = { 1: "#a8a878", 2: "#c03028", 3: "#a890f0", 4: "#a040a0", 5: "#e0c068", 6: "#b8a038", 7: "#a8b820", 8: "#705898", 9: "#b8b8d0", 10: "#f08030", 11: "#6890f0", 12: "#78c850", 13: "#f8d030", 14: "#f85888", 15: "#98d8d8", 16: "#7038f8", 17: "#705848", 18: "#ee99ac" };
const STEP_MS = 900;
const isAccept = (e: KeyboardEvent) => e.key === "Enter" || e.key === "z" || e.key === "Z";

/** 서버가 준 전투 상태에서 화면 표시용 값을 처음 만든다. */
export function startSession(view: WildBattleView): BattleSession {
  return {
    view,
    disp: {
      active: view.active,
      hp: view.player.map((m) => m.hp),
      status: view.player.map((m) => m.status),
      enemyHp: view.enemy.hp,
      enemyStatus: view.enemy.status,
      message: `야생의 ${view.enemy.nameKo}이(가) 나타났다!`.replace("이(가)", /[가-힣]$/.test(view.enemy.nameKo) && (view.enemy.nameKo.charCodeAt(view.enemy.nameKo.length - 1) - 0xac00) % 28 === 0 ? "가" : "이"),
    },
  };
}

function Bar({ hp, max }: { hp: number; max: number }) {
  const pct = Math.max(0, Math.min(100, (hp / Math.max(1, max)) * 100));
  const color = pct > 50 ? "#48c048" : pct > 20 ? "#e8c020" : "#e04040";
  return (
    <div className="bt-bar">
      <i style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

const STATUS_KO: Record<string, string> = { par: "마비", slp: "수면", frz: "얼음", brn: "화상", psn: "독", tox: "맹독" };

/** 위 화면: 전투 장면(상대는 오른쪽 위, 내 포켓몬은 왼쪽 아래)과 문장 상자. */
export function BattleTop({ session }: { session: BattleSession }) {
  const url = useServerUrl();
  const { view, disp } = session;
  const me = view.player[disp.active]!;
  return (
    <div className="bt-top">
      <div className="bt-field">
        <div className="bt-box bt-box-enemy">
          <div className="bt-name">
            {view.enemy.nameKo} <span>Lv.{view.enemy.level}</span>
          </div>
          <Bar hp={disp.enemyHp} max={view.enemy.maxHp} />
          {disp.enemyStatus && <span className="bt-status">{STATUS_KO[disp.enemyStatus] ?? disp.enemyStatus}</span>}
        </div>
        <img className="bt-enemy" key={`e${view.enemy.speciesId}`} src={`${url}/sprites/${view.enemy.speciesId}.png`} width={144} height={144} alt="" />
        <img className="bt-me" key={`p${me.speciesId}`} src={`${url}/sprites/back/${me.speciesId}.png`} width={192} height={192} alt="" />
        <div className="bt-box bt-box-me">
          <div className="bt-name">
            {me.nameKo} <span>Lv.{me.level}</span>
          </div>
          <Bar hp={disp.hp[disp.active] ?? 0} max={me.maxHp} />
          <div className="bt-hp">
            {disp.hp[disp.active] ?? 0}/{me.maxHp}
            {disp.status[disp.active] && <span className="bt-status">{STATUS_KO[disp.status[disp.active]!] ?? disp.status[disp.active]}</span>}
          </div>
        </div>
      </div>
      <div className="dialog bt-dialog">{disp.message}</div>
    </div>
  );
}

type Menu = "main" | "moves" | "party";

/** 아래 화면: 싸운다 / 가방 / 포켓몬 / 도망, 기술 고르기, 포켓몬 교체. 사건은 위 화면 문장으로 차례로 보여 준다. */
export function BattleScreen() {
  const { battle, setBattle } = useUi();
  const [menu, setMenu] = useState<Menu>("main");
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef(battle);
  sessionRef.current = battle;
  const skipRef = useRef<(() => void) | null>(null);
  const closeRef = useRef(false);

  const set = (fn: (d: BattleSession["disp"]) => BattleSession["disp"], view?: WildBattleView) => {
    const cur = sessionRef.current;
    if (!cur) return;
    const next = { view: view ?? cur.view, disp: fn(cur.disp) };
    sessionRef.current = next;
    setBattle(next);
  };
  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const t = setTimeout(resolve, ms);
      skipRef.current = () => {
        clearTimeout(t);
        resolve();
      };
    });

  /** 서버가 돌려준 사건을 하나씩 화면에 반영한다. */
  const play = async (res: WildResponse) => {
    const view = res.battle!;
    const events = res.events as BattleEvent[];
    const ctx: TextCtx = {
      nameOf: (side) => (side === 0 ? view.player[sessionRef.current!.disp.active]!.nameKo : view.enemy.nameKo),
      partyName: (i) => view.player[i]?.nameKo ?? "?",
      moveName: (id) => [...view.player, view.enemy].flatMap((p) => p.moves ?? []).find((m) => m.moveId === id)?.nameKo ?? "기술",
    };
    for (const ev of events) {
      if (ev.type === "damage" || ev.type === "heal" || ev.type === "residual") {
        set((d) => (ev.side === 0 ? { ...d, hp: d.hp.map((h, i) => (i === d.active ? ev.hp : h)) } : { ...d, enemyHp: ev.hp }));
      } else if (ev.type === "switch" && ev.side === 0) {
        set((d) => ({ ...d, active: ev.to }));
      } else if (ev.type === "status") {
        set((d) => (ev.side === 0 ? { ...d, status: d.status.map((s, i) => (i === d.active ? ev.status : s)) } : { ...d, enemyStatus: ev.status }));
      } else if (ev.type === "wake" || ev.type === "thaw") {
        set((d) => (ev.side === 0 ? { ...d, status: d.status.map((s, i) => (i === d.active ? null : s)) } : { ...d, enemyStatus: null }));
      }
      for (const text of eventTexts(ev, ctx)) {
        set((d) => ({ ...d, message: text }));
        await wait(STEP_MS);
      }
    }
    set((d) => ({ ...d, active: view.active, hp: view.player.map((m) => m.hp), status: view.player.map((m) => m.status), enemyHp: view.enemy.hp, enemyStatus: view.enemy.status }), view);
    if (view.result) {
      const text = view.result === "win" ? "전투에서 이겼다!" : view.result === "lose" ? "전투에서 졌다..." : view.result === "fled" ? "" : "무승부로 끝났다.";
      if (text) {
        set((d) => ({ ...d, message: text }));
        await wait(STEP_MS * 1.2);
      }
      closeRef.current = true;
      setBattle(null);
    }
  };

  const send = async (action: DistributiveOmit<WildAction, "turn">) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await invoke<WildResponse>("wild_action", { action: { ...action, turn: sessionRef.current!.view.turn } });
      await play(res);
      if (!closeRef.current) {
        setMenu(res.battle!.pending ? "party" : "main");
        setSel(0);
      }
    } catch (e) {
      setError(String(e) === "network" ? "서버에 연결할 수 없습니다" : String(e) === "stale_turn" ? "화면이 어긋나 새로 맞춥니다" : "그 행동은 할 수 없습니다");
      if (String(e) === "stale_turn") void invoke<{ battle: WildBattleView | null }>("wild_get").then((r) => (r.battle ? setBattle(startSession(r.battle)) : setBattle(null)));
    } finally {
      setBusy(false);
    }
  };

  const view = battle?.view;
  const me = view ? view.player[view.active] : undefined;
  // 처음 메뉴: 기절해서 교체해야 하는 상태로 이어받았으면 포켓몬 고르기
  useEffect(() => {
    if (view?.pending) setMenu("party");
  }, [view?.pending]);

  const items = !view
    ? []
    : menu === "main"
      ? ["싸운다", "가방", "포켓몬", "도망"]
      : menu === "moves"
        ? (me?.moves ?? []).map((m) => m.nameKo)
        : view.player.map((m) => m.nameKo);

  const choose = (i: number) => {
    if (!view || busy) return;
    if (menu === "main") {
      if (i === 0) {
        setMenu("moves");
        setSel(0);
      } else if (i === 1) setError("가방은 아직 쓸 수 없습니다");
      else if (i === 2) {
        setMenu("party");
        setSel(view.active);
      } else void send({ kind: "run" });
    } else if (menu === "moves") {
      void send({ kind: "move", slot: i });
    } else {
      const m = view.player[i];
      if (!m || m.hp <= 0) setError("쓰러진 포켓몬은 내보낼 수 없습니다");
      else if (i === view.active && !view.pending) setError("이미 나와 있습니다");
      else void send({ kind: "switch", to: i });
    }
  };
  const chooseRef = useRef(choose);
  chooseRef.current = choose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (busy) {
        if (isAccept(e) || e.key === " ") {
          e.preventDefault();
          skipRef.current?.();
        }
        return;
      }
      const n = items.length;
      const cols = menu === "main" ? 2 : 1;
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        setSel((s) => {
          let t = s;
          if (e.key === "ArrowLeft" && cols === 2) t = s % 2 === 1 ? s - 1 : s;
          else if (e.key === "ArrowRight" && cols === 2) t = s % 2 === 0 ? Math.min(n - 1, s + 1) : s;
          else if (e.key === "ArrowUp") t = Math.max(0, s - cols);
          else if (e.key === "ArrowDown") t = Math.min(n - 1, s + cols);
          return t;
        });
      } else if (isAccept(e) && !e.repeat) {
        e.preventDefault();
        chooseRef.current(sel);
      } else if ((e.key === "x" || e.key === "X" || e.key === "Escape") && menu !== "main" && !view?.pending) {
        e.preventDefault();
        setMenu("main");
        setSel(0);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, items.length, menu, sel, view?.pending]);

  if (!view || !me) return null;
  return (
    <div className="bs">
      {menu === "main" && (
        <div className="bs-grid">
          {items.map((t, i) => (
            <button key={t} className={i === sel ? "bs-btn on" : "bs-btn"} disabled={busy} onClick={() => (setSel(i), choose(i))}>
              {i === sel ? "▶ " : ""}
              {t}
            </button>
          ))}
        </div>
      )}
      {menu === "moves" && (
        <div className="bs-list">
          {(me.moves ?? []).map((m, i) => (
            <button key={m.moveId} className={i === sel ? "bs-move on" : "bs-move"} disabled={busy} onClick={() => (setSel(i), choose(i))}>
              <span className="bs-type" style={{ background: TYPE_COLOR[m.typeId] ?? "#999" }}>{TYPE_KO[m.typeId] ?? "?"}</span>
              <span className="bs-mname">{m.nameKo}</span>
              <span className="bs-pp">PP {m.pp}/{m.maxPp}</span>
            </button>
          ))}
        </div>
      )}
      {menu === "party" && (
        <div className="bs-list">
          {view.player.map((m, i) => (
            <button key={m.creatureId ?? i} className={i === sel ? "bs-move on" : "bs-move"} disabled={busy} onClick={() => (setSel(i), choose(i))}>
              <span className="bs-mname">{i === view.active ? "★ " : ""}{m.nameKo} Lv.{m.level}</span>
              <span className="bs-pp">{m.hp}/{m.maxHp}</span>
            </button>
          ))}
          {view.pending && <p className="hint">쓰러진 포켓몬 대신 내보낼 포켓몬을 고르세요</p>}
        </div>
      )}
      <p className="hint bs-hint">{busy ? "Enter 로 빨리 넘기기" : menu === "main" ? "화살표로 고르고 Enter" : "Enter 선택 · x 뒤로"}</p>
      {error && <p className="bs-err">{error}</p>}
    </div>
  );
}
