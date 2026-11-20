import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@kant/shared";
import {
  GLOBAL_TAB, applyDms, applyIncoming, applyList, chatErrorText, clampBody, clearUnread, dmTab, emptyChat,
  escapeGoesBack, mergeMessages, peerDisplayName, peerOf, prepareBody, shouldSendOnEnter, tabOrder, dmUnread, tabBadge,
  isMine, canOpenQuickChat,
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
  it("남이 보낸 전체 글은 다른 탭을 보는 동안 읽지 않음이 오른다", () => {
    const s = applyIncoming(emptyChat(), "global", msg(1, "bob"), "me", dmTab("bob"));
    expect(s.unread[GLOBAL_TAB]).toBe(1);
    expect(s.messages[GLOBAL_TAB]).toHaveLength(1);
  });
  it("열린 탭이거나 내가 보낸 글이면 오르지 않는다", () => {
    expect(dmUnread(applyIncoming(emptyChat(), "global", msg(1, "bob"), "me", GLOBAL_TAB))).toBe(0);
    expect(dmUnread(applyIncoming(emptyChat(), "global", msg(1, "me"), "me", null))).toBe(0);
  });
  it("같은 글(WebSocket + 응답)이 두 번 와도 한 번만 센다", () => {
    let s = applyIncoming(emptyChat(), "dm", msg(5, "bob", "me"), "me", null);
    s = applyIncoming(s, "dm", msg(5, "bob", "me"), "me", null);
    expect(s.unread[dmTab("bob")]).toBe(1);
    expect(s.messages[dmTab("bob")]).toHaveLength(1);
  });
  it("내가 보낸 귓속말은 상대 탭에 붙고 읽지 않음은 없다", () => {
    const s = applyIncoming(emptyChat(), "dm", msg(7, "me", "bob"), "me", null);
    expect(s.messages[dmTab("bob")]).toHaveLength(1);
    expect(dmUnread(s)).toBe(0);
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
    const s = applyIncoming(emptyChat(), "global", msg(1, "bob"), "me", null);
    expect(s.unread[GLOBAL_TAB]).toBe(1);
    expect(dmUnread(s)).toBe(0);
    expect(tabBadge(s, GLOBAL_TAB)).toBe(0);
  });
  it("귓속말 탭만 합산한다", () => {
    let s = applyIncoming(emptyChat(), "global", msg(1, "bob"), "me", null);
    s = applyIncoming(s, "dm", msg(2, "bob", "me"), "me", null);
    s = applyIncoming(s, "dm", msg(3, "cy", "me"), "me", null);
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
