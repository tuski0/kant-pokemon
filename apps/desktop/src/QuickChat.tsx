import { useEffect, useRef, useState } from "react";
import { chatErrorText, clampBody, prepareBody, shouldSendOnEnter } from "./chat";
import { RECENT_MS, pruneRecentChat, setQuickOpen, visibleRecent, useChatOverlay } from "./chatOverlay";

const toast = (lines: string[]) => window.dispatchEvent(new CustomEvent("kant:toast", { detail: lines }));

/** 위 화면 아래쪽 가장자리에 겹쳐 보이는 최근 전체 채팅 줄(최대 3줄, 약 6초 뒤 흐려지며 사라진다). */
export function RecentChatLines() {
  const { recent } = useChatOverlay();
  const [now, setNow] = useState(() => Date.now());
  // 다음 줄이 사라질 때에 맞춰 한 번만 다시 그린다(주기적으로 돌지 않는다).
  useEffect(() => {
    if (recent.length === 0) return;
    const t = Date.now();
    setNow(t);
    const next = Math.min(...recent.map((l) => l.at + RECENT_MS)) - t;
    const timer = setTimeout(() => {
      pruneRecentChat();
      setNow(Date.now());
    }, Math.max(50, next + 20));
    return () => clearTimeout(timer);
  }, [recent]);
  const lines = visibleRecent(recent, now);
  if (lines.length === 0) return null;
  return (
    <div className="recent-chat" aria-hidden>
      {lines.map((l) => (
        <p key={l.id} className="recent-line" style={{ animationDelay: `${-Math.max(0, now - l.at)}ms` }}>
          <b>{l.name}</b> {l.body}
        </p>
      ))}
    </div>
  );
}

/** Enter 로 여는 한 줄 입력칸(전체 채팅 전용). Enter 전송 후 닫기, Esc 취소. */
export function QuickChatInput() {
  const { quickOpen, sender } = useChatOverlay();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (quickOpen) ref.current?.focus();
    else setDraft("");
  }, [quickOpen]);
  if (!quickOpen || !sender) return null;

  const close = () => {
    setQuickOpen(false);
    ref.current?.blur();
  };
  const submit = async () => {
    if (busy) return;
    if (draft.trim() === "") return close();
    const body = prepareBody(draft);
    if (body === null) return toast([chatErrorText("invalid_message")]);
    setBusy(true);
    const err = await sender(body);
    setBusy(false);
    if (err) {
      toast([err]);
      ref.current?.focus();
    } else {
      close();
    }
  };
  return (
    <div className="quick-chat">
      <span className="quick-chat-label">전체:</span>
      <input
        ref={ref}
        value={draft}
        placeholder="Enter 전송 · Esc 취소"
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setDraft(clampBody(e.target.value))}
        onKeyDown={(e) => {
          e.stopPropagation(); // 걷기·메뉴·전투 키가 같이 반응하지 않게 한다
          if (e.key === "Escape" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            close();
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (shouldSendOnEnter({ key: e.key, isComposing: e.nativeEvent.isComposing, keyCode: e.nativeEvent.keyCode, shiftKey: e.shiftKey })) void submit();
          }
        }}
      />
    </div>
  );
}
