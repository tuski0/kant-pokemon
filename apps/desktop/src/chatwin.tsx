// 작은 채팅 창: 플로팅 포켓몬 창을 누르면 Rust(chatwin.rs)가 열고 어느 대화인지 알려 준다.
// 내역은 기존 채팅 API(`chat_call`)로 불러오고, 새 글은 Rust 가 전달하는 `chat-event` 로 붙인다. 게임 창이 숨겨져 있어도 동작한다.
import { StrictMode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ChatListResponse, ChatMessage, ChatPlayersResponse, ChatSendResponse } from "@kant/shared";
import { buildChatRows, chatErrorText, clampBody, isMine, mergeMessages, prepareBody, shouldSendOnEnter } from "./chat";
import {
  type ChatTarget, badgeText, belongsToConversation, buildTabs, chatPlaceholder, chatTitle, sameTarget, type UnreadSnapshot, conversationPath, latestPath, nextZoom, olderPath, parseZoom, resolvePeerLoginId,
} from "./chatWindow";
import { installKeyCounter } from "./keycount";
import "./chatwin.css";

installKeyCounter();

// 글자 크기: Cmd(Mac)/Ctrl(Windows) + + / - / 0. 이 기기에만 기억한다.
const ZOOM_KEY = "kant-chatwin-zoom";
let zoom = 1;
try {
  zoom = parseZoom(localStorage.getItem(ZOOM_KEY));
} catch {
  /* 저장소를 못 쓰면 기본 배율 */
}
const applyZoom = () => document.documentElement.style.setProperty("--cw-zoom", String(zoom));
applyZoom();
window.addEventListener("keydown", (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.isComposing) return;
  const next = nextZoom(zoom, e.key);
  if (next === null) return;
  e.preventDefault();
  zoom = next;
  applyZoom();
  try {
    localStorage.setItem(ZOOM_KEY, String(zoom));
  } catch {
    /* 저장 실패는 무시 */
  }
});

const call = <T,>(method: "GET" | "POST" | "PUT", path: string, body?: unknown) =>
  invoke<T>("chat_call", { method, path, body: body ?? null });

type Status = "idle" | "loading" | "ready" | "error" | "nopeer";
type ChatEvent = { type: "chat_global" | "chat_dm"; message: ChatMessage };

/** 오른쪽 아래 손잡이를 끌어 창 크기를 바꾼다(macOS 는 테두리 없는 창의 기본 크기 조절이 없어 직접 한다). 갱신은 프레임당 한 번. */
function startResize(e: React.PointerEvent<HTMLDivElement>) {
  if (e.button !== 0) return;
  e.preventDefault();
  const grip = e.currentTarget;
  grip.setPointerCapture(e.pointerId);
  const sx = e.screenX, sy = e.screenY, w0 = window.innerWidth, h0 = window.innerHeight;
  let pending: { w: number; h: number } | null = null;
  const flush = () => {
    if (pending) invoke("resize_chat_window", pending).catch(() => {});
    pending = null;
  };
  const move = (ev: PointerEvent) => {
    const first = pending === null;
    pending = { w: w0 + ev.screenX - sx, h: h0 + ev.screenY - sy };
    if (first) requestAnimationFrame(flush);
  };
  const up = () => {
    invoke("chat_geometry_commit", { moved: false }).catch(() => {}); // 조절한 크기를 저장
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("pointerup", up);
    grip.removeEventListener("pointercancel", up);
  };
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", up);
  grip.addEventListener("pointercancel", up);
}

/** 제목 줄을 끌어 창을 옮긴다. 놓으면 그 자리·크기를 저장한다(다음부터 늘 그 자리로 열린다). 갱신은 프레임당 한 번. */
function startMove(e: React.PointerEvent<HTMLDivElement>) {
  if (e.button !== 0 || (e.target instanceof Element && e.target.closest("button"))) return;
  e.preventDefault();
  const head = e.currentTarget;
  head.setPointerCapture(e.pointerId);
  const sx = e.screenX, sy = e.screenY;
  let pending: { dx: number; dy: number } | null = null;
  let moved = false;
  invoke("chat_drag_start").catch(() => {});
  const flush = () => {
    if (pending) invoke("chat_drag_move", pending).catch(() => {});
    pending = null;
  };
  const move = (ev: PointerEvent) => {
    const dx = ev.screenX - sx, dy = ev.screenY - sy;
    if (!moved && Math.hypot(dx, dy) < 3) return; // 그냥 클릭은 옮긴 것으로 치지 않는다
    moved = true;
    const first = pending === null;
    pending = { dx, dy };
    if (first) requestAnimationFrame(flush);
  };
  const up = () => {
    head.removeEventListener("pointermove", move);
    head.removeEventListener("pointerup", up);
    head.removeEventListener("pointercancel", up);
    flush();
    invoke("chat_geometry_commit", { moved }).catch(() => {});
  };
  head.addEventListener("pointermove", move);
  head.addEventListener("pointerup", up);
  head.addEventListener("pointercancel", up);
}

function ChatWindow() {
  const [me, setMe] = useState("");
  const [base, setBase] = useState<ChatTarget | null>(null); // 플로팅 창을 눌러 연 대화
  const [target, setTarget] = useState<ChatTarget | null>(null); // 지금 보이는 대화(탭을 바꾸면 달라진다)
  const [snap, setSnap] = useState<UnreadSnapshot>({ global: 0, dms: [] });
  const [status, setStatus] = useState<Status>("idle");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pinned, setPinned] = useState(true); // 맨 위 고정(기본 켜짐 = 늘 다른 앱 위)
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // 최신 값을 이벤트 핸들러에서 읽기 위한 ref
  const meRef = useRef(me);
  meRef.current = me;
  const targetRef = useRef(target);
  targetRef.current = target;
  const statusRef = useRef(status);
  statusRef.current = status;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const hasMoreRef = useRef(hasMore);
  hasMoreRef.current = hasMore;
  // 말풍선을 눌러 열었을 때 입력칸에 커서를 둔다: 대화를 불러오는 동안은 입력칸이 잠겨 있어 준비되면 한 번 더 시도한다.
  // 대화가 다시 불러와지며 입력칸이 잠겼다 풀리므로, 보류는 몇 초 동안 유지한다(focusTimer).
  const wantFocus = useRef(false);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focusInput = useCallback(() => {
    const el = inputRef.current;
    if (!el || el.disabled) return;
    el.focus();
  }, []);
  const seq = useRef(0); // 대화가 바뀔 때마다 올려, 늦게 온 응답을 버린다
  const pathRef = useRef("/chat/global");
  const peerRef = useRef<string | null>(null);
  const loadingOlder = useRef(false);
  // 글이 바뀐 뒤 스크롤 처리: "bottom" = 맨 아래로, 숫자 = 위에 글을 붙였으니 이전 높이만큼 보정
  const scrollMode = useRef<"bottom" | number | null>(null);
  const nearBottom = useRef(true);
  // 같은 글을 다시 보낼 때 같은 clientMessageId 를 쓴다(네트워크 실패 재시도).
  const attempt = useRef<{ body: string; id: string } | null>(null);

  const markRead = useCallback((lastId: number) => {
    if (lastId > 0) call("PUT", `${pathRef.current}/read`, { lastReadId: lastId }).catch(() => {});
  }, []);

  useEffect(() => {
    invoke<{ loginId?: string }>("get_auth_state").then((s) => setMe(s.loginId ?? "")).catch(() => {});
    invoke<ChatTarget | null>("get_chat_target").then((t) => {
      if (t) {
        setBase(t);
        setTarget(t);
      }
    }).catch(() => {});
    invoke<boolean>("get_chat_pinned").then(setPinned).catch(() => {});
    invoke<UnreadSnapshot>("get_unread_snapshot").then(setSnap).catch(() => {});
    const un = listen<ChatTarget | null>("chat-target", (e) => {
      setBase(e.payload);
      setTarget(e.payload);
    });
    const unUnread = listen<UnreadSnapshot>("unread-changed", (e) => setSnap(e.payload));
    // 말풍선을 눌러 열었다: 같은 탭 묶음 안에서 그 대화로 바꾼다.
    const unSelect = listen<ChatTarget>("chat-select", (e) => setTarget(e.payload));
    const unFocus = listen("chat-focus", () => {
      wantFocus.current = true;
      clearTimeout(focusTimer.current);
      focusTimer.current = setTimeout(() => (wantFocus.current = false), 3000);
      focusInput();
    });
    const onWinFocus = () => {
      if (wantFocus.current) focusInput();
    };
    window.addEventListener("focus", onWinFocus);
    return () => {
      void un.then((f) => f());
      void unUnread.then((f) => f());
      void unSelect.then((f) => f());
      void unFocus.then((f) => f());
      window.removeEventListener("focus", onWinFocus);
      clearTimeout(focusTimer.current);
    };
  }, [focusInput]);

  // 대화가 준비되면(입력칸이 풀리면) 보류해 둔 커서 이동을 한다.
  useEffect(() => {
    if (status === "ready" && wantFocus.current) focusInput();
  }, [status, focusInput]);

  // 대화가 바뀌면(또는 닫히면) 처음부터 다시 불러온다. 닫히면 글 내용도 비운다.
  useEffect(() => {
    const my = ++seq.current;
    setMessages([]);
    setHasMore(false);
    setDraft("");
    setError(null);
    attempt.current = null;
    peerRef.current = null;
    loadingOlder.current = false;
    if (!target) {
      setStatus("idle");
      return;
    }
    setStatus("loading");
    inputRef.current?.focus();
    void (async () => {
      if (target.kind === "dm") {
        const r = await call<ChatPlayersResponse>("GET", "/chat/players");
        if (my !== seq.current) return;
        const login = resolvePeerLoginId(r.players, target.name);
        if (!login) {
          setStatus("nopeer");
          return;
        }
        peerRef.current = login;
      }
      pathRef.current = conversationPath(peerRef.current);
      const r = await call<ChatListResponse>("GET", latestPath(pathRef.current));
      if (my !== seq.current) return;
      scrollMode.current = "bottom";
      setMessages((prev) => mergeMessages(prev, r.messages));
      setHasMore(r.hasMore);
      setStatus("ready");
      const last = r.messages[r.messages.length - 1];
      if (last) markRead(last.id);
      inputRef.current?.focus();
    })().catch(() => {
      if (my === seq.current) setStatus("error");
    });
  }, [target, markRead]);

  // 새 글(실시간)과 연결이 다시 맺어졌을 때 빠진 글 채우기
  useEffect(() => {
    const unEvent = listen<ChatEvent>("chat-event", (e) => {
      const t = targetRef.current;
      if (!t || statusRef.current === "idle") return;
      const { type, message } = e.payload;
      if (!belongsToConversation(t, peerRef.current, type, message, meRef.current)) return;
      scrollMode.current = nearBottom.current || message.senderLoginId === meRef.current ? "bottom" : null;
      setMessages((prev) => mergeMessages(prev, [message]));
      // 창이 열려 있는 동안 도착한 남의 글은 바로 읽음 처리한다.
      if (message.senderLoginId !== meRef.current) markRead(message.id);
    });
    const unConn = listen("chat-connected", () => {
      const t = targetRef.current;
      if (!t || statusRef.current !== "ready") return;
      const my = seq.current;
      call<ChatListResponse>("GET", latestPath(pathRef.current))
        .then((r) => {
          if (my !== seq.current) return;
          scrollMode.current = nearBottom.current ? "bottom" : null;
          setMessages((prev) => mergeMessages(prev, r.messages));
          const last = r.messages[r.messages.length - 1];
          if (last) markRead(last.id);
        })
        .catch(() => {});
    });
    return () => {
      void unEvent.then((f) => f());
      void unConn.then((f) => f());
    };
  }, [markRead]);

  // Esc 로 닫기(한글 조합 중에는 조합만 취소하도록 둔다)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) invoke("close_chat_window").catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useLayoutEffect(() => {
    const el = bodyRef.current;
    const mode = scrollMode.current;
    if (!el || mode === null) return;
    scrollMode.current = null;
    if (mode === "bottom") el.scrollTop = el.scrollHeight;
    else el.scrollTop += el.scrollHeight - mode;
  }, [messages]);

  const loadOlder = () => {
    const first = messagesRef.current[0];
    const el = bodyRef.current;
    if (!first || !el || loadingOlder.current || !hasMoreRef.current) return;
    loadingOlder.current = true;
    const my = seq.current;
    call<ChatListResponse>("GET", olderPath(pathRef.current, first.id))
      .then((r) => {
        if (my !== seq.current) return;
        scrollMode.current = el.scrollHeight;
        setMessages((prev) => mergeMessages(prev, r.messages));
        setHasMore(r.hasMore);
      })
      .catch(() => {})
      .finally(() => {
        loadingOlder.current = false;
      });
  };

  const onScroll = () => {
    const el = bodyRef.current;
    if (!el) return;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (el.scrollTop < 30) loadOlder();
  };

  const submit = async () => {
    const body = prepareBody(draft);
    if (busy || status !== "ready" || !body) return;
    setBusy(true);
    setError(null);
    const prev = attempt.current;
    const id = prev && prev.body === body ? prev.id : crypto.randomUUID();
    attempt.current = { body, id };
    const my = seq.current;
    try {
      const r = await call<ChatSendResponse>("POST", pathRef.current, { clientMessageId: id, body });
      if (my !== seq.current) return;
      attempt.current = null;
      scrollMode.current = "bottom";
      setMessages((p) => mergeMessages(p, [r.message]));
      setDraft("");
    } catch (e) {
      if (my !== seq.current) return;
      if (String(e) !== "network") attempt.current = null;
      setError(chatErrorText(e));
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const selectTab = (t: ChatTarget) => {
    if (sameTarget(t, targetRef.current)) return;
    setTarget(t);
    // 말풍선·안 읽은 수가 이 대화를 "열려 있는 대화"로 보도록 Rust 에 알린다.
    invoke("set_chat_target", { target: t }).catch(() => {});
  };
  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    invoke("set_chat_pinned", { pinned: next }).catch(() => setPinned(!next));
  };
  const tabs = buildTabs(base, snap);
  const dm = target?.kind === "dm";
  const rows = target ? buildChatRows(messages, dm, Date.now()) : [];
  return (
    <div className="cw">
      <div className="cw-head" onPointerDown={startMove}>
        <span className="cw-title">{target ? chatTitle(target) : ""}</span>
        <button className={pinned ? "cw-pin on" : "cw-pin"} type="button" aria-label="맨 위 고정" aria-pressed={pinned} title={pinned ? "맨 위 고정 끄기" : "맨 위에 고정"} onClick={togglePin}>📌</button>
        <button className="cw-close" type="button" aria-label="닫기" onClick={() => invoke("close_chat_window").catch(() => {})}>✕</button>
      </div>
      {tabs.length > 0 && (
        <div className="cw-tabs">
          {tabs.map((t) => {
            const n = badgeText(t.unread);
            return (
              <button key={t.target.kind === "dm" ? `dm:${t.target.name}` : "global"} type="button" className={sameTarget(t.target, target) ? "cw-tab on" : "cw-tab"} onClick={() => selectTab(t.target)}>
                {t.label}
                {n && <span className="cw-tabbadge">{n}</span>}
              </button>
            );
          })}
        </div>
      )}
      <div className="cw-body" ref={bodyRef} onScroll={onScroll}>
        {status === "loading" && <p className="cw-note">불러오는 중...</p>}
        {status === "error" && <p className="cw-note">불러오지 못했습니다</p>}
        {status === "nopeer" && <p className="cw-note">대화 상대를 찾을 수 없습니다</p>}
        {status === "ready" && messages.length === 0 && <p className="cw-note">아직 글이 없습니다</p>}
        {rows.map((r) => {
          if (r.kind === "day") {
            return (
              <p key={r.key} className="cw-day">
                <span>{r.label}</span>
              </p>
            );
          }
          const { m, time } = r;
          const stamp = time ? <time className={dm ? "cw-time" : "cw-time dim"}>{time}</time> : null;
          return isMine(m, me) ? (
            <p key={m.id} className="cw-line mine">
              {stamp}
              <span className="cw-bubble">{m.body}</span>
            </p>
          ) : (
            <p key={m.id} className="cw-line other">
              <b className="cw-name">{m.senderName || m.senderLoginId}</b>
              <span className="cw-row">
                <span className="cw-bubble other">{m.body}</span>
                {stamp}
              </span>
            </p>
          );
        })}
      </div>
      <div className="cw-foot">
        <input
          ref={inputRef}
          className="cw-input"
          value={draft}
          placeholder={target ? chatPlaceholder(target) : ""}
          disabled={status !== "ready"}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setDraft(clampBody(e.target.value))}
          onKeyDown={(e) => {
            // Enter 는 직접 처리한다: 한글 조합 중(isComposing)에는 보내지 않는다.
            if (e.key === "Enter") {
              e.preventDefault();
              if (shouldSendOnEnter({ key: e.key, isComposing: e.nativeEvent.isComposing, keyCode: e.nativeEvent.keyCode, shiftKey: e.shiftKey })) {
                void submit();
              }
            }
          }}
        />
        <p className="cw-error">{error ?? ""}</p>
      </div>
      <div className="cw-grip" onPointerDown={startResize} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ChatWindow />
  </StrictMode>,
);
