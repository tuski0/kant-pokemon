// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { keyInit } from "./testKeys";
import { UiContext, type DexView, type UiState } from "./ui";

const dex = {
  total: 25, seen: 2, caught: 1,
  entries: Array.from({ length: 25 }, (_, i) => {
    const id = i + 1;
    if (id === 1) return { id, status: "caught", nameKo: "이상해씨", types: [{ id: 12, nameKo: "풀" }], genus: "씨앗포켓몬", heightDm: 7, weightHg: 69, flavor: "등에 씨앗이 있다." };
    if (id === 2) return { id, status: "seen", nameKo: "이상해풀", types: [{ id: 12, nameKo: "풀" }] };
    return { id, status: "unseen" };
  }),
};
vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string) => (cmd === "get_pokedex" ? Promise.resolve(dex) : cmd === "get_server_url" ? Promise.resolve("http://x") : Promise.reject("other")) }));

import { DexScreen } from "./DexScreen";
import { DexTop } from "./DexTop";

let top: DexView | null = null;
const Provider = ({ children }: { children: ReactNode }) => (
  <UiContext.Provider value={{ setDexView: (v: DexView | null) => { top = v; } } as unknown as UiState}>{children}</UiContext.Provider>
);
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const key = (k: string) => act(async () => { fireEvent.keyDown(window, keyInit(k)); await Promise.resolve(); });

beforeEach(() => {
  top = null;
  (Element.prototype as any).scrollIntoView = () => {};
});
afterEach(cleanup);

describe("도감 아래 화면(목록)", () => {
  it("번호순으로 잡은 것은 볼 표시, 본 것은 이름, 못 본 것은 ???", async () => {
    render(<Provider><DexScreen version={0} onBack={() => {}} /></Provider>);
    await flush();
    const rows = [...document.querySelectorAll(".dexbw-row")];
    expect(rows).toHaveLength(25);
    expect(rows[0]!.textContent).toBe("001이상해씨");
    expect(rows[0]!.querySelector(".dex-ball:not(.off)")).not.toBeNull();
    expect(rows[1]!.textContent).toBe("002이상해풀");
    expect(rows[1]!.querySelector(".dex-ball.off")).not.toBeNull();
    expect(rows[2]!.textContent).toBe("003???");
    expect(document.querySelector(".dexbw-head")!.textContent).toContain("본 2 / 잡은 1");
  });

  it("▲▼ 로 고르면 위 화면 항목이 바뀌고, 맨 끝에서 멈추며, ◀▶ 는 10칸씩 건너뛴다", async () => {
    render(<Provider><DexScreen version={0} onBack={() => {}} /></Provider>);
    await flush();
    expect(top?.entry?.id).toBe(1);
    await key("ArrowDown");
    expect(top?.entry?.id).toBe(2);
    await key("ArrowUp");
    await key("ArrowUp");
    expect(top?.entry?.id).toBe(1);
    await key("ArrowRight");
    expect(top?.entry?.id).toBe(11);
    await key("ArrowRight");
    await key("ArrowRight");
    expect(top?.entry?.id).toBe(25);
  });

  it("A 로 상세(설명 보임), 상세에서 B 는 목록으로, 목록에서 B 는 돌아가기", async () => {
    const onBack = vi.fn();
    render(<Provider><DexScreen version={0} onBack={onBack} /></Provider>);
    await flush();
    expect(top?.detail).toBe(false);
    await key("z");
    expect(top?.detail).toBe(true);
    await key("ArrowDown"); // 상세에서도 다음 포켓몬으로 넘어간다
    expect(top).toMatchObject({ detail: true });
    expect(top?.entry?.id).toBe(2);
    await key("x");
    expect(top?.detail).toBe(false);
    expect(onBack).not.toHaveBeenCalled();
    await key("x");
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe("도감 위 화면(상세)", () => {
  const show = (id: number, detail = false) =>
    render(<DexTop view={{ entry: dex.entries[id - 1] as never, detail, seen: 2, caught: 1, total: 25 }} />);
  it("잡은 종: 이름·타입·분류·키·몸무게·설명", async () => {
    show(1);
    await flush();
    const t = document.body.textContent!;
    expect(t).toContain("본 2 / 잡은 1");
    for (const w of ["No.001", "이상해씨", "풀", "씨앗포켓몬", "0.7m", "6.9kg", "등에 씨앗이 있다."]) expect(t).toContain(w);
  });
  it("본 종: 이름·타입만, 분류·키·몸무게·설명은 ???", async () => {
    show(2);
    await flush();
    const t = document.body.textContent!;
    expect(t).toContain("이상해풀");
    expect(t).toContain("분류 ???");
    expect(t).toContain("키 ??? · 몸무게 ???");
    expect(t).not.toContain("등에 씨앗");
  });
  it("못 본 종: 이름도 그림도 ???", async () => {
    show(3);
    await flush();
    expect(document.querySelector(".dex-name")!.textContent).toBe("???");
    expect(document.querySelector(".dex-art img")).toBeNull();
    expect(document.body.textContent).toContain("No.003");
  });
});
