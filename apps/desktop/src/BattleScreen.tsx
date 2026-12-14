import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { BattleEvent } from "@kant/battle";
import { SHOP_CATEGORIES, SHOP_ITEMS, spriteKey, type TrainerRewardEvent, type WildAction, type WildBattleView, type WildResponse } from "@kant/shared";
import { PartyPanel } from "./PartyPanel";
import { PARTY_SLOTS, movePanel } from "./party";
import { clsKo, moveGridNext, statText } from "./battleMoves";
import { eventTexts, type TextCtx } from "./battleText";
import { useServerUrl } from "./hooks";
import { ShinyMark, spriteRoot } from "./shiny";
import { aLabel, arrowOf, bLabel, dirLabel, isA, isB, useControls } from "./keymap";
import { playCry, sfx, startBgm, stopBgm } from "./sound";
import { BattleFxLayer } from "./BattleFx";
import { QUAKE, fxKindFor } from "./fxKinds";
import { type BattleSession, useUi } from "./ui";
import type { FxCall } from "./fxKinds";
import "./battle.css";
import { isTyping } from "./typing";
import { foeSendOutText, mainMenuItems, rewardLines, trainerIntro } from "./trainerBattle";

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
export const TYPE_KO: Record<number, string> = { 1: "노말", 2: "격투", 3: "비행", 4: "독", 5: "땅", 6: "바위", 7: "벌레", 8: "고스트", 9: "강철", 10: "불꽃", 11: "물", 12: "풀", 13: "전기", 14: "에스퍼", 15: "얼음", 16: "드래곤", 17: "악", 18: "페어리" };
export const TYPE_COLOR: Record<number, string> = { 1: "#a8a878", 2: "#c03028", 3: "#a890f0", 4: "#a040a0", 5: "#e0c068", 6: "#b8a038", 7: "#a8b820", 8: "#705898", 9: "#b8b8d0", 10: "#f08030", 11: "#6890f0", 12: "#78c850", 13: "#f8d030", 14: "#f85888", 15: "#98d8d8", 16: "#7038f8", 17: "#705848", 18: "#ee99ac" };
const STEP_MS = 900;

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
      fx: { me: "fx-enter", enemy: "fx-enter-enemy", mk: 0, ek: 0 },
      effect: null,
      message: view.trainer ? trainerIntro(view.trainer.nameKo) : `야생의 ${view.enemy.nameKo}이(가) 나타났다!`.replace("이(가)", /[가-힣]$/.test(view.enemy.nameKo) && (view.enemy.nameKo.charCodeAt(view.enemy.nameKo.length - 1) - 0xac00) % 28 === 0 ? "가" : "이"),
    },
  };
}

/** 움직이는 그림(5세대 블랙·화이트 GIF)을 그림 크기 그대로 정수 배로 키워 그린다. 없으면 정지 그림, 그것도 없으면 다음 그림(앞모습)으로 대신한다. */
function BtSprite({ sources, scales, className, maxH, flipFrom = 99 }: { sources: string[]; scales: number[]; className: string; maxH: number; flipFrom?: number }) {
  const [i, setI] = useState(0);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const k = scales[Math.min(i, scales.length - 1)]!;
  return (
    <img
      className={className}
      src={sources[Math.min(i, sources.length - 1)]}
      onLoad={(e) => {
        const nh = e.currentTarget.naturalHeight;
        const kk = Math.min(k, maxH / nh); // 장면(위 화면)이 낮아서 키가 큰 포켓몬은 칸에 맞춰 줄인다
        setSize({ w: e.currentTarget.naturalWidth * kk, h: nh * kk });
      }}
      onError={() => setI((n) => Math.min(n + 1, sources.length - 1))}
      style={size ? { width: size.w, height: size.h, ...(i >= flipFrom ? { transform: "scaleX(-1)" } : {}) } : { visibility: "hidden" }}
      alt=""
    />
  );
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
  const foe = disp.enemyShown ?? view.enemy; // 트레이너가 다음 포켓몬을 내보내는 동안은 새 상대를 보인다
  return (
    <div className="bt-top">
      <div className="bt-field">
        <div className="bt-box bt-box-enemy">
          <div className="bt-name">
            {foe.nameKo}<ShinyMark shiny={foe.shiny} /> <span>Lv.{foe.level}</span>
          </div>
          <Bar hp={disp.enemyHp} max={foe.maxHp} />
          {view.trainer && <div style={{ fontSize: 10, marginTop: 2 }}>남은 포켓몬 {view.trainer.remaining}</div>}
          {disp.enemyStatus && <span className="bt-status">{STATUS_KO[disp.enemyStatus] ?? disp.enemyStatus}</span>}
        </div>
        <BattleFxLayer fx={session.disp.effect} url={url} />
        <div className="bt-slot bt-slot-enemy">
          <div className="bt-platform" />
          {url && <BtSprite
            key={`e${foe.speciesId}${foe.form ?? ""}${foe.shiny ? "s" : ""}-${disp.fx.ek}`}
            className={`bt-spr ${disp.fx.enemy}`}
            sources={[`${url}${spriteRoot(foe.shiny)}/animated/${spriteKey(foe.speciesId, foe.form)}.gif`, `${url}${spriteRoot(foe.shiny)}/${spriteKey(foe.speciesId, foe.form)}.png`]}
            scales={[2, 1.5]}
            maxH={82}
          />}
        </div>
        <div className="bt-slot bt-slot-me">
          <div className="bt-platform bt-platform-me" />
          {url && <BtSprite
            key={`p${me.speciesId}${me.form ?? ""}${me.shiny ? "s" : ""}-${disp.fx.mk}`}
            className={`bt-spr ${disp.fx.me}`}
            sources={[`${url}${spriteRoot(me.shiny)}/animated/back/${spriteKey(me.speciesId, me.form)}.gif`, `${url}${spriteRoot(me.shiny)}/back/${spriteKey(me.speciesId, me.form)}.png`, `${url}${spriteRoot(me.shiny)}/${spriteKey(me.speciesId, me.form)}.png`]}
            scales={[3, 2, 1.5]}
            maxH={108}
            flipFrom={2}
          />}
        </div>
        <div className="bt-box bt-box-me">
          <div className="bt-name">
            {me.nameKo}<ShinyMark shiny={me.shiny} /> <span>Lv.{me.level}</span>
          </div>
          <Bar hp={disp.hp[disp.active] ?? 0} max={me.maxHp} />
          <div className="bt-hp">
            {disp.hp[disp.active] ?? 0}/{me.maxHp}
            {disp.status[disp.active] && <span className="bt-status">{STATUS_KO[disp.status[disp.active]!] ?? disp.status[disp.active]}</span>}
          </div>
        </div>
      </div>
      {session.moveHint ? (
        <div className="dialog bt-dialog bt-moveinfo">
          <span className="bs-type" style={{ background: TYPE_COLOR[session.moveHint.typeId] ?? "#999" }}>{TYPE_KO[session.moveHint.typeId] ?? "?"}</span>
          <b>{session.moveHint.nameKo}</b>
          <span>{clsKo(session.moveHint.cls)}</span>
          <span>위력 {statText(session.moveHint.power)}</span>
          <span>명중 {statText(session.moveHint.accuracy)}</span>
          <span>PP {session.moveHint.pp}/{session.moveHint.maxPp}</span>
        </div>
      ) : (
        <div className="dialog bt-dialog">{disp.message}</div>
      )}
    </div>
  );
}

type Menu = "main" | "moves" | "party" | "bag" | "target";

/** 아래 화면: 싸운다 / 가방 / 포켓몬 / 도망, 기술 고르기, 포켓몬 교체. 사건은 위 화면 문장으로 차례로 보여 준다. */
export function BattleScreen() {
  useControls();
  const { battle, setBattle } = useUi();
  const url = useServerUrl();
  const [menu, setMenu] = useState<Menu>("main");
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expPopup, setExpPopup] = useState<{ name: string; exp: number; level: number | null }[] | null>(null);
  // 경험치 팝업: A 키·클릭·3.5초 뒤에 닫히고, 닫힐 때까지 다음 장면으로 넘어가지 않는다.
  const showExp = (rows: { name: string; exp: number; level: number | null }[]) =>
    new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        skipRef.current = null;
        setExpPopup(null);
        resolve();
      };
      const timer = setTimeout(finish, 3500);
      skipRef.current = finish;
      sfx("exp");
      setExpPopup(rows);
    });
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
    // 지금 앞에 나와 있는 상대 이름(트레이너가 포켓몬을 바꾸면 따라 바뀐다). 보내기 전 화면의 상대부터 시작한다.
    let foeName = (sessionRef.current!.disp.enemyShown ?? sessionRef.current!.view.enemy).nameKo;
    const ctx: TextCtx = {
      nameOf: (side) => (side === 0 ? view.player[sessionRef.current!.disp.active]!.nameKo : foeName),
      partyName: (i) => view.player[i]?.nameKo ?? "?",
      moveName: (id) => [...view.player, view.enemy].flatMap((p) => p.moves ?? []).find((m) => m.moveId === id)?.nameKo ?? "기술",
    };
    let effectK = 0;
    const effect = (e: DistributiveOmit<FxCall, "k">) => set((d) => ({ ...d, effect: { ...e, k: ++effectK + Date.now() } as FxCall }));
    const fx = (side: 0 | 1, cls: string) => set((d) => ({ ...d, fx: side === 0 ? { ...d.fx, me: cls, mk: d.fx.mk + 1 } : { ...d.fx, enemy: cls, ek: d.fx.ek + 1 } }));
    // 이번 전투에서 포켓몬마다 얻은 경험치(이겼을 때 팝업으로 보여 준다)
    const gains = new Map<string, { name: string; exp: number; level: number | null }>();
    for (const ev of events) {
      if (ev.type === "exp") {
        const g = gains.get(ev.creatureId) ?? { name: ev.nameKo, exp: 0, level: null };
        gains.set(ev.creatureId, { ...g, exp: g.exp + ev.amount });
      } else if (ev.type === "levelup") {
        const g = gains.get(ev.creatureId) ?? { name: ev.nameKo, exp: 0, level: null };
        gains.set(ev.creatureId, { ...g, level: ev.level });
      }
      if (ev.type === "move") {
        const mv = [...view.player, view.enemy].flatMap((p) => p.moves ?? []).find((m) => m.moveId === ev.moveId);
        const style = mv ? fxKindFor(mv) : "contact";
        if (style === "contact") fx(ev.side, ev.side === 0 ? "fx-attack-me" : "fx-attack-enemy");
        effect({ kind: "attack", from: ev.side, typeId: mv?.typeId ?? 1, style, quake: mv ? QUAKE.has(mv.identifier) : false });
      } else if (ev.type === "stage") {
        effect({ kind: "stage", on: ev.side, up: ev.change > 0 });
        sfx(ev.change > 0 ? "statUp" : "statDown");
      } else if (ev.type === "status") {
        effect({ kind: "ailment", on: ev.side, status: ev.status });
        sfx("status");
      } else if (ev.type === "heal") {
        effect({ kind: "heal", on: ev.side });
        sfx("heal");
      } else if (ev.type === "item") {
        set((d) => ({ ...d, hp: d.hp.map((h, i) => (i === ev.index ? ev.hp : h)), status: d.status.map((st, i) => (i === ev.index ? ev.status : st)) }));
        sfx("heal");
        if (ev.index === sessionRef.current!.disp.active) effect({ kind: "heal", on: 0 });
      } else if (ev.type === "ball") {
        effect({ kind: "throw", item: ev.item });
        sfx("throw");
      } else if (ev.type === "shake") {
        fx(1, "fx-capture"); // 상대가 볼 속으로 빨려 들어간다
        await wait(500);
        for (let n = 0; n < ev.times; n++) {
          effect({ kind: "ballshake", times: 1 });
          sfx("click");
          await wait(900);
        }
        if (ev.times === 0) await wait(400);
      } else if (ev.type === "caught") {
        effect({ kind: "caught" });
        sfx("caught");
      } else if (ev.type === "broke") {
        effect({ kind: "broke" });
        fx(1, "fx-enter-enemy");
        sfx("pop");
      }
      else if (ev.type === "damage") {
        fx(ev.side, "fx-hit");
        if (ev.crit || ev.effectiveness > 1) effect({ kind: "shake" });
        sfx(ev.crit ? "crit" : ev.effectiveness > 1 ? "super" : ev.effectiveness < 1 ? "weak" : "hit");
      } else if (ev.type === "miss") sfx("miss");
      else if (ev.type === "faint") {
        fx(ev.side, "fx-faint");
        sfx("faint");
      } else if (ev.type === "exp") sfx("exp");
      else if (ev.type === "levelup") sfx("levelUp");
      else if (ev.type === "run") sfx("run");
      else if (ev.type === "switch" && ev.side === 0) {
        fx(0, "fx-enter");
        playCry(url, view.player[ev.to]?.speciesId ?? 0);
      } else if (ev.type === "switch" && ev.side === 1 && view.trainer) {
        // 상대 트레이너가 다음 포켓몬을 내보낸다: 그림·이름·체력 막대를 새 포켓몬으로 바꾼다(서버 응답의 상대가 이미 새 포켓몬이다).
        foeName = view.enemy.nameKo;
        set((d) => ({ ...d, enemyShown: view.enemy, enemyHp: view.enemy.hp, enemyStatus: view.enemy.status, fx: { ...d.fx, enemy: "fx-enter-enemy", ek: d.fx.ek + 1 } }));
        playCry(url, view.enemy.speciesId);
      }
      if (ev.type === "disobey" && ev.kind === "hurt") {
        fx(ev.side, "fx-hit");
        sfx("hit");
      }
      if (ev.type === "damage" || ev.type === "heal" || ev.type === "residual" || (ev.type === "disobey" && ev.hp !== undefined)) {
        set((d) => (ev.side === 0 ? { ...d, hp: d.hp.map((h, i) => (i === d.active ? ev.hp! : h)) } : { ...d, enemyHp: ev.hp! }));
      } else if (ev.type === "switch" && ev.side === 0) {
        set((d) => ({ ...d, active: ev.to }));
      } else if (ev.type === "status") {
        set((d) => (ev.side === 0 ? { ...d, status: d.status.map((s, i) => (i === d.active ? ev.status : s)) } : { ...d, enemyStatus: ev.status }));
      } else if (ev.type === "wake" || ev.type === "thaw") {
        set((d) => (ev.side === 0 ? { ...d, status: d.status.map((s, i) => (i === d.active ? null : s)) } : { ...d, enemyStatus: null }));
      }
      const texts = ev.type === "switch" && ev.side === 1 && view.trainer ? [foeSendOutText(view.trainer.nameKo, view.enemy.nameKo)] : (eventTexts(ev, ctx) ?? []); // 알 수 없는 사건(reward 등)은 문장이 없다
      for (const text of texts) {
        set((d) => ({ ...d, message: text }));
        await wait(STEP_MS);
      }
    }
    set((d) => ({ ...d, enemyShown: undefined, active: view.active, hp: view.player.map((m) => m.hp), status: view.player.map((m) => m.status), enemyHp: view.enemy.hp, enemyStatus: view.enemy.status }), view);
    if (view.result) {
      const text = view.result === "win" ? "전투에서 이겼다!" : view.result === "lose" ? "전투에서 졌다..." : view.result === "fled" || view.result === "caught" ? "" : "무승부로 끝났다.";
      if (text) {
        set((d) => ({ ...d, message: text }));
        await wait(STEP_MS * 1.2);
      }
      if (view.result === "win" && gains.size > 0) await showExp([...gains.values()]);
      // 관장을 이기면 뱃지·입력 횟수·비전머신 보상을 한 줄씩 보여 준다(A 로 넘김).
      const reward = (res.events as { type?: string }[]).find((e) => e.type === "reward") as TrainerRewardEvent | undefined;
      if (view.result === "win" && reward) {
        for (const line of rewardLines(reward)) {
          sfx("levelUp");
          set((d) => ({ ...d, message: line }));
          await new Promise<void>((resolve) => {
            skipRef.current = () => {
              skipRef.current = null;
              resolve();
            };
          });
        }
      }
      closeRef.current = true;
      setBattle(null);
      // 전멸: 마지막에 들른 포켓몬센터로 순간이동한다(회복은 서버가 이미 했다).
      if (view.result === "lose") window.dispatchEvent(new CustomEvent("kant:whiteout"));
      else {
        // 이번 전투에서 레벨이 오른 포켓몬: 레벨 진화가 가능하면 필드로 돌아가기 전에 진화 장면을 보여 준다(Game 이 받는다).
        const ids = events.filter((e) => e.type === "levelup").map((e) => (e as { creatureId: string }).creatureId);
        if (ids.length > 0) window.dispatchEvent(new CustomEvent("kant:battle-levelups", { detail: ids }));
      }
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
  // 전투가 시작되면 배경음악과 상대의 울음소리, 끝나면 음악을 멈춘다.
  const enemyId = view?.enemy.speciesId;
  useEffect(() => {
    startBgm(url, "battle");
    return () => stopBgm();
  }, [url]);
  useEffect(() => {
    if (enemyId) playCry(url, enemyId);
  }, [url, enemyId]);
  // 처음 메뉴: 기절해서 교체해야 하는 상태로 이어받았으면 포켓몬 고르기
  useEffect(() => {
    if (view?.pending) setMenu("party");
  }, [view?.pending]);

  // 전투 가방: 볼과 회복 물건. 볼은 바로 던지고, 회복 물건은 누구에게 쓸지 고른다.
  // 상점과 같은 종류로 나눈다(볼·회복약·상태 회복). 좌우로 종류를 넘기고 위아래로 물건을 고른다.
  const BAG_CATS = SHOP_CATEGORIES.filter((c) => (c.id === "ball" && !view?.trainer) || c.id === "heal" || c.id === "status");
  const [bagCat, setBagCat] = useState(0);
  const catOf = (item: string) => (SHOP_ITEMS.find((i) => i.id === item) as { cat: string } | undefined)?.cat;
  const allBag = view ? [...view.balls.map((b) => ({ ...b, kind: "ball" as const })), ...view.healItems.map((b) => ({ ...b, kind: "heal" as const }))] : [];
  const bagEntries = allBag.filter((b) => catOf(b.item) === BAG_CATS[bagCat]!.id);
  const [pendingItem, setPendingItem] = useState<string | null>(null);
  const items = !view
    ? []
    : menu === "main"
      ? mainMenuItems(view)
      : menu === "moves"
        ? (me?.moves ?? []).map((m) => m.nameKo)
        : menu === "bag"
          ? bagEntries.map((b) => b.nameKo)
          : view.player.map((m) => m.nameKo);

  const choose = (i: number) => {
    if (!view || busy) return;
    if (menu === "main") {
      if (i === 0) {
        setMenu("moves");
        setSel(0);
      } else if (i === 1) {
        if (allBag.length === 0) setError("쓸 수 있는 물건이 없습니다. 상점에서 살 수 있습니다");
        else {
          setBagCat(Math.max(0, BAG_CATS.findIndex((c) => allBag.some((b) => catOf(b.item) === c.id))));
          setMenu("bag");
          setSel(0);
        }
      }
      else if (i === 2) {
        setMenu("party");
        setSel(view.active);
      } else void send({ kind: "run" });
    } else if (menu === "moves") {
      void send({ kind: "move", slot: i });
    } else if (menu === "bag") {
      const b = bagEntries[i];
      if (!b) return;
      if (b.kind === "ball") void send({ kind: "ball", item: b.item });
      else {
        setPendingItem(b.item);
        setMenu("target");
        setSel(view.active);
      }
    } else if (menu === "target") {
      if (pendingItem && view.player[i]) {
        const item = pendingItem;
        setPendingItem(null);
        void send({ kind: "item", item, target: i });
      }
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
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (busy) {
        if (isA(e) || e.key === " ") {
          e.preventDefault();
          skipRef.current?.();
        }
        return;
      }
      const ak = arrowOf(e);
      const n = menu === "target" ? (view?.player.length ?? 0) : items.length;
      const cols = menu === "main" || menu === "party" ? 2 : 1;
      if (menu === "bag" && (ak === "ArrowLeft" || ak === "ArrowRight")) {
        e.preventDefault();
        sfx("select");
        setBagCat((c) => (c + (ak === "ArrowRight" ? 1 : -1) + BAG_CATS.length) % BAG_CATS.length);
        setSel(0);
        return;
      }
      if (menu === "party" && ak) {
        // 파티 화면과 같은 2열×3줄 패널 이동(빈 칸은 건너뛰지 않고 멈춘다)
        e.preventDefault();
        sfx("select");
        setSel((s) => {
          const t = movePanel(s, ak);
          return t < (view?.player.length ?? 0) ? t : s;
        });
        return;
      }
      if (menu === "moves" && ak) {
        // 5세대식 2×2 기술 버튼 이동(빈 칸으로는 가지 않는다)
        e.preventDefault();
        sfx("select");
        setSel((s) => moveGridNext(s, ak, items.length));
        return;
      }
      if (ak) {
        e.preventDefault();
        sfx("select");
        setSel((s) => {
          let t = s;
          if (ak === "ArrowLeft" && cols === 2) t = s % 2 === 1 ? s - 1 : s;
          else if (ak === "ArrowRight" && cols === 2) t = s % 2 === 0 ? Math.min(n - 1, s + 1) : s;
          else if (ak === "ArrowUp") t = Math.max(0, s - cols);
          else if (ak === "ArrowDown") t = Math.min(n - 1, s + cols);
          return t;
        });
      } else if (isA(e) && !e.repeat) {
        e.preventDefault();
        chooseRef.current(sel);
      } else if (isB(e) && menu !== "main" && !view?.pending) {
        e.preventDefault();
        setMenu("main");
        setSel(0);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, items.length, menu, sel, view?.pending, bagCat]);

  // 기술 고르기: 커서를 올린 기술을 위 화면 정보창에 알린다(메뉴를 벗어나거나 진행 중이면 지운다).
  const hintMove = menu === "moves" && !busy ? (me?.moves?.[sel] ?? null) : null;
  useEffect(() => {
    const cur = sessionRef.current;
    if (!cur || (cur.moveHint ?? null) === hintMove) return;
    const next = { ...cur, moveHint: hintMove };
    sessionRef.current = next;
    setBattle(next);
  }, [hintMove]);

  // 고른 줄이 목록 밖이면 그 목록 안에서만 스크롤한다.
  useEffect(() => {
    document.querySelector(".bs-list .bs-move.on")?.scrollIntoView({ block: "nearest" });
  }, [sel, menu, bagCat]);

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
        <>
          <div className="bs-moves">
            {(me.moves ?? []).map((m, i) => (
              <button
                key={m.moveId}
                className={`bs-mv${i === sel ? " on" : ""}${m.pp <= 0 ? " empty" : ""}`}
                style={{ background: TYPE_COLOR[m.typeId] ?? "#999" }}
                disabled={busy}
                onClick={() => (setSel(i), choose(i))}
              >
                <span className="bs-mv-type">{TYPE_KO[m.typeId] ?? "?"}</span>
                <span className="bs-mv-name">{m.nameKo}</span>
                <span className="bs-mv-pp">PP {m.pp}/{m.maxPp}</span>
              </button>
            ))}
          </div>
          <button className="bs-cancel" disabled={busy} onClick={() => (setMenu("main"), setSel(0))}>
            취소
          </button>
        </>
      )}
      {menu === "target" && (
        <div className="bs-list">
          <p className="hint">누구에게 쓸까요?</p>
          {view.player.map((m, i) => (
            <button key={m.creatureId ?? i} className={i === sel ? "bs-move on" : "bs-move"} disabled={busy} onClick={() => (setSel(i), choose(i))}>
              <span className="bs-mname">{m.nameKo} Lv.{m.level}</span>
              <span className="bs-pp">{m.hp}/{m.maxHp}{m.status ? ` · ${STATUS_KO[m.status] ?? m.status}` : ""}</span>
            </button>
          ))}
        </div>
      )}
      {menu === "bag" && (
        <div className="bs-tabs" role="tablist">
          {BAG_CATS.map((c, i) => (
            <button key={c.id} role="tab" aria-selected={i === bagCat} className={i === bagCat ? "shop-tab on" : "shop-tab"} onClick={() => (setBagCat(i), setSel(0))}>
              {c.nameKo}
            </button>
          ))}
        </div>
      )}
      {menu === "bag" && (
        <div className="bs-list">
          {bagEntries.length === 0 && <p className="hint">이 종류의 물건이 없습니다</p>}
          {bagEntries.map((b, i) => (
            <button key={b.item} className={i === sel ? "bs-move on" : "bs-move"} disabled={busy} onClick={() => (setSel(i), choose(i))}>
              {url && <img src={`${url}/sprites/items/${b.item}.png`} width={24} height={24} alt="" style={{ imageRendering: "pixelated" }} onError={(e) => ((e.currentTarget.style.visibility = "hidden"))} />}
              <span className="bs-mname">{b.nameKo}</span>
              <span className="bs-pp">×{b.count}</span>
            </button>
          ))}
        </div>
      )}
      {menu === "party" && (
        <>
          {view.pending && <p className="hint">쓰러진 포켓몬 대신 내보낼 포켓몬을 고르세요</p>}
          <div className="party-grid bs-party">
            {Array.from({ length: PARTY_SLOTS }, (_, i) => {
              const m = view.player[i];
              return (
                <PartyPanel
                  key={i}
                  c={m ? { speciesId: m.speciesId, nameKo: m.nameKo, level: m.level, hp: m.hp, maxHp: m.maxHp, shiny: m.shiny, form: m.form } : null}
                  lead={i === view.active}
                  url={url}
                  state={i === sel ? "sel" : ""}
                  disabled={busy}
                  onClick={() => m && (setSel(i), choose(i))}
                />
              );
            })}
          </div>
        </>
      )}
      {expPopup && (
        <div className="exp-popup" role="status" onClick={() => skipRef.current?.()}>
          <strong>경험치를 얻었다!</strong>
          {expPopup.map((r) => (
            <p key={r.name}>
              {r.name} <b>+{r.exp.toLocaleString()} EXP</b>
              {r.level !== null ? <em> ▲ Lv.{r.level}</em> : null}
            </p>
          ))}
          <small>{aLabel()} · 클릭으로 닫기</small>
        </div>
      )}
      <p className="hint bs-hint">{busy ? `${aLabel()} 로 빨리 넘기기` : menu === "main" ? `${dirLabel()}로 고르고 ${aLabel()}` : `${aLabel()} 선택 · ${bLabel()} 뒤로`}</p>
      {error && <p className="bs-err">{error}</p>}
    </div>
  );
}
