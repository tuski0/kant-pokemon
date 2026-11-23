// 새 버전 알림 창. 위 화면에는 대화창(UpdateTop), 아래 화면에는 "지금 업데이트 / 나중에"(UpdateBottom).
// 대전 창과 같은 모양이다. 전투·대전·교환 중에는 숨겨 두었다가(blocked) 끝나면 보인다.
// 창이 떠 있는 동안 걷기·메뉴 키는 이 창이 먼저 받아서 막는다(글자 입력칸에 포커스가 있을 때는 건드리지 않는다).
import { useEffect, useState } from "react";
import { dirOf, isA, isB, isEnter } from "./keymap";
import { isTyping } from "./typing";
import { dismissUpdateError, installUpdate, postponeUpdate, useUpdateNotice } from "./updateNotice";

export const UPDATE_ROWS = ["지금 업데이트", "나중에"] as const;
export const ERROR_AUTO_CLOSE_MS = 7000;

export function UpdateTop({ blocked }: { blocked: boolean }) {
  const n = useUpdateNotice();
  if (blocked || n.kind === "none") return null;
  const text =
    n.kind === "ask"
      ? `새 버전(v${n.version})이 나왔습니다! 지금 업데이트할까요?`
      : n.kind === "downloading"
        ? `업데이트를 받는 중입니다…${n.pct === null ? "" : ` ${n.pct}%`} 다 받으면 앱이 다시 시작됩니다.`
        : `${n.msg}. 나중에 설정에서 다시 해 볼 수 있습니다.`;
  return (
    <div className="duel-top" role="status">
      <button className="duel-dialog" disabled={n.kind !== "error"} onClick={dismissUpdateError}>
        {text}
      </button>
    </div>
  );
}

export function UpdateBottom({ blocked }: { blocked: boolean }) {
  const n = useUpdateNotice();
  const [cursor, setCursor] = useState(0);
  const kind = blocked ? "none" : n.kind;

  useEffect(() => setCursor(0), [kind]);

  useEffect(() => {
    if (kind !== "error") return;
    const t = setTimeout(dismissUpdateError, ERROR_AUTO_CLOSE_MS);
    return () => clearTimeout(t);
  }, [kind]);

  const choose = (i: number) => {
    if (i === 0) void installUpdate();
    else postponeUpdate();
  };

  useEffect(() => {
    if (kind === "none") return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      // 이 창이 떠 있는 동안 다른 화면의 키 처리(걷기·메뉴·채팅)가 같이 반응하지 않게 먼저 받는다
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.repeat) return;
      if (kind === "ask") {
        const d = dirOf(e);
        if (d) setCursor((c) => (c + 1) % UPDATE_ROWS.length);
        else if (isA(e) || isEnter(e)) choose(cursor);
        else if (isB(e)) postponeUpdate();
      } else if (kind === "error") {
        if (isA(e) || isB(e) || isEnter(e)) dismissUpdateError();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  if (kind === "ask") {
    return (
      <div className="duel-bottom">
        <div className="duel-menu" role="menu">
          {UPDATE_ROWS.map((l, i) => (
            <button key={l} role="menuitem" className={i === cursor ? "duel-row duel-row-on" : "duel-row"} onMouseEnter={() => setCursor(i)} onClick={() => choose(i)}>
              {l}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (kind === "downloading") {
    return (
      <div className="duel-bottom">
        <div className="duel-menu">
          <div className="duel-menu-title">업데이트 받는 중…</div>
        </div>
      </div>
    );
  }
  return null;
}
