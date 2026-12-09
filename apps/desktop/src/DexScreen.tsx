import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { DexResponse } from "@kant/shared";
import { arrowOf, bLabel, isB, useControls } from "./keymap";
import { isTyping } from "./typing";
import { useUi } from "./ui";
import { countGen, cycleTab, filterGen, genTabs, tabLabel } from "./dexGen";

const pad = (n: number) => String(n).padStart(3, "0");
const PAGE = 10;

/** 번호순 목록을 한 번에 몇 칸씩 건너뛸지(좌우 키). */
export function stepDex(sel: number, count: number, delta: number): number {
  return Math.min(count - 1, Math.max(0, sel + delta));
}

/** 도감: 아래 화면은 번호순 목록, 위 화면은 고른 포켓몬의 상세(설명 문장까지 항상 보인다). ▲▼ 고르기, ◀▶ 10칸, B 뒤로. */
export function DexScreen({ version, onBack }: { version: number; onBack: () => void }) {
  useControls();
  const { setDexView } = useUi();
  const [data, setData] = useState<DexResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState(0);
  const [tab, setTab] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    invoke<DexResponse>("get_pokedex")
      .then((r) => alive && setData(r))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [version]);

  const all = data?.entries ?? [];
  const tabs = genTabs(all);
  const curTab = Math.min(tab, tabs.length - 1);
  const entries = filterGen(all, curTab);
  const counts = countGen(entries);
  const pickTab = (t: number) => {
    setTab(t);
    setSel(0);
  };
  const cur = Math.min(sel, Math.max(0, entries.length - 1));
  const entry = entries[cur] ?? null;

  // 위 화면 맞추기. 화면을 나가면 필드로 돌아간다.
  useEffect(() => {
    setDexView(data ? { entry, seen: counts.seen, caught: counts.caught, shinyCaught: counts.shinyCaught, total: counts.total } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, entry, curTab, setDexView]);
  useEffect(() => () => setDexView(null), [setDexView]);

  const keys = useRef({ cur, count: entries.length, onBack, tab: curTab, tabCount: tabs.length, pickTab });
  keys.current = { cur, count: entries.length, onBack, tab: curTab, tabCount: tabs.length, pickTab };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const k = keys.current;
      const ak = arrowOf(e);
      if (e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        if (k.tabCount > 1) k.pickTab(cycleTab(k.tab, k.tabCount, e.shiftKey ? -1 : 1));
      } else if (ak === "ArrowUp" || ak === "ArrowDown") {
        e.preventDefault();
        setSel(stepDex(k.cur, k.count, ak === "ArrowDown" ? 1 : -1));
      } else if (ak === "ArrowLeft" || ak === "ArrowRight") {
        e.preventDefault();
        setSel(stepDex(k.cur, k.count, ak === "ArrowRight" ? PAGE : -PAGE));
      } else if (isB(e) && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        k.onBack();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const curRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    curRef.current?.scrollIntoView({ block: "nearest" });
  }, [cur, data]);

  return (
    <div className="dexbw">
      <div className="dexbw-head">
        <span>본 {counts.seen} / 잡은 {counts.caught}{counts.shinyCaught ? ` / ★ ${counts.shinyCaught}` : ""}</span>
        <span className="dexbw-total">전체 {counts.total}</span>
      </div>
      {tabs.length > 1 && (
        <div className="dexbw-tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t} role="tab" aria-selected={t === curTab} className={t === curTab ? "dexbw-tab on" : "dexbw-tab"} onClick={() => pickTab(t)}>
              {tabLabel(t)}
            </button>
          ))}
        </div>
      )}
      {failed && !data && <p className="dexbw-empty">도감을 불러오지 못했습니다</p>}
      <ul className="dexbw-list">
        {entries.map((e, i) => (
          <li key={e.id} ref={i === cur ? curRef : undefined}>
            <button
              className={i === cur ? "dexbw-row on" : "dexbw-row"}
              onClick={() => setSel(i)}
            >
              <span className="dexbw-no">{pad(e.id)}</span>
              <i className={e.status === "caught" ? "dex-ball" : "dex-ball off"} />
              <span className="dexbw-name">{e.status === "unseen" ? "???" : e.nameKo}{e.shinyCaught ? <b className="shiny-star" title="이로치로 잡았다">★</b> : null}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="dexbw-foot">
        <span>▲▼ 고르기 · ◀▶ 10칸 · Tab 세대 · {bLabel()} 뒤로</span>
        <button className="dexbw-back" onClick={onBack} aria-label="돌아가기">✕ 돌아가기</button>
      </div>
    </div>
  );
}
