import { type ReactNode, useEffect, useRef, useState } from "react";
import { bLabel, dirOf, isA, isB, isEnter } from "./keymap";
import { isTyping } from "./typing";
import "./gamewin.css";

/** 4·5세대 메뉴 같은 줄 하나. choice = ◀▶ 로 값을 바꾸는 줄, action = 고르면 실행하는 줄, field = 글자 입력 줄. */
export type MenuRow =
  | {
      kind: "choice";
      id: string;
      label: string;
      value: string;
      /** dir: ◀ -1 / ▶ +1. wrap: z·클릭으로 넘길 때 끝에서 처음으로 돌아간다. */
      step: (dir: -1 | 1, wrap: boolean) => void;
    }
  | { kind: "action"; id: string; label: string; note?: string; run: () => void; disabled?: boolean }
  | {
      kind: "field";
      id: string;
      label: string;
      value: string;
      onChange: (v: string) => void;
      secret?: boolean;
      maxLength?: number;
    };

type Props = {
  title: string;
  /** 머리줄 오른쪽에 붙는 작은 글씨(예: "x 돌아가기"). onHeadClick 이 있으면 누를 수 있다. */
  headNote?: string;
  onHeadClick?: () => void;
  rows: MenuRow[];
  /** x·Esc·Backspace(글자 입력 중이 아닐 때). */
  onBack?: () => void;
  /** Enter 로 고르기: 로그인 화면은 true(Enter = 확인), 게임 안 화면은 false(Enter 는 전체 채팅 전용). */
  enterSelects?: boolean;
  /** 마지막 글자 칸에서 Enter 를 누르면 호출(로그인 제출). */
  onSubmit?: () => void;
  /** 처음 커서 위치. */
  initial?: number;
  children?: ReactNode;
};

/** 로그인·설정이 같이 쓰는 게임풍 메뉴 창: 테두리 창, ▶ 커서, 오른쪽 값, 키보드 조작. */
export function GameMenu({ title, headNote, onHeadClick, rows, onBack, enterSelects = false, onSubmit, initial = 0, children }: Props) {
  const [sel, setSel] = useState(Math.min(initial, Math.max(0, rows.length - 1)));
  const cur = Math.min(sel, Math.max(0, rows.length - 1));
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const curRef = useRef(cur);
  curRef.current = cur;
  const cbRef = useRef({ onBack, onSubmit, enterSelects });
  cbRef.current = { onBack, onSubmit, enterSelects };
  const listRef = useRef<HTMLUListElement>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const go = (to: number) => {
    const n = rowsRef.current.length;
    if (n === 0) return;
    setSel(((to % n) + n) % n);
  };
  const activate = (i: number, wrap: boolean) => {
    const r = rowsRef.current[i];
    if (!r) return;
    if (r.kind === "choice") r.step(1, wrap);
    else if (r.kind === "action" && !r.disabled) r.run();
  };

  // 커서가 글자 칸에 오면 그 칸에 바로 입력되게 하고, 보이는 곳으로 스크롤한다.
  const curId = rows[cur]?.id;
  const curKind = rows[cur]?.kind;
  useEffect(() => {
    if (!curId) return;
    if (curKind === "field") inputRefs.current[curId]?.focus();
    else if (isTyping(document.activeElement)) (document.activeElement as HTMLElement).blur();
    listRef.current?.querySelector<HTMLElement>(".gw-row.on")?.scrollIntoView?.({ block: "nearest" });
  }, [curId, curKind]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const rs = rowsRef.current;
      const i = curRef.current;
      const r = rs[i];
      if (!r) return;
      const typing = isTyping(e.target);
      const { onBack: back, onSubmit: submit, enterSelects: enter } = cbRef.current;
      // 글자 칸에 있을 때는 화살표 위·아래와 Enter 만 메뉴 조작이다(WASD·z·x 는 글자로 들어간다).
      if (typing) {
        if (e.code === "ArrowUp") { e.preventDefault(); go(i - 1); }
        else if (e.code === "ArrowDown") { e.preventDefault(); go(i + 1); }
        else if (e.code === "Enter" || e.code === "NumpadEnter") {
          if (e.repeat) return;
          e.preventDefault();
          if (rs[i + 1]?.kind === "field") go(i + 1);
          else if (submit) submit();
          else go(i + 1);
        }
        return;
      }
      const d = dirOf(e);
      if (d === "up") { e.preventDefault(); go(i - 1); }
      else if (d === "down") { e.preventDefault(); go(i + 1); }
      else if (d === "left" || d === "right") {
        if (r.kind === "choice") { e.preventDefault(); r.step(d === "left" ? -1 : 1, false); }
      } else if (e.repeat) return;
      else if (isA(e) || (enter && isEnter(e))) {
        e.preventDefault();
        activate(i, true);
      } else if (isB(e) && back) {
        e.preventDefault();
        back();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="gw">
      <div className="gw-head">
        <span>{title}</span>
        {headNote && (onHeadClick ? <button type="button" className="gw-headbtn" onClick={onHeadClick}>{headNote}</button> : <small>{headNote}</small>)}
      </div>
      <ul className="gw-list" ref={listRef} role="menu" aria-label={title}>
        {rows.map((r, i) => {
          const on = i === cur;
          if (r.kind === "field") {
            return (
              <li key={r.id} role="none">
                <label className={on ? "gw-row gw-text on" : "gw-row gw-text"} onMouseDown={() => setSel(i)}>
                  <span className="gw-label">{r.label}</span>
                  <input
                    ref={(el) => { inputRefs.current[r.id] = el; }}
                    className="gw-edit"
                    type={r.secret ? "password" : "text"}
                    value={r.value}
                    maxLength={r.maxLength}
                    onChange={(e) => r.onChange(e.target.value)}
                    onFocus={() => setSel(i)}
                    autoCapitalize="off"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label={r.label}
                  />
                </label>
              </li>
            );
          }
          const cls = ["gw-row", r.kind === "action" ? "act" : "choice", on ? "on" : "", r.kind === "action" && r.disabled ? "dim" : ""].filter(Boolean).join(" ");
          return (
            <li key={r.id} role="none">
              <button
                type="button"
                role="menuitem"
                className={cls}
                onMouseEnter={() => setSel(i)}
                onClick={() => { setSel(i); activate(i, true); }}
                disabled={r.kind === "action" && r.disabled}
              >
                <span className="gw-label">{r.label}</span>
                {r.kind === "choice" ? <span className="gw-val">{r.value}</span> : r.note ? <span className="gw-note">{r.note}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {children}
    </div>
  );
}

export const backHint = (): string => `${bLabel()} 돌아가기`;

/** 메뉴 아래의 짧은 안내 한 줄. */
export function MenuHint({ children }: { children: ReactNode }) {
  return <p className="gw-hint">{children}</p>;
}

/** 글자 입력이 없는 한 줄 안내 창(확인 중, 오류 등). */
export function NoticeWindow({ title, text, action }: { title: string; text: string; action?: { label: string; run: () => void } }) {
  return action ? (
    <GameMenu title={title} rows={[{ kind: "action", id: "act", label: action.label, run: action.run }]} enterSelects>
      <p className="gw-info">{text}</p>
    </GameMenu>
  ) : (
    <div className="gw">
      <div className="gw-head"><span>{title}</span></div>
      <p className="gw-info gw-note-only">{text}</p>
    </div>
  );
}
