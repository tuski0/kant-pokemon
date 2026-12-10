// 열매나무: 나무마다 계정당 한국 시간(KST) 하루에 한 번 열매를 딴다. 딴 나무 목록은 서버가 기억하고(berries_get), 앱은 메모리에만 둔다.
// 나무는 따기 전·후 모두 길을 막는다(빈 나무 그림만 바뀐다). 입력 문자열·키는 다루지 않는다.
import { kstDay } from "@kant/shared";
import type { Dir } from "@kant/field";

const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export type BerryCell = { id: string; item: string; frame: number; x: number; y: number };

/** 바로 앞 칸의 열매나무(없으면 null). */
export function berryInFront(trees: readonly BerryCell[] | undefined, me: { x: number; y: number; facing: Dir }): BerryCell | null {
  const [dx, dy] = STEP[me.facing];
  return (trees ?? []).find((b) => b.x === me.x + dx && b.y === me.y + dy) ?? null;
}

/** 오늘 딴 나무 기록. 날이 바뀌면(KST 자정) 비워 다시 딸 수 있게 한다. */
export class BerryDay {
  private day = 0;
  private set = new Set<string>();
  private roll(nowMs: number): void {
    const d = kstDay(nowMs);
    if (d !== this.day) {
      this.day = d;
      this.set = new Set();
    }
  }
  has(id: string, nowMs: number): boolean {
    this.roll(nowMs);
    return this.set.has(id);
  }
  add(id: string, nowMs: number): void {
    this.roll(nowMs);
    this.set.add(id);
  }
  /** 서버 응답으로 통째로 바꾼다(day 는 서버가 센 KST 날짜 번호). */
  load(picked: readonly string[], day: number): void {
    this.day = day;
    this.set = new Set(picked);
  }
}

const BERRY_ERRORS: Record<string, string> = {
  already_picked: "열매를 이미 땄다. 내일 다시 열린다.",
  too_far: "조금 더 가까이 가야 한다.",
  battle_active: "지금은 딸 수 없다.",
  duel_active: "지금은 딸 수 없다.",
  trade_active: "지금은 딸 수 없다.",
};
export function berryErrorText(e: unknown): string {
  return BERRY_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
}
export const berrySuccessText = (nameKo: string, qty: number): string => `${nameKo}을(를) ${qty}개 땄다!`;
