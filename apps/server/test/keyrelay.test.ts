import { beforeEach, describe, expect, it } from "vitest";
import { KEYS_RELAY_MAX, KEYS_RELAY_MIN_GAP_MS } from "@kant/shared";
import { KeyRelay } from "../src/keyrelay.js";
import type { WsRegistry } from "../src/ws-registry.js";

type Sent = [string, { type: string; id: string; n: number }];
let sent: Sent[];
let t: number;
let online: string[];
let rostered: Set<string>;
let relay: KeyRelay;

beforeEach(() => {
  sent = [];
  t = 1000;
  online = ["a", "b", "c"];
  rostered = new Set(["a", "b", "c"]);
  const reg = {
    connectedAccountIds: () => online,
    sendToAccount: (id: string, m: Sent[1]) => sent.push([id, m]),
  } as unknown as WsRegistry;
  relay = new KeyRelay(reg, (id) => rostered.has(id), () => t);
});

describe("key relay (친구 창 흔들기)", () => {
  it("보낸 사람을 뺀 접속자에게 id 와 횟수만 넘긴다", () => {
    expect(relay.relay("a", 3)).toBe(true);
    expect(sent).toEqual([
      ["b", { type: "keys", id: "a", n: 3 }],
      ["c", { type: "keys", id: "a", n: 3 }],
    ]);
  });

  it("한 번에 받는 횟수는 상한으로 자른다", () => {
    relay.relay("a", 9999);
    expect(sent.every(([, m]) => m.n === KEYS_RELAY_MAX)).toBe(true);
    expect(KeyRelay.parse(7.9)).toBe(7);
  });

  it("숫자가 아니거나 1 미만이면 버린다", () => {
    for (const bad of [0, -3, 0.5, NaN, Infinity, "5", null, undefined, {}]) {
      expect(relay.relay("a", bad)).toBe(false);
    }
    expect(sent).toEqual([]);
  });

  it("같은 계정은 최소 간격 안에 또 오면 버리고, 간격이 지나면 다시 넘긴다", () => {
    expect(relay.relay("a", 2)).toBe(true);
    t += KEYS_RELAY_MIN_GAP_MS - 1;
    expect(relay.relay("a", 2)).toBe(false);
    t += 1;
    expect(relay.relay("a", 2)).toBe(true);
    expect(sent).toHaveLength(4); // 두 번 × 받는 사람 둘
  });

  it("간격 제한은 계정마다 따로다", () => {
    expect(relay.relay("a", 1)).toBe(true);
    expect(relay.relay("b", 1)).toBe(true);
  });

  it("roster 에 없는 사람(대표 포켓몬 없음)의 알림은 넘기지 않는다", () => {
    rostered.delete("a");
    expect(relay.relay("a", 3)).toBe(false);
    expect(sent).toEqual([]);
  });

  it("접속을 끊었다 다시 붙으면 간격 기록이 지워진다", () => {
    relay.relay("a", 1);
    relay.leave("a");
    expect(relay.relay("a", 1)).toBe(true);
  });
});
