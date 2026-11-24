// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { keyInit } from "./testKeys";

const mk = (id: number) => ({ moveId: id, nameKo: `기술${id}`, typeId: 1, cls: "physical", power: 40, accuracy: 100, pp: 10, curPp: 10 });
let targets: { id: string; speciesId: number; nameKo: string; level: number; status: string }[] = [];
let moveCount = 2;
let cdQty = 2;
const defaultInvoke = (cmd: string, args?: any): Promise<unknown> => {
  if (cmd === "hm_targets") return Promise.resolve({ item: "hm-fly", moveId: 19, nameKo: "공중날기", creatures: targets });
  if (cmd === "get_moves") return Promise.resolve({ creatureId: args.creatureId, nameKo: "x", level: 30, current: Array.from({ length: moveCount }, (_, i) => mk(i + 1)), learnable: [] });
  if (cmd === "teach_hm") return Promise.resolve({});
  if (cmd === "cd_targets") return Promise.resolve({ item: "tm-157", moveId: 157, nameKo: "스톤샤워", typeId: 6, qty: cdQty, creatures: targets });
  if (cmd === "teach_cd") return Promise.resolve({ left: --cdQty });
  return Promise.reject("other");
};
const invoke = vi.fn(defaultInvoke);
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));
vi.mock("./sound", () => ({ sfx: () => {} }));

import { HmTeach, ownedHms } from "./HmTeach";

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const key = (k: string) => act(async () => { fireEvent.keyDown(window, keyInit(k)); await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  (Element.prototype as any).scrollIntoView = () => {};
  moveCount = 2;
  cdQty = 2;
  targets = [
    { id: "a", speciesId: 1, nameKo: "가", level: 10, status: "can" },
    { id: "b", speciesId: 2, nameKo: "나", level: 11, status: "knows" },
    { id: "c", speciesId: 3, nameKo: "다", level: 12, status: "cannot" },
  ];
});
afterEach(() => { cleanup(); invoke.mockClear(); });

const setup = () => {
  const notes: (string | null)[] = [];
  const onClose = vi.fn();
  const r = render(<HmTeach item="hm-fly" nameKo="공중날기" onClose={onClose} onNote={(n) => notes.push(n?.text ?? null)} />);
  return { ...r, notes, onClose };
};

describe("HmTeach", () => {
  it("can/knows/cannot 표시를 보인다", async () => {
    const { container } = setup();
    await flush();
    const t = container.textContent ?? "";
    expect(t).toContain("가 Lv.10");
    expect(t).toContain("배울 수 있다");
    expect(t).toContain("이미 배웠다");
    expect(t).toContain("배울 수 없다");
    expect(container.querySelector('[data-status="cannot"]')).toBeTruthy();
  });

  it("knows·cannot 은 선택해도 안내만 하고 가르치지 않는다", async () => {
    const { notes } = setup();
    await flush();
    await key("ArrowDown");
    await key("z");
    expect(notes.at(-1)).toContain("이미 공중날기을(를) 배웠다");
    await key("ArrowDown");
    await key("z");
    expect(notes.at(-1)).toContain("배울 수 없다");
    expect(invoke).not.toHaveBeenCalledWith("teach_hm", expect.anything());
  });

  it("기술이 4개 미만이면 바로 배우고, 비전머신은 목록에 남는다", async () => {
    const { notes, container } = setup();
    await flush();
    await key("z");
    expect(invoke).toHaveBeenCalledWith("teach_hm", { creatureId: "a", item: "hm-fly", forgetSlot: undefined });
    expect(notes.at(-1)).toContain("가은(는) 공중날기을(를) 배웠다!");
    expect(container.textContent).toContain("누구에게 가르칠까요");
  });

  it("기술이 4개면 잊을 기술을 고른 뒤 그 칸으로 호출한다", async () => {
    moveCount = 4;
    const { container } = setup();
    await flush();
    await key("z");
    expect(container.textContent).toContain("잊을 기술을 고르세요");
    expect(invoke).not.toHaveBeenCalledWith("teach_hm", expect.anything());
    await key("ArrowDown");
    await key("ArrowDown");
    await key("z");
    expect(invoke).toHaveBeenCalledWith("teach_hm", { creatureId: "a", item: "hm-fly", forgetSlot: 2 });
  });

  it("잊을 기술 고르기에서 B 로 취소하면 호출하지 않고 목록으로 돌아간다", async () => {
    moveCount = 4;
    const { container, onClose } = setup();
    await flush();
    await key("z");
    await key("x");
    expect(invoke).not.toHaveBeenCalledWith("teach_hm", expect.anything());
    expect(container.textContent).toContain("누구에게 가르칠까요");
    expect(onClose).not.toHaveBeenCalled();
    await key("x");
    expect(onClose).toHaveBeenCalled();
  });

  it("서버 오류 코드를 짧은 안내로 바꾼다", async () => {
    invoke.mockImplementationOnce(() => Promise.resolve({ item: "hm-fly", moveId: 19, nameKo: "공중날기", creatures: targets }));
    const { notes } = setup();
    await flush();
    invoke.mockImplementation((cmd: string) => (cmd === "get_moves" ? Promise.resolve({ current: [mk(1)], learnable: [] }) : Promise.reject("battle_active")));
    await key("z");
    expect(notes.at(-1)).toBe("전투 중에는 가르칠 수 없다");
  });
});

describe("ownedHms", () => {
  it("대상 API 가 성공한 비전머신만 가진 것으로 본다", async () => {
    invoke.mockImplementation((cmd: string, a?: any) => (cmd === "hm_targets" && a.item === "hm-cut" ? Promise.resolve({}) : Promise.reject("no_item")));
    expect(await ownedHms()).toEqual(["hm-cut"]);
  });
});

describe("HmTeach (CD)", () => {
  beforeEach(() => {
    invoke.mockImplementation(defaultInvoke); // 앞 테스트가 바꿔 둔 mock 을 되돌린다
  });
  const setupCd = () => {
    const notes: (string | null)[] = [];
    const onClose = vi.fn();
    const onTaught = vi.fn();
    const r = render(<HmTeach item="tm-157" nameKo="스톤샤워" kind="cd" onClose={onClose} onNote={(n) => notes.push(n?.text ?? null)} onTaught={onTaught} />);
    return { ...r, notes, onClose, onTaught };
  };
  it("cd_targets 로 불러오고 상태(배울 수 있음/이미 배움/배울 수 없음)를 보인다", async () => {
    const { container } = setupCd();
    await flush();
    expect(invoke).toHaveBeenCalledWith("cd_targets", { item: "tm-157" });
    const t = container.textContent ?? "";
    expect(t).toContain("스톤샤워을(를) 누구에게 가르칠까요");
    expect(t).toContain("배울 수 있다");
    expect(t).toContain("배울 수 없다");
  });
  it("가르치면 teach_cd 를 부르고 가방을 다시 세게 한다. CD 가 남아 있으면 목록에 남는다", async () => {
    const { notes, container, onClose, onTaught } = setupCd();
    await flush();
    await key("z");
    expect(invoke).toHaveBeenCalledWith("teach_cd", { creatureId: "a", item: "tm-157", forgetSlot: undefined });
    expect(notes.at(-1)).toContain("가은(는) 스톤샤워을(를) 배웠다!");
    expect(onTaught).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(container.textContent).toContain("누구에게 가르칠까요");
  });
  it("마지막 CD 를 쓰면(left 0) 가방으로 돌아간다", async () => {
    cdQty = 1;
    const { onClose, notes } = setupCd();
    await flush();
    await key("z");
    expect(onClose).toHaveBeenCalled();
    expect(notes.at(-1)).toContain("배웠다!");
  });
  it("기술이 4개면 잊을 기술을 고른 뒤 그 칸으로 teach_cd 를 호출한다", async () => {
    moveCount = 4;
    const { container } = setupCd();
    await flush();
    await key("z");
    expect(container.textContent).toContain("잊을 기술을 고르세요");
    expect(invoke).not.toHaveBeenCalledWith("teach_cd", expect.anything());
    await key("ArrowDown");
    await key("z");
    expect(invoke).toHaveBeenCalledWith("teach_cd", { creatureId: "a", item: "tm-157", forgetSlot: 1 });
  });
});
