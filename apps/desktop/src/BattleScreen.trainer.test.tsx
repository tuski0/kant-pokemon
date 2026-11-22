// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { WildBattleView, WildResponse } from "@kant/shared";

const invoke = vi.fn((..._a: unknown[]): Promise<unknown> => Promise.resolve({}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));
vi.mock("./sound", () => ({ sfx: () => {}, playCry: () => {}, startBgm: () => {}, stopBgm: () => {} }));
vi.mock("./hooks", () => ({ useServerUrl: () => "http://x" }));
const store = vi.hoisted(() => ({ battle: null as unknown, subs: new Set<() => void>() }));
vi.mock("./ui", async () => {
  const React = await import("react");
  return {
    useUi: () => {
      const [, bump] = React.useReducer((n: number) => n + 1, 0);
      React.useEffect(() => {
        store.subs.add(bump);
        return () => void store.subs.delete(bump);
      }, []);
      return {
        battle: store.battle,
        setBattle: (b: unknown) => {
          store.battle = b;
          store.subs.forEach((f) => f());
        },
      };
    },
  };
});

import { BattleScreen, BattleTop, startSession } from "./BattleScreen";
import { setControls } from "./keymap";
import { useUi, type BattleSession } from "./ui";

const mv = { moveId: 10, identifier: "mv-10", cls: "physical" as const, nameKo: "몸통", typeId: 1, pp: 10, maxPp: 10, power: 40, accuracy: 100 };
const mon = (speciesId: number, nameKo: string, hp = 100) => ({ speciesId, nameKo, level: 30, hp, maxHp: 100, status: null, creatureId: `c${speciesId}`, moves: [mv] });
const view = (o: Partial<WildBattleView> = {}): WildBattleView => ({
  turn: 1,
  section: 0,
  player: [mon(1, "알파")],
  active: 0,
  enemy: mon(5, "바위몬"),
  pending: false,
  balls: [],
  healItems: [{ item: "potion", nameKo: "상처약", count: 2 }],
  trainer: { id: "tc-gym-leader", nameKo: "웅", remaining: 2, total: 2 },
  result: null,
  ...o,
});

function Both() {
  useUi();
  // store 는 모듈 변수이므로 매 렌더마다 현재 값을 읽는다
  return (
    <>
      {store.battle ? <BattleTop session={store.battle as BattleSession} /> : null}
      <BattleScreen />
    </>
  );
}
const mount = () => render(<Both />);
const begin = (v: WildBattleView) => {
  store.battle = startSession(v);
};
const flush = () => act(async () => {});
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const dialog = (c: HTMLElement) => c.querySelector(".bt-dialog")?.textContent;

beforeEach(() => {
  setControls("arrows");
  invoke.mockImplementation((cmd) => Promise.resolve(cmd === "get_server_url" ? "http://x" : {}));
});
afterEach(() => {
  cleanup();
  store.battle = null;
  vi.useRealTimers();
});

describe("BattleScreen 트레이너 모드", () => {
  it("시작 문구, 도망 없음, 볼 탭 없음, 남은 포켓몬", async () => {
    begin(view());
    const { container } = mount();
    await flush();
    expect(dialog(container)).toBe("웅이 승부를 걸어왔다!");
    const btns = [...container.querySelectorAll(".bs-btn")].map((b) => b.textContent?.replace("▶ ", ""));
    expect(btns).toEqual(["싸운다", "가방", "포켓몬"]);
    expect(container.textContent).toContain("남은 포켓몬 2");
    await act(async () => void fireEvent.click(container.querySelectorAll(".bs-btn")[1]!));
    const tabs = [...container.querySelectorAll(".shop-tab")].map((b) => b.textContent);
    expect(tabs).not.toContain("볼");
    expect(tabs.length).toBeGreaterThan(0);
  });

  it("야생 전투에는 도망이 그대로 있다", async () => {
    begin(view({ trainer: undefined, balls: [{ item: "poke-ball", nameKo: "몬스터볼", count: 3 }] }));
    const { container } = mount();
    await flush();
    expect(dialog(container)).toContain("야생");
    expect([...container.querySelectorAll(".bs-btn")].map((b) => b.textContent?.replace("▶ ", ""))).toEqual(["싸운다", "가방", "포켓몬", "도망"]);
  });

  it("상대가 쓰러지면 다음 포켓몬을 내보냈다는 문구와 새 상대가 나온다", async () => {
    vi.useFakeTimers();
    begin(view());
    const res: WildResponse = {
      battle: view({ turn: 2, enemy: mon(6, "돌덩이"), trainer: { id: "tc-gym-leader", nameKo: "웅", remaining: 1, total: 2 } }),
      events: [
        { type: "move", side: 0, moveId: 10 },
        { type: "damage", side: 1, amount: 100, hp: 0, maxHp: 100, crit: false, effectiveness: 1 },
        { type: "faint", side: 1 },
        { type: "switch", side: 1, to: 1 },
      ],
    };
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "wild_action" ? res : {}));
    const { container } = mount();
    await flush();
    await act(async () => void fireEvent.click(container.querySelectorAll(".bs-btn")[0]!)); // 싸운다
    await act(async () => void fireEvent.click(container.querySelector(".bs-mv")!)); // 기술
    const seen: string[] = [];
    for (let i = 0; i < 8; i++) {
      await advance(450);
      seen.push(dialog(container) ?? "");
    }
    expect(seen).toContain("바위몬이 쓰러졌다!");
    expect(seen).toContain("웅은 돌덩이를 내보냈다!");
    expect(container.querySelector(".bt-box-enemy")?.textContent).toContain("돌덩이");
  });

  it("관장을 이기면 경험치 팝업 뒤 보상 줄이 A 로 한 줄씩 넘어간다", async () => {
    vi.useFakeTimers();
    begin(view());
    const res: WildResponse = {
      battle: view({ turn: 2, enemy: mon(6, "돌덩이", 0), result: "win" }),
      events: [
        { type: "faint", side: 1 },
        { type: "exp", creatureId: "c1", nameKo: "알파", amount: 500 },
        { type: "reward", badge: "boulder", input: 3000, items: [{ item: "hm-cut", qty: 1 }] },
      ],
      balance: 5000,
    };
    invoke.mockImplementation((cmd) => Promise.resolve(cmd === "wild_action" ? res : {}));
    const { container } = mount();
    await flush();
    await act(async () => void fireEvent.click(container.querySelectorAll(".bs-btn")[0]!));
    await act(async () => void fireEvent.click(container.querySelector(".bs-mv")!));
    await advance(7000); // 문장들 + 경험치 팝업(3.5초 자동 닫힘)
    expect(dialog(container)).toBe("회색배지를 받았다!");
    await act(async () => void fireEvent.keyDown(window, { code: "KeyZ", key: "z" }));
    expect(dialog(container)).toBe("입력 3,000회를 받았다!");
    await act(async () => void fireEvent.keyDown(window, { code: "KeyZ", key: "z" }));
    expect(dialog(container)).toBe("풀베기를 받았다!");
    await act(async () => void fireEvent.keyDown(window, { code: "KeyZ", key: "z" }));
    expect(store.battle).toBeNull();
  });
});
