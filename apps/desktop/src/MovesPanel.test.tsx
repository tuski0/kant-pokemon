// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { keyInit } from "./testKeys";

const mk = (id: number) => ({ moveId: id, nameKo: `기술${id}`, typeId: 1, cls: "physical", power: 40, accuracy: 100, pp: 10 });
const resp = {
  creatureId: "c", nameKo: "종", level: 30,
  current: [1, 2, 3, 4].map((id) => ({ ...mk(id), curPp: 10 })),
  learnable: [5, 6, 7, 8, 9, 10].map((id) => ({ ...mk(id), level: id, ...(id === 5 ? { cost: 2000 } : {}) })),
};
const invoke = vi.fn((cmd: string) => Promise.resolve(cmd === "get_moves" ? resp : undefined));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));
vi.mock("./sound", () => ({ sfx: () => {} }));

import { MovesPanel } from "./MovesPanel";

afterEach(() => { cleanup(); invoke.mockClear(); });

describe("MovesPanel 스크롤", () => {
  it("방향키로 내려가면 선택 항목을 보이게 scrollIntoView 한다", async () => {
    const spy = vi.fn();
    (Element.prototype as any).scrollIntoView = spy;
    render(<MovesPanel creatureId="c" nameKo="종" onClose={() => {}} />);
    await act(async () => { await Promise.resolve(); });
    spy.mockClear();
    for (let i = 0; i < 9; i++) await act(async () => { fireEvent.keyDown(window, keyInit("ArrowDown")); });
    expect(spy).toHaveBeenCalled();
    expect(spy).toHaveBeenLastCalledWith({ block: "nearest" });
    expect((spy.mock.contexts.at(-1) as Element | undefined)?.textContent).toContain("기술10");
  });
});

describe("MovesPanel 잊은 기술", () => {
  it("비용을 표시하고, 확인(예)을 눌러야 배운다. 아니요는 아무것도 하지 않는다", async () => {
    (Element.prototype as any).scrollIntoView = () => {};
    const { container } = render(<MovesPanel creatureId="c" nameKo="종" onClose={() => {}} />);
    await act(async () => { await Promise.resolve(); });
    expect(container.textContent).toContain("입력 2,000회");
    for (let i = 0; i < 4; i++) await act(async () => { fireEvent.keyDown(window, keyInit("ArrowDown")); });
    await act(async () => { fireEvent.keyDown(window, keyInit("z")); });
    expect(container.textContent).toContain("입력 2,000회를 써서 기술5을(를) 다시 떠올릴까요?");
    expect(invoke).not.toHaveBeenCalledWith("learn_move", expect.anything());
    await act(async () => { fireEvent.keyDown(window, keyInit("x")); });
    expect(container.textContent).not.toContain("다시 떠올릴까요?");
    await act(async () => { fireEvent.keyDown(window, keyInit("z")); });
    await act(async () => { fireEvent.keyDown(window, keyInit("z")); }); // 예 → 칸이 가득이라 잊을 기술 고르기
    expect(container.textContent).toContain("잊을 기술을 고르세요");
    await act(async () => { fireEvent.keyDown(window, keyInit("z")); }); // 고르기 → 한 번 더 확인
    expect(invoke).not.toHaveBeenCalledWith("learn_move", expect.anything());
    expect(container.textContent).toContain("을(를) 잊고");
    await act(async () => { fireEvent.keyDown(window, keyInit("z")); }); // 예
    expect(invoke).toHaveBeenCalledWith("learn_move", { creatureId: "c", moveId: 5, forgetSlot: 0 });
  });
});
