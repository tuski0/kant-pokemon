import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@kant/shared";
import {
  GLOBAL_TAB, applyDms, applyIncoming, applyUnreadSnapshot, applyList, chatErrorText, clampBody, clearUnread, dmTab, emptyChat,
  escapeGoesBack, mergeMessages, peerDisplayName, peerOf, prepareBody, shouldSendOnEnter, tabOrder, dmUnread, tabBadge,
  isMine, canOpenQuickChat, buildChatRows, formatChatDay, formatChatTime,
} from "./chat";

const msg = (id: number, from: string, to?: string, body = "x"): ChatMessage => ({
  id, senderId: `id-${from}`, senderLoginId: from, senderName: `N-${from}`, recipientLoginId: to, recipientName: to ? `N-${to}` : undefined, body, createdAtMs: id * 1000, clientMessageId: `c${id}`,
});

describe("mergeMessages", () => {
  it("중복을 없애고 id 순으로 정렬한다", () => {
    const r = mergeMessages([msg(3, "a"), msg(1, "a")], [msg(2, "b"), msg(3, "a")]);
    expect(r.map((m) => m.id)).toEqual([1, 2, 3]);
  });
  it("상한(200)을 넘으면 오래된 글을 버린다", () => {
    const many = Array.from({ length: 230 }, (_, i) => msg(i + 1, "a"));
    const r = mergeMessages([], many);
    expect(r).toHaveLength(200);
    expect(r[0]!.id).toBe(31);
  });
});

describe("applyIncoming", () => {
  it("글을 탭에 합치되 안 읽은 수는 올리지 않는다(기준은 Rust 값)", () => {
    const s = applyIncoming(emptyChat(), "global", msg(1, "bob"), "me", dmTab("bob"));
    expect(s.messages[GLOBAL_TAB]).toHaveLength(1);
    expect(s.unread[GLOBAL_TAB] ?? 0).toBe(0);
  });
  it("같은 글(WebSocket + 응답)이 두 번 와도 한 번만 담는다", () => {
    let s = applyIncoming(emptyChat(), "dm", msg(5, "bob", "me"), "me", null);
    s = applyIncoming(s, "dm", msg(5, "bob", "me"), "me", null);
    expect(dmUnread(s)).toBe(0);
    expect(s.messages[dmTab("bob")]).toHaveLength(1);
  });
  it("내가 보낸 귓속말은 상대 탭에 붙고 읽지 않음은 없다", () => {
    const s = applyIncoming(emptyChat(), "dm", msg(7, "me", "bob"), "me", null);
    expect(s.messages[dmTab("bob")]).toHaveLength(1);
    expect(dmUnread(s)).toBe(0);
  });
});

describe("applyUnreadSnapshot (Rust 값 따르기)", () => {
  const snap = { global: 2, dms: [{ login: "bob", unread: 3 }, { login: "cy", unread: 1 }] };
  it("스냅샷이 오면 홈 배지·탭 배지가 그 값으로 바뀐다", () => {
    const s = applyUnreadSnapshot(emptyChat(), snap, null);
    expect(dmUnread(s)).toBe(4);
    expect(tabBadge(s, dmTab("bob"))).toBe(3);
    expect(tabBadge(s, dmTab("cy"))).toBe(1);
  });
  it("작은 채팅 창에서 읽어 값이 줄면 같이 줄고, 목록에서 빠진 탭은 0", () => {
    let s = applyUnreadSnapshot(emptyChat(), snap, null);
    s = applyUnreadSnapshot(s, { global: 2, dms: [{ login: "bob", unread: 0 }] }, null);
    expect(tabBadge(s, dmTab("bob"))).toBe(0);
    expect(tabBadge(s, dmTab("cy"))).toBe(0);
    expect(dmUnread(s)).toBe(0);
  });
  it("게임 창이 열어 둔 탭은 0 으로 보인다", () => {
    const s = applyUnreadSnapshot(emptyChat(), snap, dmTab("bob"));
    expect(tabBadge(s, dmTab("bob"))).toBe(0);
    expect(dmUnread(s)).toBe(1);
  });
});

describe("applyDms / unread / tabs", () => {
  it("서버 값으로 읽지 않음을 맞추고 상대 탭을 만든다", () => {
    const s = applyDms(emptyChat(), {
      globalUnread: 2,
      conversations: [
        { peerLoginId: "bob", peerName: "N-bob", last: msg(9, "bob", "me"), unread: 3 },
        { peerLoginId: "cy", peerName: "N-cy", last: msg(4, "me", "cy"), unread: 0 },
      ],
    });
    expect(dmUnread(s)).toBe(3); // 전체(2)는 배지에 넣지 않는다
    expect(tabOrder(s)).toEqual([GLOBAL_TAB, dmTab("bob"), dmTab("cy")]);
    expect(dmUnread(clearUnread(s, dmTab("bob")))).toBe(0);
  });
  it("글이 없는 새 상대(extra)는 맨 앞 상대 탭으로 둔다", () => {
    const s = applyList(emptyChat(), dmTab("bob"), [msg(2, "bob", "me")]);
    expect(tabOrder(s, ["zed"])).toEqual([GLOBAL_TAB, dmTab("zed"), dmTab("bob")]);
  });
  it("peerOf", () => {
    expect(peerOf(msg(1, "bob", "me"), "me")).toBe("bob");
    expect(peerOf(msg(1, "me", "bob"), "me")).toBe("bob");
  });
});

describe("입력 규칙", () => {
  it("prepareBody: 공백·줄바꿈·길이", () => {
    expect(prepareBody("  안녕\n하세요  ")).toBe("안녕 하세요");
    expect(prepareBody("   ")).toBeNull();
    expect(prepareBody("가".repeat(200))).not.toBeNull();
    expect(prepareBody("가".repeat(201))).toBeNull();
  });
  it("clampBody 는 글자 수 200 에서 자른다", () => {
    expect([...clampBody("😀".repeat(210))]).toHaveLength(200);
  });
  it("IME 조합 중 Enter 는 보내지 않는다", () => {
    expect(shouldSendOnEnter({ key: "Enter", isComposing: false, shiftKey: false })).toBe(true);
    expect(shouldSendOnEnter({ key: "Enter", isComposing: true, shiftKey: false })).toBe(false);
    expect(shouldSendOnEnter({ key: "Enter", isComposing: false, keyCode: 229, shiftKey: false })).toBe(false);
    expect(shouldSendOnEnter({ key: "a", isComposing: false, shiftKey: false })).toBe(false);
  });
  it("Esc 는 입력칸이 비었을 때만 돌아간다", () => {
    expect(escapeGoesBack("")).toBe(true);
    expect(escapeGoesBack("a")).toBe(false);
  });
  it("오류 문구", () => {
    expect(chatErrorText("too_many_messages")).toContain("빨리");
    expect(chatErrorText("???")).toBe("보내지 못했습니다");
  });
});

describe("peerDisplayName", () => {
  it("최근 글의 이름 > 목록의 이름 > 로그인 ID 순", () => {
    const s = applyList(emptyChat(), dmTab("bob"), [msg(1, "bob", "me"), msg(2, "me", "bob")]);
    expect(peerDisplayName(s, "bob", { bob: "목록" })).toBe("N-bob");
    expect(peerDisplayName(emptyChat(), "bob", { bob: "목록" })).toBe("목록");
    expect(peerDisplayName(emptyChat(), "bob")).toBe("bob");
  });
});

describe("귓속말 배지", () => {
  it("전체 채팅의 읽지 않음은 배지(dmUnread)에 넣지 않는다", () => {
    const s = applyUnreadSnapshot(emptyChat(), { global: 1, dms: [] }, null);
    expect(s.unread[GLOBAL_TAB]).toBe(1);
    expect(dmUnread(s)).toBe(0);
    expect(tabBadge(s, GLOBAL_TAB)).toBe(0);
  });
  it("귓속말 탭만 합산한다", () => {
    const s = applyUnreadSnapshot(emptyChat(), { global: 1, dms: [{ login: "bob", unread: 1 }, { login: "cy", unread: 1 }] }, null);
    expect(dmUnread(s)).toBe(2);
    expect(tabBadge(s, dmTab("bob"))).toBe(1);
  });
});

describe("좌우 정렬 판정", () => {
  it("내가 보낸 글만 오른쪽", () => {
    expect(isMine(msg(1, "me"), "me")).toBe(true);
    expect(isMine(msg(2, "bob"), "me")).toBe(false);
    expect(isMine(msg(3, "me", "bob"), "me")).toBe(true);
  });
});

describe("Enter 빠른 입력", () => {
  it("가입 전(joined=false)이면 열리지 않는다", () => {
    expect(canOpenQuickChat({ joined: false, typing: false, open: false })).toBe(false);
  });
  it("입력칸에 포커스가 있거나 이미 열려 있으면 열리지 않는다", () => {
    expect(canOpenQuickChat({ joined: true, typing: true, open: false })).toBe(false);
    expect(canOpenQuickChat({ joined: true, typing: false, open: true })).toBe(false);
  });
  it("그 외에는 열린다", () => {
    expect(canOpenQuickChat({ joined: true, typing: false, open: false })).toBe(true);
  });
  it("한글 조합 중 Enter 는 전송하지 않는다", () => {
    expect(shouldSendOnEnter({ key: "Enter", isComposing: true, shiftKey: false })).toBe(false);
    expect(shouldSendOnEnter({ key: "Enter", isComposing: false, keyCode: 229, shiftKey: false })).toBe(false);
    expect(shouldSendOnEnter({ key: "Enter", isComposing: false, shiftKey: false })).toBe(true);
  });
});

describe("채팅 시간 표시", () => {
  const at = (day: number, h: number, mi: number, s = 0) => new Date(2026, 10, day, h, mi, s).getTime();
  const m = (id: number, from: string, ms: number): ChatMessage => ({ ...msg(id, from), createdAtMs: ms });
  const now = at(24, 15, 0);

  it("시간은 24시간제 HH:MM, 날짜 글자는 오늘·올해·다른 해로 나뉜다", () => {
    expect(formatChatTime(at(24, 9, 5))).toBe("09:05");
    expect(formatChatTime(at(24, 23, 59))).toBe("23:59");
    expect(formatChatDay(at(24, 1, 0), now)).toBe("오늘");
    expect(formatChatDay(at(23, 23, 0), now)).toBe("11월 23일");
    expect(formatChatDay(new Date(2025, 11, 31, 12).getTime(), now)).toBe("2025년 12월 31일");
  });

  it("귓속말은 모든 글에 시간을 보이고, 오늘 글만 있으면 날짜 구분선은 없다", () => {
    const rows = buildChatRows([m(1, "a", at(24, 14, 30)), m(2, "a", at(24, 14, 30, 20)), m(3, "b", at(24, 14, 31))], true, now);
    expect(rows.map((r) => (r.kind === "msg" ? r.time : "day"))).toEqual(["14:30", "14:30", "14:31"]);
  });

  it("전체 채팅은 같은 사람이 같은 분에 이어 쓴 글은 마지막에만 시간을 보인다", () => {
    const rows = buildChatRows(
      [m(1, "a", at(24, 14, 30)), m(2, "a", at(24, 14, 30, 40)), m(3, "b", at(24, 14, 30, 50)), m(4, "a", at(24, 14, 31))],
      false,
      now,
    );
    expect(rows.map((r) => (r.kind === "msg" ? r.time : "day"))).toEqual([null, "14:30", "14:30", "14:31"]);
  });

  it("날짜가 바뀌는 곳에 구분선이 들어가고, 지난 날로 시작하면 맨 위에도 들어간다", () => {
    const rows = buildChatRows([m(1, "a", at(23, 22, 0)), m(2, "b", at(23, 22, 5)), m(3, "a", at(24, 9, 0))], true, now);
    expect(rows.map((r) => (r.kind === "day" ? `day:${r.label}` : `msg:${r.m.id}`))).toEqual(["day:11월 23일", "msg:1", "msg:2", "day:오늘", "msg:3"]);
  });

  it("자정을 넘겨 같은 분 숫자가 이어져도 다른 날이면 합치지 않는다", () => {
    const rows = buildChatRows([m(1, "a", at(23, 14, 30)), m(2, "a", at(24, 14, 30))], false, now);
    expect(rows.filter((r) => r.kind === "msg").map((r) => (r.kind === "msg" ? r.time : null))).toEqual(["14:30", "14:30"]);
  });

  it("글이 없으면 줄도 없다", () => {
    expect(buildChatRows([], false, now)).toEqual([]);
  });
});
