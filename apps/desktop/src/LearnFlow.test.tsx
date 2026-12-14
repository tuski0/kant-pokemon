// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { keyInit } from "./testKeys";

const mk = (id: number) => ({ moveId: id, nameKo: `기술${id}`, desc: `설명${id}`, typeId: 1, cls: "physical", power: 40, accuracy: 100, pp: 10, curPp: 10 });
let have = 2;
let learnable: unknown[] = [];
const view = () => ({ creatureId: "a", nameKo: "가", level: 20, current: Array.from({ length: have }, (_, i) => mk(i + 1)), learnable });
const invoke = vi.fn((cmd: string, args?: any): Promise<unknown> => {
  if (cmd === "get_moves") return Promise.resolve(view());
  if (cmd === "learn_move") {
    have = Math.min(4, have + 1);
    return Promise.resolve(view());
  }
  return Promise.reject("other");
});
const scenes: { text: string; onAdvance?: () => void }[] = [];
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));
vi.mock("./sound", () => ({ sfx: () => {} }));
vi.mock("./ui", () => ({ useUi: () => ({ setScene: (s: any) => s && scenes.push(s) }) }));

import { LearnFlow, newMovesAt } from "./LearnFlow";

const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
const key = (k: string) => act(async () => { fireEvent.keyDown(window, keyInit(k)); for (let i = 0; i < 5; i++) await Promise.resolve(); });
const learnCalls = () => invoke.mock.calls.filter((c) => c[0] === "learn_move").map((c) => c[1]);
const last = () => scenes[scenes.length - 1]!;
const setup = () => {
  const onDone = vi.fn();
  const r = render(<LearnFlow creature={{ id: "a", nameKo: "가", speciesId: 1 }} level={20} onDone={onDone} />);
  return { ...r, onDone };
};

beforeEach(() => {
  (Element.prototype as any).scrollIntoView = () => {};
  have = 2;
  scenes.length = 0;
  learnable = [{ ...mk(9), level: 20 }];
});
afterEach(() => { cleanup(); invoke.mockClear(); });

describe("LearnFlow(이상한사탕 기술 배우기)", () => {
  it("newMovesAt: 그 레벨에 배우는 비용 없는 기술만", () => {
    const d = { learnable: [{ ...mk(1), level: 20 }, { ...mk(2), level: 19 }, { ...mk(3), level: 20, cost: 2000 }] } as any;
    expect(newMovesAt(d, 20).map((m) => m.moveId)).toEqual([1]);
  });

  it("새 기술이 없으면 바로 끝난다", async () => {
    learnable = [];
    const { onDone } = setup();
    await flush();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(learnCalls()).toEqual([]);
  });

  it("칸이 비어 있으면 바로 배우고 대사를 넘기면 끝난다", async () => {
    const { onDone } = setup();
    await flush();
    expect(learnCalls()).toEqual([{ creatureId: "a", moveId: 9, forgetSlot: undefined }]);
    expect(last().text).toBe("가는 기술9을(를) 배웠다!");
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => { last().onAdvance!(); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("4개면 묻고, 예 → 잊을 기술 고르기(나란히 비교) → 그 칸을 잊고 배운다", async () => {
    have = 4;
    const { container, onDone } = setup();
    await flush();
    expect(last().text).toContain("다른 기술을 잊게 할까요?");
    expect(learnCalls()).toEqual([]);
    expect(container.textContent).toContain("예");
    await key("z"); // 예
    expect(container.textContent).toContain("잊을 기술을 고르세요");
    await key("ArrowDown");
    expect(container.textContent).toContain("잊을 기술 · 기술2");
    expect(container.textContent).toContain("새 기술 · 기술9");
    expect(container.textContent).toContain("설명2");
    await key("z"); // 고르기 → 한 번 더 확인
    expect(learnCalls()).toEqual([]);
    expect(container.textContent).toContain("기술2을(를) 잊고 기술9을(를) 배울까요?");
    await key("x"); // 아니요 → 목록으로
    expect(container.textContent).toContain("잊을 기술을 고르세요");
    await key("z");
    await key("z"); // 예
    expect(learnCalls()).toEqual([{ creatureId: "a", moveId: 9, forgetSlot: 1 }]);
    expect(last().text).toContain("기술을 잊고");
    await act(async () => { last().onAdvance!(); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("4개일 때 아니요·B 는 포기(배우지 않는다), 잊을 기술 고르는 중 B 도 포기", async () => {
    have = 4;
    const a = setup();
    await flush();
    await key("ArrowRight"); // 아니요
    await key("z");
    expect(learnCalls()).toEqual([]);
    expect(last().text).toContain("배우는 것을 포기했다");
    await act(async () => { last().onAdvance!(); });
    expect(a.onDone).toHaveBeenCalledTimes(1);
    cleanup();
    scenes.length = 0;
    const b = setup();
    await flush();
    await key("z"); // 예 → 고르기
    await key("x"); // B 포기
    expect(learnCalls()).toEqual([]);
    expect(last().text).toContain("배우는 것을 포기했다");
    await act(async () => { last().onAdvance!(); });
    expect(b.onDone).toHaveBeenCalledTimes(1);
  });

  it("기술이 여러 개면 차례로(앞의 것이 끝나야 다음)", async () => {
    learnable = [{ ...mk(9), level: 20 }, { ...mk(10), level: 20 }];
    const { onDone } = setup();
    await flush();
    expect(learnCalls().length).toBe(1);
    await act(async () => { last().onAdvance!(); });
    await flush();
    expect(learnCalls().map((c: any) => c.moveId)).toEqual([9, 10]);
    expect(onDone).not.toHaveBeenCalled();
  });
});
