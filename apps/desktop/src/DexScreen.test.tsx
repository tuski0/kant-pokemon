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
const current = { d: dex as unknown };
const claims: { generation: number; stage: string }[] = [];
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args?: { generation: number; stage: string }) => {
    if (cmd === "get_pokedex") return Promise.resolve(current.d);
    if (cmd === "get_server_url") return Promise.resolve("http://x");
    if (cmd === "claim_dex_reward") {
      claims.push(args!);
      return Promise.resolve({ generation: args!.generation, stage: args!.stage, alreadyClaimed: false, input: args!.stage === "half" ? 2000 : 10000, items: [], balance: 0 });
    }
    return Promise.reject("other");
  },
}));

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

  it("A 를 눌러도 상세 모드가 없고(위 화면 항목 그대로), B 는 곧바로 돌아가기", async () => {
    const onBack = vi.fn();
    render(<Provider><DexScreen version={0} onBack={onBack} /></Provider>);
    await flush();
    await key("z");
    expect(top?.entry?.id).toBe(1);
    expect(top && "detail" in top).toBe(false);
    await key("ArrowDown");
    expect(top?.entry?.id).toBe(2);
    expect(onBack).not.toHaveBeenCalled();
    await key("x");
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe("도감 세대 탭", () => {
  const big = {
    total: 251, seen: 0, caught: 0,
    entries: Array.from({ length: 251 }, (_, i) => ({ id: i + 1, status: i + 1 === 152 ? "caught" : "unseen", nameKo: "x" })),
  };
  beforeEach(() => { current.d = big; });
  afterEach(() => { current.d = dex; });

  it("탭이 보이고 Tab/Shift+Tab 으로 돌며, 커서는 그 세대 첫 칸, 머리줄은 그 세대 기준", async () => {
    render(<Provider><DexScreen version={0} onBack={() => {}} /></Provider>);
    await flush();
    expect([...document.querySelectorAll(".dexbw-tab")].map((t) => t.textContent)).toEqual(["전체", "1세대", "2세대"]);
    expect(document.querySelectorAll(".dexbw-row")).toHaveLength(251);
    await key("ArrowRight");
    await key("Tab");
    expect(document.querySelectorAll(".dexbw-row")).toHaveLength(151);
    expect(top?.entry?.id).toBe(1);
    await key("Tab");
    expect(document.querySelectorAll(".dexbw-row")).toHaveLength(100);
    expect(top?.entry?.id).toBe(152);
    expect(top?.caught).toBe(1);
    expect(top?.total).toBe(100);
    for (let i = 0; i < 11; i++) await key("ArrowRight");
    expect(top?.entry?.id).toBe(251);
    await key("Tab");
    expect(document.querySelectorAll(".dexbw-row")).toHaveLength(251);
    await act(async () => { fireEvent.keyDown(window, { ...keyInit("Tab"), shiftKey: true }); await Promise.resolve(); });
    expect(document.querySelectorAll(".dexbw-row")).toHaveLength(100);
  });

  it("탭을 클릭해도 바뀐다", async () => {
    render(<Provider><DexScreen version={0} onBack={() => {}} /></Provider>);
    await flush();
    await act(async () => { fireEvent.click(document.querySelectorAll(".dexbw-tab")[2]!); });
    expect(document.querySelectorAll(".dexbw-row")).toHaveLength(100);
  });
});

describe("도감 위 화면(상세)", () => {
  const show = (id: number) =>
    render(<DexTop view={{ entry: dex.entries[id - 1] as never, seen: 2, caught: 1, total: 25 }} />);
  it("잡은 종: 이름·타입·분류·키·몸무게·설명", async () => {
    show(1);
    await flush();
    const t = document.body.textContent!;
    expect(t).toContain("본 2 / 잡은 1");
    for (const w of ["No.001", "이상해씨", "풀", "씨앗포켓몬", "0.7m", "6.9kg", "등에 씨앗이 있다."]) expect(t).toContain(w);
    expect(document.querySelector(".dex-flavor")!.textContent).toBe("등에 씨앗이 있다.");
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

describe("세대 완성 보상 줄", () => {
  const withRewards = (half: { claimed: boolean; claimable: boolean }) => ({
    ...dex,
    rewards: [{ generation: 1, total: 25, caught: 14, half, full: { claimed: false, claimable: false } }],
  });
  beforeEach(() => { claims.length = 0; });

  it("전체 탭에는 안 보이고, 세대 탭에서 받을 수 있을 때만 '보상 받기'가 뜬다", async () => {
    current.d = withRewards({ claimed: false, claimable: true });
    render(<Provider><DexScreen version={0} onBack={() => {}} /></Provider>);
    await flush();
    expect(document.querySelector(".dexbw-reward")).toBeNull();
    await key("Tab");
    expect(document.querySelector(".dexbw-reward")!.textContent).toContain("절반 / 완성");
    expect(document.querySelector(".dexbw-claim")).not.toBeNull();
  });

  it("받은 단계는 ✓ 로 보이고 버튼은 없다", async () => {
    current.d = withRewards({ claimed: true, claimable: false });
    render(<Provider><DexScreen version={0} onBack={() => {}} /></Provider>);
    await flush();
    await key("Tab");
    expect(document.querySelector(".dexbw-reward")!.textContent).toContain("절반 ✓ / 완성");
    expect(document.querySelector(".dexbw-claim")).toBeNull();
  });

  it("버튼을 누르면 받고 안내를 띄우며, R 키도 같다(받을 게 없으면 R 은 아무 일도 안 한다)", async () => {
    current.d = withRewards({ claimed: false, claimable: true });
    render(<Provider><DexScreen version={0} onBack={() => {}} /></Provider>);
    await flush();
    await key("R");
    expect(claims).toEqual([]); // 전체 탭에서는 받을 수 없다
    await key("Tab");
    current.d = withRewards({ claimed: true, claimable: false }); // 받은 뒤 새로 불러오면 받은 상태로 온다
    await act(async () => { fireEvent.click(document.querySelector(".dexbw-claim")!); await Promise.resolve(); await Promise.resolve(); });
    expect(claims).toEqual([{ generation: 1, stage: "half" }]);
    await flush();
    expect(document.querySelector(".dexbw-notice")!.textContent).toContain("입력 2,000회");
    await flush();
    expect(document.querySelector(".dexbw-claim")).toBeNull();
    claims.length = 0;
    await key("R");
    expect(claims).toEqual([]);
  });
});
