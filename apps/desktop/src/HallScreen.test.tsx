// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { keyInit } from "./testKeys";
import { UiContext, type OnboardScene, type UiState } from "./ui";

const hall = {
  entries: [
    { id: 2, name: "밥", clearedAtMs: 2_000_000, mine: false, party: [{ speciesId: 6, nameKo: "리자몽", level: 70 }] },
    { id: 1, name: "앨리스", clearedAtMs: 1_000_000, mine: true, party: [{ speciesId: 149, nameKo: "망나뇽", level: 90 }, { speciesId: 25, nameKo: "피카츄", level: 88 }], reward: { input: 20000, items: [{ item: "master-ball", nameKo: "마스터볼", qty: 1 }] } },
  ],
};
const calls: string[] = [];
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string) => {
    calls.push(cmd);
    if (cmd === "get_hall") return Promise.resolve(hall);
    if (cmd === "hall_finish") return Promise.resolve({ ok: true });
    if (cmd === "get_server_url") return Promise.resolve("http://x");
    return Promise.reject("other");
  },
}));
import { HallBoardPlace, HallOfFamePlace } from "./HallScreen";

let scene: OnboardScene | null = null;
const Provider = ({ children }: { children: ReactNode }) => <UiContext.Provider value={{ setScene: (s: OnboardScene | null) => { scene = s; } } as unknown as UiState}>{children}</UiContext.Provider>;
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  scene = null;
  calls.length = 0;
});
afterEach(cleanup);

describe("전당 장면", () => {
  it("내 기록의 파티를 한 마리씩 보이고 기록 완료·첫 우승 보상 뒤 도전을 끝내고 닫는다", async () => {
    const onClose = vi.fn();
    render(<Provider><HallOfFamePlace onClose={onClose} /></Provider>);
    await flush();
    expect(scene!.text).toContain("제패했다");
    const texts: string[] = [];
    const arts: (string | null)[] = [];
    for (let i = 0; i < 4; i++) {
      await act(async () => { scene!.onAdvance!(); });
      texts.push(scene!.text);
      arts.push(scene!.art);
    }
    expect(arts.slice(0, 2)).toEqual(["/sprites/149.png", "/sprites/25.png"]);
    expect(texts[2]).toContain("명예의 전당에 기록되었다");
    expect(texts[3]).toContain("입력 20,000회와 마스터볼 1개");
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { scene!.onAdvance!(); });
    await flush();
    expect(calls).toContain("hall_finish");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("전당 기록판", () => {
  it("최근 순 목록(우승자 이름·날짜)을 보이고 ▼ 로 고른 기록의 파티가 위 화면에 뜨며 B 로 닫는다", async () => {
    const onClose = vi.fn();
    const { container } = render(<Provider><HallBoardPlace onClose={onClose} /></Provider>);
    await flush();
    const rows = container.querySelectorAll(".hall-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain("밥");
    expect(rows[1]!.textContent).toContain("★ 앨리스");
    expect(scene!.text).toContain("밥 ·");
    expect(scene!.text).toContain("리자몽 Lv.70");
    await act(async () => { fireEvent.keyDown(window, keyInit("ArrowDown")); await Promise.resolve(); });
    expect(scene!.text).toContain("망나뇽 Lv.90 / 피카츄 Lv.88");
    await act(async () => { fireEvent.keyDown(window, keyInit("x")); await Promise.resolve(); });
    expect(onClose).toHaveBeenCalled();
  });
});
