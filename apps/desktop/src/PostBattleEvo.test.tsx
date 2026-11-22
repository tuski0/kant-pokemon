// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { keyInit } from "./testKeys";

const invoke = vi.fn((cmd: string) => Promise.resolve(cmd === "evolve_creature" ? undefined : undefined));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));
vi.mock("./sound", () => ({ sfx: () => {} }));
vi.mock("./ui", () => ({ useUi: () => ({ setScene: () => {} }) }));

import { PostBattleEvo } from "./PostBattleEvo";

const opt = (to: number, nameKo: string) => ({ to, nameKo, kind: "level" as const, minLevel: 16, item: null, itemNameKo: null, ready: true });
const queue = [
  { creature: { id: "a", nameKo: "가", speciesId: 1 }, options: [opt(2, "나")] },
  { creature: { id: "b", nameKo: "다", speciesId: 3 }, options: [opt(4, "라"), opt(5, "마")] },
];

afterEach(() => { cleanup(); invoke.mockClear(); });

describe("PostBattleEvo", () => {
  it("후보가 하나면 바로 진화 질문, 취소하면 다음 포켓몬(후보 둘이면 고르기), 취소하면 끝난다", async () => {
    const onDone = vi.fn();
    const { container } = render(<PostBattleEvo queue={queue} onDone={onDone} />);
    await act(async () => { await Promise.resolve(); });
    expect(container.textContent).toContain("나로 진화시킬까요?");
    await act(async () => { fireEvent.keyDown(window, keyInit("x")); });
    expect(container.textContent).toContain("마");
    expect(container.textContent).toContain("라");
    expect(container.textContent).not.toContain("진화시킬까요?");
    await act(async () => { fireEvent.keyDown(window, keyInit("ArrowDown")); });
    await act(async () => { fireEvent.keyDown(window, keyInit("z")); });
    expect(container.textContent).toContain("마로 진화시킬까요?");
    await act(async () => { fireEvent.keyDown(window, keyInit("x")); });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(invoke).not.toHaveBeenCalledWith("evolve_creature", expect.anything());
  });

  it("고르기를 취소하면 그 포켓몬은 건너뛴다", async () => {
    const onDone = vi.fn();
    render(<PostBattleEvo queue={[queue[1]!]} onDone={onDone} />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { fireEvent.keyDown(window, keyInit("x")); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
