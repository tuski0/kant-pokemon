// 말풍선 쌓기: 한 창 위에 최대 5개, 새 글이 맨 아래로 들어와 위로 밀리고 6번째가 오면 맨 위가 사라진다.
// 각 말풍선은 BUBBLE_MS 뒤에 사라진다.
import { type ChatTarget, sameTarget } from "./chatWindow";

export const BUBBLE_MAX = 5;
/** 말풍선이 떠 있는 시간(ms). 앱 상수 하나. */
export const BUBBLE_MS = 6000;

export interface BubbleItem {
  id: number;
  text: string;
  dashed: boolean;
  /** 누르면 열 대화. */
  target: ChatTarget;
  /** 사라질 시각(ms). */
  until: number;
}

/** 새 말풍선을 맨 아래에 붙인다. 같은 글(id)은 다시 붙이지 않고, 5개를 넘으면 맨 위(오래된 것)부터 버린다. */
export function pushBubble(list: BubbleItem[], b: { id: number; text: string; dashed: boolean; target: ChatTarget }, now: number): BubbleItem[] {
  const alive = pruneBubbles(list, now);
  if (alive.some((x) => x.id === b.id)) return alive;
  return [...alive, { ...b, until: now + BUBBLE_MS }].slice(-BUBBLE_MAX);
}

/** 사라질 때가 된 것을 뺀다. */
export const pruneBubbles = (list: BubbleItem[], now: number): BubbleItem[] => list.filter((x) => x.until > now);

/** 다음에 사라질 시각까지 남은 ms(없으면 null). */
export function nextExpiry(list: BubbleItem[], now: number): number | null {
  return list.length === 0 ? null : Math.max(0, Math.min(...list.map((x) => x.until)) - now);
}

/** 한 대화의 말풍선을 모두 뺀다(그 대화를 작은 창에서 열었을 때). */
export const removeConversation = (list: BubbleItem[], target: ChatTarget): BubbleItem[] => list.filter((x) => !sameTarget(x.target, target));
