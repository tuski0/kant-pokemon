// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { REGIONS } from "@kant/shared";
import { keyInit } from "./testKeys";

let result: unknown = { ok: true, x: 76, y: 68, nameKo: "광장", byNameKo: "피죤" };
let fail: string | null = null;
const invoke = vi.fn((cmd: string) => (cmd === "fly_to" ? (fail ? Promise.reject(fail) : Promise.resolve(result)) : Promise.reject("other")));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));

import { FlyRow } from "./FlyRow";

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const gen1 = REGIONS.find((r) => r.generation === 1)!.id;
const gen2 = REGIONS.find((r) => r.generation === 2)!.id;
const gen3 = REGIONS.find((r) => r.generation === 3)!.id;

afterEach(() => { cleanup(); invoke.mockClear(); fail = null; result = { ok: true, x: 76, y: 68, nameKo: "광장", byNameKo: "피죤" }; });

describe("FlyRow(타운맵 이동 버튼)", () => {
  it("광장을 고르고 이동을 누르면 fly_to(plaza)를 부르고 결과를 넘긴다", async () => {
    const onFlown = vi.fn();
    const { getByText } = render(<FlyRow pick="plaza" locked={false} blocked={false} onFlown={onFlown} />);
    fireEvent.click(getByText(/이동/));
    await flush();
    expect(invoke).toHaveBeenCalledWith("fly_to", { town: "plaza" });
    expect(onFlown).toHaveBeenCalledWith(result);
  });
  it("1세대 지역은 tc-town, A 키로도 이동한다", async () => {
    const onFlown = vi.fn();
    render(<FlyRow pick={gen1} locked={false} blocked={false} onFlown={onFlown} />);
    await act(async () => { fireEvent.keyDown(window, keyInit("z")); });
    await flush();
    expect(invoke).toHaveBeenCalledWith("fly_to", { town: "tc-town" });
    expect(onFlown).toHaveBeenCalledTimes(1);
  });
  it("실패하면 이유를 보이고 이동하지 않는다", async () => {
    fail = "no_badge";
    const onFlown = vi.fn();
    const { getByText, container } = render(<FlyRow pick="plaza" locked={false} blocked={false} onFlown={onFlown} />);
    fireEvent.click(getByText(/이동/));
    await flush();
    expect(onFlown).not.toHaveBeenCalled();
    expect(container.textContent).toContain("뱃지가 없어 쓸 수 없다");
  });
  it("고향 마을과 같은 지역을 골라도 서버에 묻는다(실제 위치 판정은 서버가 한다)", async () => {
    const onFlown = vi.fn();
    const { getByText } = render(<FlyRow pick={gen1} locked={false} blocked={false} onFlown={onFlown} />);
    fireEvent.click(getByText(/이동/));
    await flush();
    expect(invoke).toHaveBeenCalledWith("fly_to", { town: "tc-town" });
    expect(onFlown).toHaveBeenCalledTimes(1);
  });
  it("서버가 이미 그 마을 안이라고 하면(already_here) 이동하지 않고 안내한다", async () => {
    fail = "already_here";
    const onFlown = vi.fn();
    const { getByText, container } = render(<FlyRow pick="plaza" locked={false} blocked={false} onFlown={onFlown} />);
    fireEvent.click(getByText(/이동/));
    await flush();
    expect(onFlown).not.toHaveBeenCalled();
    expect(container.textContent).toContain("이미 여기에 있다");
  });
  it("건물 안·상점 화면이 열려 있으면 이동하지 않는다", async () => {
    const { getByText, container } = render(<FlyRow pick="plaza" locked={false} blocked={true} onFlown={vi.fn()} />);
    fireEvent.click(getByText(/이동/));
    await flush();
    expect(invoke).not.toHaveBeenCalled();
    expect(container.textContent).toContain("건물 안에서는 쓸 수 없다");
  });
  it("연두(2세대)는 도라지시티(jh-town)로 간다", async () => {
    result = { ok: true, x: 59, y: 247, nameKo: "도라지시티", byNameKo: "피죤" };
    const onFlown = vi.fn();
    const { getByText } = render(<FlyRow pick={gen2} locked={false} blocked={false} onFlown={onFlown} />);
    fireEvent.click(getByText(/이동/));
    await flush();
    expect(invoke).toHaveBeenCalledWith("fly_to", { town: "jh-town" });
    expect(onFlown).toHaveBeenCalled();
  });
  it("마을이 없는 지역은 버튼이 없다", () => {
    const a = render(<FlyRow pick={gen3} locked={false} blocked={false} onFlown={vi.fn()} />);
    expect(a.container.textContent).toBe("");
    a.unmount();
    const b = render(<FlyRow pick={gen1} locked={true} blocked={false} onFlown={vi.fn()} />);
    expect(b.container.textContent).toBe("");
  });
});
