import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { DexResponse } from "@kant/shared";
import { arrowOf, aLabel, bLabel, isA, isB, useControls } from "./keymap";
import { isTyping } from "./typing";
import { useUi } from "./ui";

const pad = (n: number) => String(n).padStart(3, "0");
const PAGE = 10;

/** 번호순 목록을 한 번에 몇 칸씩 건너뛸지(좌우 키). */
export function stepDex(sel: number, count: number, delta: number): number {
  return Math.min(count - 1, Math.max(0, sel + delta));
}

/** 도감: 아래 화면은 번호순 목록, 위 화면은 고른 포켓몬의 상세. ▲▼ 고르기, A 상세(▲▼ 로 이어서 넘김), B 뒤로. */
export function DexScreen({ version, onBack }: { version: number; onBack: () => void }) {
  useControls();
  const { setDexView } = useUi();
  const [data, setData] = useState<DexResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState(0);
  const [detail, setDetail] = useState(false);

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

  const entries = data?.entries ?? [];
  const cur = Math.min(sel, Math.max(0, entries.length - 1));
  const entry = entries[cur] ?? null;

  // 위 화면 맞추기. 화면을 나가면 필드로 돌아간다.
  useEffect(() => {
    setDexView(data ? { entry, detail, seen: data.seen, caught: data.caught, total: data.total } : null);
  }, [data, entry, detail, setDexView]);
  useEffect(() => () => setDexView(null), [setDexView]);

  const keys = useRef({ cur, count: entries.length, detail, onBack });
  keys.current = { cur, count: entries.length, detail, onBack };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const k = keys.current;
      const ak = arrowOf(e);
      if (ak === "ArrowUp" || ak === "ArrowDown") {
        e.preventDefault();
        setSel(stepDex(k.cur, k.count, ak === "ArrowDown" ? 1 : -1));
      } else if ((ak === "ArrowLeft" || ak === "ArrowRight") && !k.detail) {
        e.preventDefault();
        setSel(stepDex(k.cur, k.count, ak === "ArrowRight" ? PAGE : -PAGE));
      } else if (isA(e) && !e.repeat && k.count > 0) {
        e.preventDefault();
        setDetail(true);
      } else if (isB(e) && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        if (k.detail) setDetail(false);
        else k.onBack();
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
        <span>본 {data?.seen ?? 0} / 잡은 {data?.caught ?? 0}</span>
        <span className="dexbw-total">전체 {data?.total ?? 0}</span>
      </div>
      {failed && !data && <p className="dexbw-empty">도감을 불러오지 못했습니다</p>}
      <ul className="dexbw-list">
        {entries.map((e, i) => (
          <li key={e.id} ref={i === cur ? curRef : undefined}>
            <button
              className={i === cur ? "dexbw-row on" : "dexbw-row"}
              onClick={() => (i === cur ? setDetail(true) : setSel(i))}
            >
              <span className="dexbw-no">{pad(e.id)}</span>
              <i className={e.status === "caught" ? "dex-ball" : "dex-ball off"} />
              <span className="dexbw-name">{e.status === "unseen" ? "???" : e.nameKo}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="dexbw-foot">
        <span>{detail ? `${bLabel()} 목록으로 · ▲▼ 다음` : `${aLabel()} 자세히 · ◀▶ 10칸`}</span>
        <button className="dexbw-back" onClick={detail ? () => setDetail(false) : onBack} aria-label="돌아가기">✕ 돌아가기</button>
      </div>
    </div>
  );
}
