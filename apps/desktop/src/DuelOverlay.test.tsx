// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const invoke = vi.fn((..._a: unknown[]): Promise<unknown> => Promise.resolve({}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));
vi.mock("./sound", () => ({ sfx: () => {}, playCry: () => {}, startBgm: () => {}, stopBgm: () => {} }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

import { DuelBottom, DuelTop } from "./DuelOverlay";
import { getDuel, handleDuelEvent, openDuelSelect, resetDuel } from "./duelState";
import { resetTrade } from "./tradeState";
import { setControls } from "./keymap";
import { INITIAL_DUEL } from "./duelLogic";
import { mkView } from "./duelFixtures";

const key = (code: string) => fireEvent.keyDown(window, { code });
const flush = () => act(async () => {});
const mount = () => render(<><DuelTop /><DuelBottom /></>);

beforeEach(() => {
  setControls("arrows");
  invoke.mockImplementation(() => Promise.resolve({}));
});
afterEach(() => {
  cleanup();
  act(() => resetDuel());
  invoke.mockReset();
});

describe("대전 선택 창", () => {
  it("앞 칸 플레이어에게 A 를 누르면 3줄 창이 열리고, 방향키·A 로 대전 신청을 보낸다", async () => {
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "duel_invite" ? { inviteId: "i1", expiresInMs: 30_000 } : {}));
    const { container } = mount();
    act(() => void openDuelSelect("p1", "철수"));
    expect(container.textContent).toContain("철수와");
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["대전 신청", "교환 신청", "취소"]);
    key("KeyZ"); // 커서는 맨 위 = 대전 신청
    await flush();
    expect(invoke).toHaveBeenCalledWith("duel_invite", { targetId: "p1" });
    expect(getDuel().ui).toMatchObject({ kind: "out", inviteId: "i1", name: "철수" });
    expect(container.textContent).toContain("철수에게 대전을 신청했다");
    // 기다리는 중 B = 신청 취소
    key("KeyX");
    expect(invoke).toHaveBeenCalledWith("duel_cancel", { inviteId: "i1" });
    expect(getDuel().ui.kind).toBe("none");
  });

  it("교환 신청은 선택 창을 닫고 trade_invite 를 보낸다, 취소·B 는 창만 닫는다", async () => {
    mount();
    act(() => void openDuelSelect("p1", "철수"));
    key("ArrowDown");
    key("KeyZ");
    await flush();
    expect(invoke).toHaveBeenCalledWith("trade_invite", { targetId: "p1" });
    expect(invoke).not.toHaveBeenCalledWith("duel_invite", expect.anything());
    expect(getDuel().ui.kind).toBe("none");
    act(() => resetTrade());
    invoke.mockClear();
    act(() => void openDuelSelect("p1", "철수"));
    key("KeyX");
    expect(getDuel().ui.kind).toBe("none");
  });

  it("오류는 한국어 문구로 보인다", async () => {
    invoke.mockImplementation(() => Promise.reject("not_adjacent"));
    const { container } = mount();
    act(() => void openDuelSelect("p1", "철수"));
    key("KeyZ");
    await flush();
    expect(container.textContent).toContain("상대가 앞에 있지 않다.");
  });

  it("창이 떠 있는 동안 키가 다른 곳으로 새지 않고, 글자 입력칸에서는 건드리지 않는다", () => {
    const other = vi.fn();
    window.addEventListener("keydown", other);
    mount();
    key("ArrowLeft");
    expect(other).toHaveBeenCalledTimes(1); // 창이 없을 때는 그대로 지나간다
    act(() => void openDuelSelect("p1", "철수"));
    key("ArrowLeft");
    key("KeyZ");
    expect(other).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", other);
  });
});

describe("대전 수락 창", () => {
  const invite = { type: "duel_invite" as const, inviteId: "i1", fromId: "a", fromName: "민지", expiresInMs: 30_000 };
  it("신청이 오면 문장과 예/아니요가 뜨고, 예 → accept, 응답의 view 로 대전 상태가 저장된다", async () => {
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "duel_accept" ? { view: mkView() } : cmd === "get_server_url" ? "http://x" : {}));
    const { container } = mount();
    act(() => handleDuelEvent(invite));
    expect(container.textContent).toContain("민지가 대전을 신청했다! 받을까요?");
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["예", "아니요"]);
    key("KeyZ");
    await flush();
    expect(invoke).toHaveBeenCalledWith("duel_accept", { inviteId: "i1" });
    expect(getDuel().duel).not.toBeNull();
    // 임시 안내 대신 전투 화면: 상대 문장과 싸운다/포켓몬/도망 메뉴
    expect(container.textContent).toContain("민지가 승부를 걸어왔다!");
    expect(container.textContent).not.toContain("준비 중");
    expect(screen.queryByRole("button", { name: /항복/ })).toBeNull();
    expect(screen.getByRole("button", { name: /싸운다/ })).toBeTruthy();
  });
  it("아니요(마우스 또는 B) → decline", () => {
    mount();
    act(() => handleDuelEvent(invite));
    fireEvent.click(screen.getByRole("menuitem", { name: "아니요" }));
    expect(invoke).toHaveBeenCalledWith("duel_decline", { inviteId: "i1" });
    expect(getDuel().ui.kind).toBe("none");
    invoke.mockClear();
    act(() => handleDuelEvent({ ...invite, inviteId: "i2" }));
    key("KeyX");
    expect(invoke).toHaveBeenCalledWith("duel_decline", { inviteId: "i2" });
  });
  it("30초가 지나면 자동으로 닫힌다", () => {
    vi.useFakeTimers();
    try {
      mount();
      act(() => handleDuelEvent({ ...invite, expiresInMs: 30_000 }, Date.now()));
      expect(getDuel().ui.kind).toBe("in");
      act(() => void vi.advanceTimersByTime(30_100));
      expect(getDuel().ui.kind).toBe("info");
    } finally {
      vi.useRealTimers();
    }
  });
  it("신청한 쪽이 duel_cancelled(거절) 을 받으면 사유 문장이 뜬다", () => {
    const { container } = mount();
    act(() => void openDuelSelect("p1", "철수"));
    // 이미 신청해 기다리는 상태로 만든다
    act(() => resetDuel({ ...INITIAL_DUEL, ui: { kind: "out", inviteId: "i1", name: "철수", expiresAt: Date.now() + 30_000 } }));
    act(() => handleDuelEvent({ type: "duel_cancelled", inviteId: "i1", reason: "declined" }));
    expect(container.textContent).toContain("철수가 대전을 거절했다.");
  });
});
