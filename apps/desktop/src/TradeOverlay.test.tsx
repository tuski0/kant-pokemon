// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const invoke = vi.fn((..._a: unknown[]): Promise<unknown> => Promise.resolve({}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));
vi.mock("./sound", () => ({ sfx: () => {}, playCry: () => {}, startBgm: () => {}, stopBgm: () => {} }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

import { TradeBottom, TradeTop } from "./TradeOverlay";
import { getTrade, handleTradeEvent, resetTrade } from "./tradeState";
import { setControls } from "./keymap";
import type { TradeMonInfo, TradeView } from "@kant/shared";

const key = (code: string) => fireEvent.keyDown(window, { code });
const flush = () => act(async () => {});
const mount = () => render(<><TradeTop /><TradeBottom /></>);
const mon = (nameKo: string, speciesId = 1): TradeMonInfo => ({ speciesId, nameKo, level: 20, nature: "용감", ability: "특성", types: [{ id: 1, nameKo: "노말" }] });
const view = (o: Partial<TradeView> = {}): TradeView => ({
  tradeId: "t1", phase: "choose", partner: { id: "b", name: "민지" }, myOfferId: null, foeChosen: false, foeMon: null, myMon: null, myConfirmed: false, foeConfirmed: false, leftMs: 90_000, ...o,
});
const creatures = {
  representativeId: "c0",
  party: ["c0"],
  // 교환은 박스 포켓몬끼리: c1·c2 가 박스 1번에 있다(c0 은 파티 대표)
  boxes: [{ box: 1, slots: ["c1", "c2", ...Array<null>(28).fill(null)] }],
  creatures: ["c0", "c1", "c2"].map((id, i) => ({ id, speciesId: i + 1, nameKo: ["알파", "베타", "감마"][i], level: 10 + i, types: [], nature: { id: 1, nameKo: "n" }, ability: { id: 1, nameKo: "a", hidden: false }, hp: 30, stats: { hp: 30 } })),
};

beforeEach(() => {
  setControls("arrows");
  invoke.mockImplementation((cmd) => Promise.resolve(cmd === "get_creatures" ? creatures : cmd === "get_server_url" ? "http://x" : {}));
});
afterEach(() => {
  cleanup();
  act(() => resetTrade());
  invoke.mockReset();
});

describe("교환 수락 창", () => {
  const invite = { type: "trade_invite" as const, inviteId: "i1", fromId: "a", fromName: "민지", expiresInMs: 30_000 };
  it("신청이 오면 문장과 예/아니요가 뜨고, 예 → trade_accept", async () => {
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "trade_accept" ? { view: view() } : cmd === "get_creatures" ? creatures : "x"));
    const { container } = mount();
    act(() => handleTradeEvent(invite));
    expect(container.textContent).toContain("민지가 교환을 신청했다! 받을까요?");
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["예", "아니요"]);
    key("KeyZ");
    await flush();
    expect(invoke).toHaveBeenCalledWith("trade_accept", { inviteId: "i1" });
    expect(getTrade().trade?.tradeId).toBe("t1");
    expect(container.textContent).toContain("민지가 포켓몬을 고르는 중");
  });
  it("아니요(B 키) → trade_decline", () => {
    mount();
    act(() => handleTradeEvent(invite));
    key("KeyX");
    expect(invoke).toHaveBeenCalledWith("trade_decline", { inviteId: "i1" });
    expect(getTrade().ui.kind).toBe("none");
  });
  it("WASD 방식에서는 / 가 B", () => {
    setControls("wasd");
    mount();
    act(() => handleTradeEvent(invite));
    key("Slash");
    expect(invoke).toHaveBeenCalledWith("trade_decline", { inviteId: "i1" });
  });
  it("창이 없을 때는 키를 가로채지 않고, 떠 있으면 새지 않으며 Enter 는 지나간다", () => {
    const other = vi.fn();
    window.addEventListener("keydown", other);
    mount();
    key("ArrowLeft");
    expect(other).toHaveBeenCalledTimes(1);
    act(() => handleTradeEvent(invite));
    key("ArrowLeft");
    key("KeyZ");
    expect(other).toHaveBeenCalledTimes(1);
    key("Enter");
    expect(other).toHaveBeenCalledTimes(2);
    window.removeEventListener("keydown", other);
  });
});

describe("포켓몬 고르기·확인", () => {
  const start = () => act(() => handleTradeEvent({ type: "trade_start", view: view() }));

  it("박스 포켓몬만 목록에 뜨고(대표·파티는 안 나온다), A → trade_offer", async () => {
    const { container } = mount();
    start();
    await flush();
    const cells = container.querySelectorAll("button.pcbox-cell");
    expect(cells).toHaveLength(30); // 박스 화면과 같은 30칸 격자
    expect(container.textContent).toContain("박스 1 / 1");
    expect(cells[0]!.getAttribute("aria-label")).toBe("베타");
    expect(cells[1]!.getAttribute("aria-label")).toBe("감마");
    expect(container.textContent).toContain("베타 Lv.11"); // 커서 칸 이름·레벨
    expect(container.querySelector('[aria-label="알파"]')).toBeNull(); // c0 은 파티 대표
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "trade_offer" ? { view: view({ myOfferId: "c1", myMon: mon("베타") }), end: null } : creatures));
    key("KeyZ"); // 첫 칸 = 박스 첫 포켓몬(베타)
    await flush();
    expect(invoke).toHaveBeenCalledWith("trade_offer", { tradeId: "t1", creatureId: "c1" });
    expect(getTrade().trade?.myOfferId).toBe("c1");
  });

  it("방향키로 칸을 옮기고 박스 끝을 넘으면 다음 박스로 간다, 내놓은 칸엔 ⇄", async () => {
    const two = { ...creatures, boxes: [creatures.boxes[0]!, { box: 2, slots: ["c0", ...Array<null>(29).fill(null)] }] };
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "get_creatures" ? two : cmd === "get_server_url" ? "http://x" : {}));
    const { container } = mount();
    start();
    await flush();
    key("ArrowRight");
    expect(container.textContent).toContain("감마 Lv.12");
    for (let i = 0; i < 5; i++) key("ArrowRight"); // 1→6칸째, 한 번 더 = 다음 박스 첫 칸
    expect(container.textContent).toContain("박스 2 / 2");
    expect(container.textContent).toContain("알파 Lv.10");
    key("ArrowLeft");
    expect(container.textContent).toContain("박스 1 / 2");
    act(() => handleTradeEvent({ type: "trade_update", view: view({ myOfferId: "c1", myMon: mon("베타") }) }));
    expect(container.querySelector('[aria-label="베타 ⇄"]')).not.toBeNull();
  });

  it("박스가 비어 있으면 안내가 뜨고 아무것도 못 낸다", async () => {
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "get_creatures" ? { ...creatures, boxes: [{ box: 1, slots: Array<null>(30).fill(null) }] } : "x"));
    const { container } = mount();
    start();
    await flush();
    key("KeyZ");
    expect(invoke).not.toHaveBeenCalledWith("trade_offer", expect.anything());
    expect(container.textContent).toContain("박스에 포켓몬이 없다");
  });

  it("교환 취소 버튼 → trade_cancel", async () => {
    const { container, getByText } = mount();
    start();
    await flush();
    expect(container.textContent).toContain("교환 취소");
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "trade_cancel" ? { view: null, end: { tradeId: "t1", result: "cancelled", reason: "cancelled" } } : creatures));
    fireEvent.click(getByText("교환 취소"));
    await flush();
    expect(invoke).toHaveBeenCalledWith("trade_cancel", { tradeId: "t1" });
  });

  it("양쪽이 고르면 서로의 정보와 확인 문장, 예 → trade_confirm, 완료 문장", async () => {
    const { container } = mount();
    start();
    await flush();
    act(() => handleTradeEvent({ type: "trade_update", view: view({ phase: "confirm", myOfferId: "c1", foeChosen: true, myMon: mon("베타", 2), foeMon: mon("델타", 4) }) }));
    expect(container.textContent).toContain("베타를 내주고 델타를 받는다. 교환할까요?");
    expect(container.textContent).toContain("성격 용감");
    expect(screen.getAllByRole("alertdialog").length).toBe(1);
    const done = { tradeId: "t1", result: "done" as const, gave: { ...mon("베타", 2), id: "c1" }, got: { ...mon("델타", 4), id: "z" } };
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "trade_confirm" ? { view: null, end: done } : "x"));
    key("KeyZ"); // 커서는 "예"
    await flush();
    expect(invoke).toHaveBeenCalledWith("trade_confirm", { tradeId: "t1" });
    expect(container.textContent).toContain("베타와 델타를 교환했다!");
    const over = vi.fn();
    window.addEventListener("kant:trade-over", over);
    key("KeyZ");
    expect(over).toHaveBeenCalledTimes(1);
    expect(getTrade().trade).toBeNull();
    window.removeEventListener("kant:trade-over", over);
  });

  it("아니요 → trade_cancel, 취소 문장", async () => {
    const { container } = mount();
    start();
    await flush();
    act(() => handleTradeEvent({ type: "trade_update", view: view({ phase: "confirm", myOfferId: "c1", foeChosen: true, myMon: mon("베타"), foeMon: mon("델타") }) }));
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "trade_cancel" ? { view: null, end: { tradeId: "t1", result: "cancelled", reason: "declined" } } : "x"));
    key("ArrowDown");
    key("KeyZ");
    await flush();
    expect(invoke).toHaveBeenCalledWith("trade_cancel", { tradeId: "t1" });
    expect(container.textContent).toContain("아무것도 바뀌지 않았다");
  });

  it("확인 창에서 B 는 다시 고르기(목록으로)", async () => {
    const { container } = mount();
    start();
    await flush();
    act(() => handleTradeEvent({ type: "trade_update", view: view({ phase: "confirm", myOfferId: "c1", foeChosen: true, myMon: mon("베타"), foeMon: mon("델타") }) }));
    key("KeyX");
    expect(container.querySelectorAll("button.pcbox-cell").length).toBe(30);
    expect(invoke).not.toHaveBeenCalledWith("trade_cancel", expect.anything());
  });

  it("상대가 끊으면(trade_end offline) 취소 문장이 뜬다", async () => {
    const { container } = mount();
    start();
    await flush();
    act(() => handleTradeEvent({ type: "trade_end", end: { tradeId: "t1", result: "cancelled", reason: "offline" } }));
    expect(container.textContent).toContain("민지가 접속을 끊어 교환이 취소되었다");
  });
});
