import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@kant/shared";
import { RECENT_MAX, RECENT_MS, addRecent, visibleRecent } from "./chatOverlay";

const msg = (id: number, from = "bob", body = "hi"): ChatMessage => ({
  id, senderId: `id-${from}`, senderLoginId: from, senderName: `N-${from}`, body, createdAtMs: id, clientMessageId: `c${id}`,
});

describe("최근 채팅 줄", () => {
  it("보낸 사람 이름과 내용을 담는다", () => {
    const l = addRecent([], msg(1, "bob", "안녕"), 1000);
    expect(l).toEqual([{ id: 1, name: "N-bob", body: "안녕", at: 1000 }]);
  });
  it("최대 3줄만 남기고 오래된 줄을 버린다", () => {
    let l = addRecent([], msg(1), 0);
    for (let i = 2; i <= 5; i++) l = addRecent(l, msg(i), i);
    expect(l.map((x) => x.id)).toEqual([3, 4, 5]);
    expect(l).toHaveLength(RECENT_MAX);
  });
  it("6초가 지난 줄은 보이지 않는다", () => {
    const l = addRecent([], msg(1), 0);
    expect(visibleRecent(l, RECENT_MS - 1)).toHaveLength(1);
    expect(visibleRecent(l, RECENT_MS)).toHaveLength(0);
  });
  it("새 글이 오면 지난 줄은 걷어내고 새 줄은 시간이 새로 시작한다", () => {
    let l = addRecent([], msg(1), 0);
    l = addRecent(l, msg(2), RECENT_MS + 10);
    expect(l.map((x) => x.id)).toEqual([2]);
    expect(l[0]!.at).toBe(RECENT_MS + 10);
  });
  it("같은 글이 두 번 와도 한 줄이다", () => {
    let l = addRecent([], msg(1), 0);
    l = addRecent(l, msg(1), 100);
    expect(l).toHaveLength(1);
  });
});
