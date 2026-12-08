import { describe, expect, it } from "vitest";
import { BUBBLE_MAX, BUBBLE_MS, nextExpiry, pruneBubbles, pushBubble, removeConversation } from "./bubbleLogic";

const b = (id: number, name?: string) => ({ id, text: `t${id}`, dashed: !name, target: name ? ({ kind: "dm", name } as const) : ({ kind: "global" } as const) });

describe("bubble stack", () => {
  it("새 글은 맨 아래(끝)에 붙고 최대 5개, 6번째가 오면 맨 위가 사라진다", () => {
    let l = pushBubble([], b(1), 0);
    for (let i = 2; i <= 6; i++) l = pushBubble(l, b(i), 0);
    expect(l.map((x) => x.id)).toEqual([2, 3, 4, 5, 6]);
    expect(l).toHaveLength(BUBBLE_MAX);
  });
  it("같은 글(id)은 다시 붙이지 않는다", () => {
    const l = pushBubble(pushBubble([], b(1), 0), b(1), 100);
    expect(l).toHaveLength(1);
  });
  it("때가 지나면 사라진다", () => {
    const l = pushBubble(pushBubble([], b(1), 0), b(2), 3000);
    expect(pruneBubbles(l, BUBBLE_MS).map((x) => x.id)).toEqual([2]);
    expect(pruneBubbles(l, BUBBLE_MS + 3000)).toEqual([]);
  });
  it("다음 사라질 시각까지 남은 시간", () => {
    const l = pushBubble(pushBubble([], b(1), 0), b(2), 3000);
    expect(nextExpiry(l, 1000)).toBe(BUBBLE_MS - 1000);
    expect(nextExpiry([], 0)).toBeNull();
  });
  it("점선 표시를 유지한다", () => {
    expect(pushBubble([], b(1), 0)[0]!.dashed).toBe(true);
  });
  it("대화를 열면 그 대화의 말풍선만 빠진다", () => {
    let l = pushBubble([], b(1, "철수"), 0);
    l = pushBubble(l, b(2), 0);
    l = pushBubble(l, b(3, "철수"), 0);
    l = pushBubble(l, b(4, "영희"), 0);
    expect(removeConversation(l, { kind: "dm", name: "철수" }).map((x) => x.id)).toEqual([2, 4]);
    expect(removeConversation(l, { kind: "global" }).map((x) => x.id)).toEqual([1, 3, 4]);
  });
});
