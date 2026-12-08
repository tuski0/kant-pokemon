import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@kant/shared";
import { badgeText, belongsToConversation, buildTabs, chatTitle, sameTarget, conversationPath, nextZoom, olderPath, parseZoom, resolvePeerLoginId } from "./chatWindow";
import { createClickDragTracker } from "./floatDrag";

const msg = (over: Partial<ChatMessage>): ChatMessage => ({
  id: 1, senderId: "a", senderLoginId: "me", senderName: "나", body: "x", createdAtMs: 0, clientMessageId: "c", ...over,
});
const players = [
  { loginId: "kim", name: "철수", online: true },
  { loginId: "lee", name: "lee", online: false },
];

describe("resolvePeerLoginId", () => {
  it("트레이너 이름으로 찾는다", () => expect(resolvePeerLoginId(players, "철수")).toBe("kim"));
  it("이름이 없는 계정은 로그인 ID 로 찾는다", () => expect(resolvePeerLoginId(players, "lee")).toBe("lee"));
  it("없으면 null", () => expect(resolvePeerLoginId(players, "영희")).toBeNull());
});

describe("paths", () => {
  it("전체/귓속말 경로", () => {
    expect(conversationPath(null)).toBe("/chat/global");
    expect(conversationPath("kim")).toBe("/chat/dm/kim");
    expect(olderPath("/chat/global", 7)).toBe("/chat/global?limit=50&before=7");
  });
  it("제목", () => {
    expect(chatTitle({ kind: "global" })).toBe("전체 채팅");
    expect(chatTitle({ kind: "dm", name: "철수" })).toBe("철수와(과)의 귓속말");
  });
});

describe("belongsToConversation", () => {
  it("전체 창은 전체 글만", () => {
    expect(belongsToConversation({ kind: "global" }, null, "chat_global", msg({}), "me")).toBe(true);
    expect(belongsToConversation({ kind: "global" }, null, "chat_dm", msg({ recipientLoginId: "kim" }), "me")).toBe(false);
  });
  it("귓속말 창은 그 상대와의 글(내가 보낸 것 포함)만", () => {
    const t = { kind: "dm", name: "철수" } as const;
    expect(belongsToConversation(t, "kim", "chat_dm", msg({ senderLoginId: "kim", recipientLoginId: "me" }), "me")).toBe(true);
    expect(belongsToConversation(t, "kim", "chat_dm", msg({ senderLoginId: "me", recipientLoginId: "kim" }), "me")).toBe(true);
    expect(belongsToConversation(t, "kim", "chat_dm", msg({ senderLoginId: "lee", recipientLoginId: "me" }), "me")).toBe(false);
    expect(belongsToConversation(t, "kim", "chat_global", msg({}), "me")).toBe(false);
    expect(belongsToConversation(t, null, "chat_dm", msg({ senderLoginId: "kim" }), "me")).toBe(false);
  });
});

describe("click/drag tracker", () => {
  it("움직임 없이 떼면 클릭", () => {
    const t = createClickDragTracker(4);
    t.press(10, 10);
    expect(t.move(11, 11, 1)).toBeNull();
    expect(t.release()).toBe("click");
  });
  it("임계값을 넘으면 한 번만 drag, 뗀 뒤에는 클릭이 아니다", () => {
    const t = createClickDragTracker(4);
    t.press(10, 10);
    expect(t.move(20, 10, 1)).toBe("drag");
    expect(t.move(30, 10, 1)).toBeNull();
    expect(t.release()).toBeNull();
  });
  it("누르지 않았으면 아무 일도 없다", () => {
    const t = createClickDragTracker(4);
    expect(t.move(50, 50, 1)).toBeNull();
    expect(t.release()).toBeNull();
  });
  it("버튼이 이미 떼어진 채 오는 움직임은 상태를 버린다", () => {
    const t = createClickDragTracker(4);
    t.press(0, 0);
    expect(t.move(30, 0, 0)).toBeNull();
    expect(t.release()).toBeNull();
  });
});

describe("zoom", () => {
  it("+ - 0 로 바꾸고 범위를 지킨다", () => {
    expect(nextZoom(1, "+")).toBe(1.1);
    expect(nextZoom(1, "=")).toBe(1.1);
    expect(nextZoom(1, "-")).toBe(0.9);
    expect(nextZoom(1.4, "0")).toBe(1);
    expect(nextZoom(2, "+")).toBe(2);
    expect(nextZoom(0.8, "-")).toBe(0.8);
    expect(nextZoom(1, "a")).toBeNull();
  });
  it("저장값 해석", () => {
    expect(parseZoom("1.3")).toBe(1.3);
    expect(parseZoom(null)).toBe(1);
    expect(parseZoom("9")).toBe(1);
  });
});

describe("badge and tabs", () => {
  it("배지 글자", () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(3)).toBe("3");
    expect(badgeText(9)).toBe("9");
    expect(badgeText(10)).toBe("9+");
  });
  const snap = {
    global: 2,
    dms: [
      { login: "kim", name: "철수", unread: 1, hasWindow: true },
      { login: "lee", name: "영희", unread: 4, hasWindow: false },
    ],
  };
  it("전체로 연 창에는 전체 + 창 없는 친구 탭", () => {
    const tabs = buildTabs({ kind: "global" }, snap);
    expect(tabs.map((t) => [t.label, t.unread])).toEqual([["전체", 2], ["영희", 4]]);
  });
  it("친구 창으로 연 창이나 닫힌 창에는 탭이 없다", () => {
    expect(buildTabs({ kind: "dm", name: "철수" }, snap)).toEqual([]);
    expect(buildTabs(null, snap)).toEqual([]);
  });
  it("대화 비교", () => {
    expect(sameTarget({ kind: "global" }, { kind: "global" })).toBe(true);
    expect(sameTarget({ kind: "dm", name: "a" }, { kind: "dm", name: "a" })).toBe(true);
    expect(sameTarget({ kind: "dm", name: "a" }, { kind: "dm", name: "b" })).toBe(false);
    expect(sameTarget(null, { kind: "global" })).toBe(false);
  });
});
