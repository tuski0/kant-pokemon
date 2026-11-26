// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";

const invoke = vi.fn((cmd: string, _a?: unknown) =>
  cmd === "choose_gift" ? Promise.resolve({ creature: { nameKo: "브케인" } }) : Promise.reject("other"),
);
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));

import { StarterStep } from "./StarterStep";

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const state = {
  status: "choosing" as const,
  rerollsLeft: 0,
  candidates: [
    { speciesId: 152, nameKo: "치코리타", types: [{ id: 12, nameKo: "풀" }] },
    { speciesId: 155, nameKo: "브케인", types: [{ id: 10, nameKo: "불꽃" }] },
    { speciesId: 158, nameKo: "리아코", types: [{ id: 11, nameKo: "물" }] },
  ],
};

afterEach(() => { cleanup(); invoke.mockClear(); });

describe("StarterStep 선물 모드(2세대 열기)", () => {
  it("볼 고르기 → 예 → choose_gift(고른 종) → 확인으로 마치면 onChange 와 onBack", async () => {
    const onChange = vi.fn();
    const onBack = vi.fn();
    const { getByLabelText, getByText } = render(<StarterStep state={state} onChange={onChange} gift={{ onBack }} />);
    fireEvent.click(getByLabelText("몬스터볼 2"));
    fireEvent.click(getByText(/예/));
    await flush();
    expect(invoke).toHaveBeenCalledWith("choose_gift", { speciesId: 155 });
    expect(onChange).not.toHaveBeenCalled(); // 결과 문장을 보여 주는 동안은 아직
    fireEvent.click(getByText(/확인/));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
  it("아니요를 누르면 다시 고르고 아무것도 받지 않는다", async () => {
    const { getByLabelText, getByText } = render(<StarterStep state={state} onChange={vi.fn()} gift={{ onBack: vi.fn() }} />);
    fireEvent.click(getByLabelText("몬스터볼 1"));
    fireEvent.click(getByText(/아니요/));
    await flush();
    expect(invoke.mock.calls.map((c) => c[0])).not.toContain("choose_gift");
  });
});
