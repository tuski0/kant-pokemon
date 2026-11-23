import { KEYS_RELAY_MAX, KEYS_RELAY_MIN_GAP_MS } from "@kant/shared";
import type { WsRegistry } from "./ws-registry.js";

/**
 * 친구 창 흔들기: 앱이 0.5초마다 보내는 "친 횟수"를 접속 중인 다른 사람에게 그대로 넘긴다.
 * 메모리에서만 다루고 저장하지 않는다. 키 내용은 받지도 않는다(횟수 하나).
 * - 횟수는 KEYS_RELAY_MAX 로 자른다.
 * - 같은 계정의 알림이 KEYS_RELAY_MIN_GAP_MS 안에 또 오면 버린다.
 * - roster 에 있는 사람(대표 포켓몬이 있는 접속자)의 알림만 넘긴다.
 */
export class KeyRelay {
  private last = new Map<string, number>();

  constructor(
    private reg: WsRegistry,
    private isRostered: (id: string) => boolean,
    private now: () => number = Date.now,
  ) {}

  /** 보낼 횟수로 다듬는다. 정수가 아니거나 1 미만이면 null. */
  static parse(raw: unknown): number | null {
    if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
    const n = Math.floor(raw);
    return n < 1 ? null : Math.min(n, KEYS_RELAY_MAX);
  }

  /** from 계정이 n 번 쳤다. 넘겼으면 true. */
  relay(from: string, raw: unknown): boolean {
    const n = KeyRelay.parse(raw);
    if (n === null || !this.isRostered(from)) return false;
    const t = this.now();
    const prev = this.last.get(from);
    if (prev !== undefined && t - prev < KEYS_RELAY_MIN_GAP_MS) return false;
    this.last.set(from, t);
    for (const other of this.reg.connectedAccountIds()) {
      if (other !== from) this.reg.sendToAccount(other, { type: "keys", id: from, n });
    }
    return true;
  }

  /** 접속이 끊겼다. */
  leave(id: string) {
    this.last.delete(id);
  }
}
