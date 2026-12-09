import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ChatListResponse, ChatMessage, ChatPlayerItem, ChatPlayersResponse, ChatSendResponse, ChatDmsResponse } from "@kant/shared";
import {
  GLOBAL_TAB, type ChatState, type TabKey,
  applyDms, applyIncoming, applyUnreadSnapshot, applyList, buildChatRows, chatErrorText, clampBody, clearUnread, dmTab, emptyChat,
  escapeGoesBack, isMine, peerDisplayName, peerOfTab, prepareBody, shouldSendOnEnter, tabBadge, tabOrder,
} from "./chat";
import type { UnreadSnapshot } from "./chatWindow";
import { pushRecentChat } from "./chatOverlay";
import { useUi } from "./ui";

const NO_MESSAGES: ChatMessage[] = [];

const call = <T,>(method: "GET" | "POST" | "PUT", path: string, body?: unknown) =>
  invoke<T>("chat_call", { method, path, body: body ?? null });

const tabPath = (tab: TabKey): string => {
  const peer = peerOfTab(tab);
  return peer ? `/chat/dm/${peer}` : "/chat/global";
};

/** 채팅 상태. 게임 화면이 열려 있는 동안 계속 들고 있어서 홈 메뉴에도 읽지 않은 수를 보인다. */
export function useChat(me: string) {
  const [state, setState] = useState<ChatState>(emptyChat);
  const stateRef = useRef(state);
  stateRef.current = state;
  const openRef = useRef<TabKey | null>(null);
  // 같은 글을 다시 보낼 때 같은 clientMessageId 를 쓰기 위해 마지막 실패 시도를 기억한다.
  const attempt = useRef<{ tab: TabKey; body: string; id: string } | null>(null);

  const markRead = useCallback((tab: TabKey) => {
    const list = stateRef.current.messages[tab];
    const last = list && list.length ? list[list.length - 1]!.id : 0;
    if (last > 0) call("PUT", `${tabPath(tab)}/read`, { lastReadId: last }).catch(() => {});
  }, []);

  const loadTab = useCallback(
    (tab: TabKey) =>
      call<ChatListResponse>("GET", `${tabPath(tab)}?limit=100`)
        .then((r) => {
          stateRef.current = applyList(stateRef.current, tab, r.messages);
          setState(stateRef.current);
          if (openRef.current === tab) markRead(tab);
        })
        .catch(() => {}),
    [markRead],
  );

  const loadDms = useCallback(
    () =>
      call<ChatDmsResponse>("GET", "/chat/dms")
        .then((r) => {
          let s = applyDms(stateRef.current, r);
          if (openRef.current) s = clearUnread(s, openRef.current);
          stateRef.current = s;
          setState(s);
        })
        .catch(() => {}),
    [],
  );

  const setOpen = useCallback(
    (tab: TabKey | null) => {
      openRef.current = tab;
      if (!tab) return;
      stateRef.current = clearUnread(stateRef.current, tab);
      setState(stateRef.current);
      void loadTab(tab);
    },
    [loadTab],
  );

  // 처음, 그리고 실시간 연결이 (다시) 맺어질 때마다 빠진 글을 채운다. 글 도착은 Rust 가 이벤트로 알린다.
  useEffect(() => {
    let disposed = false;
    const unlistens: (() => void)[] = [];
    void loadDms();
    // 안 읽은 수는 Rust(unread.rs)가 세는 값을 그대로 따른다: 작은 채팅 창에서 읽은 것도 홈 배지·탭 배지가 같이 준다.
    const onSnap = (snap: UnreadSnapshot) => {
      stateRef.current = applyUnreadSnapshot(stateRef.current, snap, openRef.current);
      setState(stateRef.current);
    };
    invoke<UnreadSnapshot>("get_unread_snapshot").then((snap) => !disposed && onSnap(snap)).catch(() => {});
    listen<UnreadSnapshot>("unread-changed", (e) => onSnap(e.payload)).then((fn) => (disposed ? fn() : unlistens.push(fn)));
    listen<{ type: "chat_global" | "chat_dm"; message: ChatMessage }>("chat-event", (e) => {
      const { type, message } = e.payload;
      const kind = type === "chat_global" ? "global" : "dm";
      stateRef.current = applyIncoming(stateRef.current, kind, message, me, openRef.current);
      setState(stateRef.current);
      // 전체 채팅은 필드의 보낸 사람 머리 위에 말풍선으로도 보인다(귓속말은 제외).
      if (kind === "global") pushRecentChat(message);
      if (kind === "global") window.dispatchEvent(new CustomEvent("kant:bubble", { detail: { id: message.senderId, mine: message.senderLoginId === me, body: message.body, msgId: message.id } }));
      const open = openRef.current;
      if (open && message.senderLoginId !== me && (kind === "global" ? open === GLOBAL_TAB : open === dmTab(message.senderLoginId))) {
        markRead(open);
      }
    }).then((fn) => (disposed ? fn() : unlistens.push(fn)));
    listen("chat-connected", () => {
      void loadDms();
      if (openRef.current) void loadTab(openRef.current);
    }).then((fn) => (disposed ? fn() : unlistens.push(fn)));
    return () => {
      disposed = true;
      unlistens.forEach((fn) => fn());
    };
  }, [me, loadDms, loadTab, markRead]);

  /** 보내기. 성공하면 null, 실패하면 화면에 보일 문장. */
  const send = useCallback(
    async (tab: TabKey, raw: string): Promise<string | null> => {
      const body = prepareBody(raw);
      if (body === null) return chatErrorText("invalid_message");
      const prev = attempt.current;
      const id = prev && prev.tab === tab && prev.body === body ? prev.id : crypto.randomUUID();
      attempt.current = { tab, body, id };
      try {
        const r = await call<ChatSendResponse>("POST", tabPath(tab), { clientMessageId: id, body });
        attempt.current = null;
        const kind = peerOfTab(tab) ? "dm" : "global";
        stateRef.current = applyIncoming(stateRef.current, kind, r.message, me, tab);
        setState(stateRef.current);
        if (kind === "global") pushRecentChat(r.message);
        return null;
      } catch (e) {
        // 서버가 거절한 글은 같은 id 로 다시 보낼 이유가 없다(네트워크 실패일 때만 유지).
        if (String(e) !== "network") attempt.current = null;
        return chatErrorText(e);
      }
    },
    [me],
  );

  return { state, setOpen, send };
}
export type ChatApi = ReturnType<typeof useChat>;

/** 위 화면: 고른 탭의 대화 내용(오래된 글이 위). */
export function ChatLog({ title, messages, me, dm = false }: { title: string; messages: ChatMessage[]; me: string; dm?: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages]);
  const rows = buildChatRows(messages, dm, Date.now());
  return (
    <div className="chatlog">
      <div className="chatlog-head">{title}</div>
      <div className="chatlog-body">
        {messages.length === 0 && <p className="chatlog-empty">아직 글이 없습니다</p>}
        {rows.map((r) => {
          if (r.kind === "day") {
            return (
              <p key={r.key} className="chatlog-day">
                <span>{r.label}</span>
              </p>
            );
          }
          const { m, time } = r;
          const stamp = time ? <time className={dm ? "chatlog-time" : "chatlog-time dim"}>{time}</time> : null;
          return isMine(m, me) ? (
            <p key={m.id} className="chatlog-line mine">
              {stamp}
              <span className="chatlog-bubble">{m.body}</span>
            </p>
          ) : (
            <p key={m.id} className="chatlog-line other">
              <b className="chatlog-name">{m.senderName || m.senderLoginId}</b>
              <span className="chatlog-row">
                <span className="chatlog-bubble other">{m.body}</span>
                {stamp}
              </span>
            </p>
          );
        })}
        <div ref={end} />
      </div>
    </div>
  );
}

/** 아래 화면: 탭 + 입력칸 + 귓속말 상대 고르기. */
export function ChatScreen({ chat, me, onBack }: { chat: ChatApi; me: string; onBack: () => void }) {
  const { state, setOpen, send } = chat;
  const ui = useUi();
  // OS 알림 쪽(Rust)에 "채팅 화면이 열려 있다"를 알린다: 열면 Dock·작업표시줄 읽지 않은 수가 0 으로 돌아간다.
  useEffect(() => {
    void invoke("set_chat_open", { open: true }).catch(() => {});
    return () => void invoke("set_chat_open", { open: false }).catch(() => {});
  }, []);
  const [tab, setTab] = useState<TabKey>(GLOBAL_TAB);
  const [extra, setExtra] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [players, setPlayers] = useState<ChatPlayerItem[] | null>(null);
  const [playersError, setPlayersError] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const pickingRef = useRef(picking);
  pickingRef.current = picking;
  const backRef = useRef(onBack);
  backRef.current = onBack;

  useEffect(() => {
    setOpen(tab);
  }, [tab, setOpen]);
  useEffect(() => () => setOpen(null), [setOpen]);
  useEffect(() => {
    inputRef.current?.focus();
  }, [tab]);

  const peer = peerOfTab(tab);
  const messages = state.messages[tab] ?? NO_MESSAGES;
  const { setChatView } = ui;
  const peerName = peer ? peerDisplayName(state, peer, names) : "";
  useEffect(() => {
    setChatView({ title: peer ? `${peerName}와(과)의 귓속말` : "전체 채팅", messages, me, dm: !!peer });
  }, [peer, peerName, messages, me, setChatView]);
  useEffect(() => () => setChatView(null), [setChatView]);

  // 채팅 중에는 메뉴 단축키가 움직이지 않는다(Game 쪽 처리를 끄고, 여기서는 Esc 만 쓴다).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      if (pickingRef.current) {
        setPicking(false);
      } else if (escapeGoesBack(draftRef.current)) {
        backRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const openPicker = () => {
    const next = !picking;
    setPicking(next);
    if (next) {
      setPlayersError(false);
      call<ChatPlayersResponse>("GET", "/chat/players")
        .then((r) => {
          setNames(Object.fromEntries(r.players.map((p) => [p.loginId, p.name])));
          setPlayers([...r.players].sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name)));
        })
        .catch(() => setPlayersError(true));
    }
  };

  const goTab = (t: TabKey) => {
    setTab(t);
    setError(null);
    setPicking(false);
  };

  const pickPlayer = (loginId: string, name: string) => {
    setNames((n) => ({ ...n, [loginId]: name }));
    setExtra((x) => (x.includes(loginId) ? x : [...x, loginId]));
    goTab(dmTab(loginId));
  };

  const submit = async () => {
    if (busy || !draft.trim()) return;
    setBusy(true);
    setError(null);
    const err = await send(tab, draft);
    setBusy(false);
    if (err) setError(err);
    else setDraft("");
    inputRef.current?.focus();
  };

  const tabs = tabOrder(state, extra.concat(peer ? [peer] : []));
  return (
    <div className="chat">
      <div className="sub-head">
        <h2>채팅</h2>
        <button className="btn back" onClick={onBack} aria-label="돌아가기">✕ 돌아가기</button>
      </div>
      <div className="chat-tabs">
        {tabs.map((t) => {
          const n = tabBadge(state, t);
          return (
            <button key={t} className={t === tab ? "btn chat-tab on" : "btn chat-tab"} onClick={() => goTab(t)}>
              {t === GLOBAL_TAB ? "전체" : peerDisplayName(state, peerOfTab(t) ?? "", names)}
              {n > 0 && <span className="badge">{n > 99 ? "99+" : n}</span>}
            </button>
          );
        })}
        <button className={picking ? "btn chat-tab on" : "btn chat-tab"} onClick={openPicker}>+ 귓속말</button>
      </div>
      {picking && (
        <ul className="chat-players">
          {playersError && <li className="small-text">불러오지 못했습니다</li>}
          {!playersError && players === null && <li className="small-text">불러오는 중...</li>}
          {players?.length === 0 && <li className="small-text">다른 플레이어가 없습니다</li>}
          {players?.map((p) => (
            <li key={p.loginId}>
              <button className="btn chat-player" onClick={() => pickPlayer(p.loginId, p.name)}>
                <span className={p.online ? "dot on" : "dot"} />
                {p.name}
                <span className="small-text">{p.online ? "접속 중" : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          ref={inputRef}
          className="chat-input"
          value={draft}
          placeholder={peer ? `${peerName}에게 귓속말` : "전체에게 보내기"}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setDraft(clampBody(e.target.value))}
          onKeyDown={(e) => {
            // Enter 는 여기서 직접 처리한다: 한글 조합 중(isComposing)에는 보내지 않는다.
            if (e.key === "Enter") {
              e.preventDefault();
              if (shouldSendOnEnter({ key: e.key, isComposing: e.nativeEvent.isComposing, keyCode: e.nativeEvent.keyCode, shiftKey: e.shiftKey })) {
                void submit();
              }
            }
          }}
        />
        <button type="submit" className="btn small" disabled={busy || !draft.trim()}>보내기</button>
      </form>
      <p className={error ? "warn chat-note" : "hint chat-note"}>{error ?? ""}</p>
    </div>
  );
}
