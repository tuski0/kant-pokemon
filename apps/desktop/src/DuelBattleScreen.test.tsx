// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { DuelWsMessage } from "@kant/shared";

const invoke = vi.fn((..._a: unknown[]): Promise<unknown> => Promise.resolve({}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));
vi.mock("./sound", () => ({ sfx: () => {}, playCry: () => {}, startBgm: () => {}, stopBgm: () => {} }));

import { DuelBottom, DuelTop } from "./DuelOverlay";
import { QuickChatInput } from "./QuickChat";
import { getDuel, handleDuelEvent, refreshDuel, resetDuel, subscribeDuel } from "./duelState";
import { endOf, mkView, mon, move, moveInfo } from "./duelFixtures";
import { getOverlay, setQuickOpen, setQuickSender } from "./chatOverlay";
import { isEnter, setControls } from "./keymap";

const key = (code: string) => fireEvent.keyDown(window, { code });
const flush = () => act(async () => {});
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const mount = () =>
  render(
    <>
      <DuelTop />
      <DuelBottom />
      <QuickChatInput />
    </>,
  );
const start = (v = mkView()) => act(() => handleDuelEvent({ type: "duel_start", view: v }));
const items = (c: HTMLElement) => [...c.querySelectorAll(".bs-btn")].map((b) => b.textContent?.replace("▶ ", ""));
const dialog = (c: HTMLElement) => c.querySelector(".bt-dialog")?.textContent;
const allDisabled = (c: HTMLElement) => [...c.querySelectorAll<HTMLButtonElement>(".bs-btn")].every((b) => b.disabled);
const turnMsg = (n: number): DuelWsMessage & { type: "duel_turn" } => ({
  type: "duel_turn",
  events: [
    { type: "move", side: 0, moveId: 10 },
    { type: "damage", side: 1, amount: 40, hp: 60, maxHp: 100, crit: false, effectiveness: 1 },
    { type: "move", side: 1, moveId: 20 },
    { type: "damage", side: 0, amount: 30, hp: 70, maxHp: 100, crit: false, effectiveness: 1 },
  ],
  moveInfo,
  view: mkView({
    turn: n,
    waitingReady: true,
    me: { name: "나", active: 0, party: [mon(1, "알파", 70, 100, [move(10, "몸통", 9), move(11, "휘감기")]), mon(2, "베타", 80), mon(3, "감마", 50)] },
    foe: { id: "f", name: "민지", active: { speciesId: 4, nameKo: "델타", level: 50, hp: 60, maxHp: 100, status: null }, partyTotal: 2, partyAlive: 2 },
  }),
});

beforeEach(() => {
  setControls("arrows");
  invoke.mockImplementation((cmd) => Promise.resolve(cmd === "get_server_url" ? "http://x" : {}));
});
afterEach(() => {
  cleanup();
  act(() => {
    resetDuel();
    setQuickSender(null);
    setQuickOpen(false);
  });
  invoke.mockReset();
  vi.useRealTimers();
});

describe("대전 전투 화면", () => {
  it("메뉴는 싸운다/포켓몬/도망이고 가방은 없다", () => {
    const { container } = mount();
    start();
    expect(items(container)).toEqual(["싸운다", "포켓몬", "도망"]);
    expect(container.textContent).not.toContain("가방");
    expect(container.textContent).toContain("델타"); // 상대 포켓몬 이름
    expect(container.textContent).toContain("알파"); // 내 포켓몬 이름
  });

  it("싸운다 → 5세대식 기술 칸, 커서를 올린 기술 정보가 위 화면에 보이고, 고르면 duel_action 을 보낸다", async () => {
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "duel_action" ? { resolved: false, view: mkView({ submitted: true }), events: [], moveInfo: {}, end: null } : "x"));
    const { container } = mount();
    start();
    key("KeyZ"); // 싸운다
    expect(container.querySelectorAll(".bs-mv")).toHaveLength(2);
    expect(container.querySelector(".bt-moveinfo")?.textContent).toContain("몸통");
    key("ArrowRight");
    expect(container.querySelector(".bt-moveinfo")?.textContent).toContain("휘감기");
    key("KeyZ");
    await flush();
    expect(invoke).toHaveBeenCalledWith("duel_action", { action: { kind: "move", slot: 1, turn: 0 } });
    // 골랐으면 상대를 기다린다: 위 화면 문장, 아래는 눌리지 않는다
    expect(dialog(container)).toBe("상대가 고르는 중…");
    expect(container.textContent).toContain("상대를 기다리는 중");
    expect(allDisabled(container)).toBe(true);
  });

  it("PP 가 없는 기술은 다른 기술이 남아 있으면 고를 수 없다", async () => {
    const v = mkView();
    v.me.party[0]!.moves = [move(10, "몸통", 0), move(11, "휘감기")];
    const { container } = mount();
    start(v);
    key("KeyZ");
    key("KeyZ");
    await flush();
    expect(invoke).not.toHaveBeenCalledWith("duel_action", expect.anything());
    expect(container.textContent).toContain("PP가 없는 기술");
  });

  it("포켓몬 → 교체: 이미 나온 포켓몬·쓰러진 포켓몬은 안 되고, 고르면 switch 를 보낸다", async () => {
    const v = mkView();
    v.me.party[2]!.hp = 0;
    const { container } = mount();
    start(v);
    key("ArrowRight");
    key("KeyZ"); // 포켓몬
    expect(container.querySelectorAll(".panel").length).toBeGreaterThan(0);
    key("KeyZ"); // 나와 있는 포켓몬
    expect(container.textContent).toContain("이미 나와 있습니다");
    key("ArrowDown"); // 3번(쓰러짐)
    key("KeyZ");
    expect(container.textContent).toContain("쓰러진 포켓몬은 내보낼 수 없습니다");
    expect(invoke).not.toHaveBeenCalledWith("duel_action", expect.anything());
    key("ArrowUp");
    key("ArrowRight"); // 2번
    key("KeyZ");
    await flush();
    expect(invoke).toHaveBeenCalledWith("duel_action", { action: { kind: "switch", to: 1, turn: 0 } });
  });

  it("스테일 오류는 안내하고 서버 상태를 다시 받는다", async () => {
    invoke.mockImplementation((cmd) => (cmd === "duel_action" ? Promise.reject("stale_turn") : Promise.resolve(cmd === "duel_get" ? { duel: mkView(), pendingInvite: null, lastEnd: null } : "x")));
    const { container } = mount();
    start();
    key("KeyZ");
    key("KeyZ");
    await flush();
    expect(container.textContent).toContain("화면이 어긋나");
    expect(invoke).toHaveBeenCalledWith("duel_get");
  });

  it("강제 교체: 내 포켓몬이 쓰러졌으면 교체 목록만 보이고 B 로 나갈 수 없다", async () => {
    const v = mkView({ phase: "force_switch", turn: 3 });
    v.me.party[0]!.hp = 0;
    const { container } = mount();
    start(v);
    expect(items(container)).toEqual([]); // 메뉴 없음
    expect(container.querySelectorAll(".panel").length).toBeGreaterThan(0);
    expect(container.textContent).toContain("내보낼 포켓몬");
    key("KeyX"); // B
    expect(container.querySelectorAll(".panel").length).toBeGreaterThan(0);
    expect(items(container)).toEqual([]);
    key("ArrowRight");
    key("KeyZ");
    await flush();
    expect(invoke).toHaveBeenCalledWith("duel_action", { action: { kind: "switch", to: 1, turn: 3 } });
  });

  it("강제 교체에서 상대가 고르는 중이면 위 화면에 문장, 아래는 비활성", () => {
    const { container } = mount();
    start(mkView({ phase: "force_switch", needAction: false, turn: 2 }));
    expect(dialog(container)).toBe("상대가 다음 포켓몬을 고르는 중…");
    expect(allDisabled(container)).toBe(true);
  });
});

describe("항복 확인 창", () => {
  const toConfirm = () => {
    key("ArrowDown");
    key("KeyZ"); // 도망
  };
  it("도망 → 정말 도망치겠습니까? 예/아니요, 아니요(또는 B)면 행동 선택으로 돌아온다", () => {
    const { container } = mount();
    start();
    toConfirm();
    expect(container.textContent).toContain("정말 도망치겠습니까?");
    expect(items(container)).toEqual(["예", "아니요"]);
    key("KeyZ"); // 처음 커서는 "아니요"
    expect(items(container)).toEqual(["싸운다", "포켓몬", "도망"]);
    toConfirm();
    key("KeyX");
    expect(items(container)).toEqual(["싸운다", "포켓몬", "도망"]);
    expect(invoke).not.toHaveBeenCalledWith("duel_forfeit");
  });
  it("예 → duel_forfeit → 결과 문장 → A 로 닫으면 필드로 돌아오고 파티를 다시 읽도록 알린다", async () => {
    const over = vi.fn();
    window.addEventListener("kant:duel-over", over);
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "duel_forfeit" ? { end: endOf("lose", "forfeit") } : "x"));
    const { container } = mount();
    start();
    toConfirm();
    key("ArrowLeft"); // 예
    key("KeyZ");
    await flush();
    expect(invoke).toHaveBeenCalledWith("duel_forfeit");
    expect(dialog(container)).toBe("도망쳤다… 대전에서 졌다…");
    expect(container.textContent).toContain("필드로 돌아가기");
    expect(over).not.toHaveBeenCalled();
    key("KeyZ");
    expect(getDuel().duel).toBeNull();
    expect(over).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".bs")).toBeNull();
    window.removeEventListener("kant:duel-over", over);
  });
});

describe("턴 사건 재생과 연출 끝 신호", () => {
  it("duel_turn 의 사건을 문장으로 차례로 보이고, 끝나면 duel_ready 를 보낸 뒤 다음 선택을 받는다", async () => {
    vi.useFakeTimers();
    const { container } = mount();
    start();
    const seen: string[] = [];
    const unsub = subscribeDuel(() => {
      const m = getDuel().play.session?.disp.message;
      if (m && seen[seen.length - 1] !== m) seen.push(m);
    });
    act(() => handleDuelEvent(turnMsg(1)));
    await advance(10);
    expect(dialog(container)).toBe("알파의 몸통!");
    expect(invoke).not.toHaveBeenCalledWith("duel_ready", expect.anything());
    expect(allDisabled(container)).toBe(true); // 재생 중에는 선택 못 함
    await advance(900);
    expect(dialog(container)).toBe("델타의 불꽃!");
    await advance(2000);
    expect(seen.slice(-2)).toEqual(["알파의 몸통!", "델타의 불꽃!"]);
    expect(invoke).toHaveBeenCalledWith("duel_ready", { turn: 1 });
    // 체력이 재생 결과로 맞춰졌고 다음 선택이 열린다
    expect(container.querySelector(".bt-hp")?.textContent).toContain("70/100");
    expect(getDuel().play.session?.view.turn).toBe(1);
    expect(allDisabled(container)).toBe(false);
    unsub();
  });

  it("재생 중에 다음 턴이 겹쳐 오면 줄에 쌓아 순서대로 재생하고 ready 도 순서대로 보낸다", async () => {
    vi.useFakeTimers();
    mount();
    start();
    act(() => handleDuelEvent(turnMsg(1)));
    act(() => handleDuelEvent(turnMsg(2)));
    act(() => handleDuelEvent(turnMsg(2))); // 재전송은 무시
    expect(getDuel().play.queue).toHaveLength(2);
    await advance(20_000);
    const readies = invoke.mock.calls.filter((c) => c[0] === "duel_ready").map((c) => (c[1] as { turn: number }).turn);
    expect(readies).toEqual([1, 2]);
    expect(getDuel().play.queue).toHaveLength(0);
  });

  it("재생 중 A 를 누르면 기다리지 않고 넘긴다", async () => {
    vi.useFakeTimers();
    mount();
    start();
    act(() => handleDuelEvent(turnMsg(1)));
    await advance(10);
    for (let i = 0; i < 6; i++) {
      key("KeyZ");
      await advance(1);
    }
    expect(invoke).toHaveBeenCalledWith("duel_ready", { turn: 1 });
  });

  it("상대의 교체 사건: 새 상대 포켓몬 이름이 문장과 위 화면에 보인다", async () => {
    vi.useFakeTimers();
    const { container } = mount();
    start();
    const m = turnMsg(1);
    m.events = [{ type: "switch", side: 1, to: 1 }];
    m.view = { ...m.view, foe: { ...m.view.foe, active: { speciesId: 5, nameKo: "엡실론", level: 40, hp: 90, maxHp: 90, status: null } } };
    act(() => handleDuelEvent(m));
    await advance(10);
    expect(dialog(container)).toBe("엡실론이 나타났다!");
    await advance(2000);
    expect(container.textContent).toContain("엡실론");
    expect(container.textContent).not.toContain("델타");
  });

  it("마지막 사건 뒤 duel_end: 사건 재생 → 결과 문장 → A 로 닫기", async () => {
    vi.useFakeTimers();
    const { container } = mount();
    start();
    act(() =>
      handleDuelEvent({ type: "duel_end", end: endOf("win", "faint"), events: [{ type: "faint", side: 1 }, { type: "end", winner: 0 }], moveInfo: {} }),
    );
    await advance(10);
    expect(dialog(container)).toBe("델타가 쓰러졌다!");
    await advance(2000);
    expect(dialog(container)).toBe("상대의 포켓몬이 모두 쓰러졌다! 대전에서 이겼다!");
    expect(container.textContent).not.toContain("경험치");
    key("KeyZ");
    expect(getDuel().duel).toBeNull();
  });

  it.each([[true, 1], [false, 0]])("duel_end 의 wiped=%s: 화면을 닫은 뒤 kant:whiteout 이 %i번 발생한다", async (wiped, n) => {
    vi.useFakeTimers();
    const wo = vi.fn();
    window.addEventListener("kant:whiteout", wo);
    mount();
    start();
    act(() => handleDuelEvent({ type: "duel_end", end: endOf("lose", "faint", { wiped }), events: [{ type: "faint", side: 0 }, { type: "end", winner: 1 }], moveInfo: {} }));
    await advance(5000);
    expect(wo).not.toHaveBeenCalled();
    key("KeyZ");
    expect(getDuel().duel).toBeNull();
    expect(wo).toHaveBeenCalledTimes(n);
    window.removeEventListener("kant:whiteout", wo);
  });

  it("행동 응답이 처리됨(resolved)이면 HTTP 응답의 사건도 같은 방식으로 재생하고, 같은 번호의 WebSocket 알림은 무시한다", async () => {
    vi.useFakeTimers();
    const m = turnMsg(1);
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "duel_action" ? { resolved: true, view: m.view, events: m.events, moveInfo, end: null } : "x"));
    const { container } = mount();
    start();
    key("KeyZ");
    key("KeyZ");
    await advance(10);
    expect(dialog(container)).toBe("알파의 몸통!");
    act(() => handleDuelEvent(m));
    expect(getDuel().play.queue).toHaveLength(1);
    await advance(5000);
    expect(invoke.mock.calls.filter((c) => c[0] === "duel_ready")).toHaveLength(1);
  });
});

describe("시간 표시", () => {
  it("위 화면에 턴 남은 초와 내 시간이 보이고 1초마다 줄어든다", async () => {
    vi.useFakeTimers();
    const { container } = mount();
    start();
    expect(container.querySelector(".duel-clock")?.textContent).toBe("턴 45초 · 내 시간 7:00");
    await advance(3000);
    expect(container.querySelector(".duel-clock")?.textContent).toBe("턴 42초 · 내 시간 6:57");
    // 서버가 새 값을 주면(선택 시간 시작) 그 값으로 다시 맞춘다
    act(() => handleDuelEvent({ type: "duel_phase", view: mkView({ turnLeftMs: 45_000, myBankLeftMs: 300_000 }) }));
    await advance(1000);
    expect(container.querySelector(".duel-clock")?.textContent).toBe("턴 44초 · 내 시간 4:59");
  });
});

describe("복구와 키", () => {
  it("앱을 다시 켜서 GET /duel 로 진행 중인 대전을 받으면 전투 화면이 뜬다", async () => {
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "duel_get" ? { duel: mkView({ turn: 5, submitted: true }), pendingInvite: null, lastEnd: null } : "x"));
    const { container } = mount();
    act(() => refreshDuel());
    await flush();
    expect(items(container)).toContain("싸운다");
    expect(dialog(container)).toBe("상대가 고르는 중…");
  });

  it("대전 중에도 Enter 는 지나가서 전체 채팅 입력칸이 열리고, 다른 키는 막힌다", () => {
    const other = vi.fn();
    const { container } = mount();
    start();
    act(() => setQuickSender(async () => null));
    // Game 의 Enter 처리와 같은 모양(일부러 대전 화면보다 나중에 등록)
    const onKey = (e: KeyboardEvent) => {
      other(e.code);
      if (isEnter(e)) setQuickOpen(true);
    };
    window.addEventListener("keydown", onKey, true);
    key("Digit1"); // 메뉴 단축키는 막힌다
    key("KeyW");
    expect(other).not.toHaveBeenCalled();
    act(() => key("Enter"));
    expect(other).toHaveBeenCalledWith("Enter");
    expect(getOverlay().quickOpen).toBe(true);
    const input = container.querySelector(".quick-chat input")!;
    expect(input).toBeTruthy();
    // 입력칸에 글자를 치는 동안에는 게임 키를 건드리지 않는다
    fireEvent.keyDown(input, { code: "KeyZ" });
    expect(items(container)).toEqual(["싸운다", "포켓몬", "도망"]);
    window.removeEventListener("keydown", onKey, true);
  });

  it("WASD 방식에서도 A/B 로 판정한다", () => {
    setControls("wasd");
    const { container } = mount();
    start();
    key("Period"); // A = 싸운다
    expect(container.querySelectorAll(".bs-mv")).toHaveLength(2);
    key("Slash"); // B = 뒤로
    expect(items(container)).toEqual(["싸운다", "포켓몬", "도망"]);
  });
});
