import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CHANGELOG, type ChangelogEntry } from "./changelog";
import { bLabel, dirOf, isB, useControls } from "./keymap";
import { isTyping } from "./typing";
import "./gamewin.css";

/** ▲▼ 한 번에 스크롤하는 높이(px). */
export const SCROLL_STEP = 44;

/** 스크롤 위치를 한 단계 옮긴다(0 ~ 끝 사이로 묶는다). dir: 위 -1 / 아래 +1. */
export function scrollTarget(top: number, dir: -1 | 1, max: number): number {
  return Math.min(Math.max(0, max), Math.max(0, top + dir * SCROLL_STEP));
}

/** "v0.9.0" 같은 표시 글자. */
export const versionLabel = (v: string): string => `v${v.replace(/^v/i, "")}`;

/**
 * 설정 → 업데이트 내역: 버전별로 바뀐 점을 최신순으로 보여 준다.
 * ▲▼(또는 조작 방식의 위·아래 키)로 스크롤, B(x·Esc·Backspace)로 설정에 돌아간다. Enter 는 전체 채팅용이라 쓰지 않는다.
 */
export function ChangelogScreen({ onBack, entries = CHANGELOG }: { onBack: () => void; entries?: ChangelogEntry[] }) {
  useControls();
  const [current, setCurrent] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const backRef = useRef(onBack);
  backRef.current = onBack;

  useEffect(() => {
    let alive = true;
    invoke<string>("get_app_version")
      .then((v) => alive && setCurrent(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || isTyping(e.target)) return;
      const d = dirOf(e);
      if (d === "up" || d === "down") {
        e.preventDefault();
        const el = listRef.current;
        if (el) el.scrollTop = scrollTarget(el.scrollTop, d === "up" ? -1 : 1, el.scrollHeight - el.clientHeight);
      } else if (!e.repeat && isB(e)) {
        e.preventDefault();
        backRef.current();
      }
    };
    // capture: Game 의 "Esc = 홈으로" 처리보다 먼저 받아서 설정으로만 돌아가게 한다.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const cur = current ? versionLabel(current) : null;
  return (
    <div className="gw cl">
      <div className="gw-head">
        <span>업데이트 내역</span>
        <button type="button" className="gw-headbtn" onClick={onBack}>{`${bLabel()} 돌아가기`}</button>
      </div>
      {cur && <p className="cl-now">지금 버전 <b>{cur}</b></p>}
      <div className="cl-list" ref={listRef} tabIndex={-1} aria-label="버전별 업데이트 내역">
        {entries.map((en) => {
          const isCur = cur !== null && versionLabel(en.version) === cur;
          return (
            <section key={en.version} className={isCur ? "cl-ver cur" : "cl-ver"}>
              <h3>
                {versionLabel(en.version)}
                {en.date && <small>{en.date}</small>}
                {isCur && <em>지금 버전</em>}
              </h3>
              <ul>
                {en.items.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <p className="gw-hint">▲▼ 스크롤 · {bLabel()} 돌아가기</p>
    </div>
  );
}
