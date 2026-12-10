import type { Rng } from "@kant/battle";

/** 바위깨기로 바위를 부술 때 꼬마돌이 튀어나올 확률(2026-11-25 결정, 약 30%). */
export const ROCK_ENCOUNTER_RATE = 0.3;
/** 튀어나온 꼬마돌: 알프의 유적 풀숲 꼬마돌(Lv.22~25, 2026-12-10 초반 상향 전 12~16)과 같은 레벨. 원작은 꼬마돌 Lv.3~14 였다. */
export const ROCK_ENCOUNTER = { id: 74, min: 22, max: 25 } as const;
/** 바위를 부순 뒤 전투를 시작하기까지 허용하는 시간(앱이 대사 뒤에 시작하므로 넉넉히) */
export const ROCK_TICKET_MS = 60_000;

/**
 * 바위깨기 만남 표(메모리): 부술 때 서버가 굴려 걸리면 그 계정에 짧은 시간 유효한 표를 준다. 야생 전투 시작이 한 번 쓴다.
 * 접속이 끊기거나 서버가 다시 켜지면 사라진다(전투 기회를 잃을 뿐이다).
 */
export class RockTickets {
  private readonly tickets = new Map<string, number>();
  constructor(private readonly now: () => number = Date.now) {}

  /** 확률을 굴려 걸리면 표를 주고 true. 안 걸리면 있던 표를 지운다. */
  roll(accountId: string, rng: Pick<Rng, "int">): boolean {
    const hit = rng.int(1000) < ROCK_ENCOUNTER_RATE * 1000;
    if (hit) this.tickets.set(accountId, this.now() + ROCK_TICKET_MS);
    else this.tickets.delete(accountId);
    return hit;
  }

  /** 유효한 표가 있는지(쓰지는 않는다: 전투 시작이 실패하면 표를 남겨 다시 시도할 수 있게 한다). */
  has(accountId: string): boolean {
    const until = this.tickets.get(accountId);
    return until !== undefined && this.now() <= until;
  }

  /** 표를 쓴다(전투가 시작된 뒤). */
  consume(accountId: string): void {
    this.tickets.delete(accountId);
  }
}
