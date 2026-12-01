// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

let result: unknown = { ok: true, x: 76, y: 68, nameKo: "광장", byNameKo: "피죤" };
let fail: string | null = null;
const invoke = vi.fn((cmd: string) => (cmd === "fly_to" ? (fail ? Promise.reject(fail) : Promise.resolve(result)) : Promise.reject("other")));
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => (invoke as any)(...a) }));

import { useFly } from "./useFly";

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
afterEach(() => { cleanup(); invoke.mockClear(); fail = null; result = { ok: true, x: 76, y: 68, nameKo: "광장", byNameKo: "피죤" }; });

describe("useFly(타운맵 공중날기)", () => {
  it("fly(마을)은 fly_to 를 부르고 결과를 onFlown 으로 넘긴다", async () => {
    const onFlown = vi.fn();
    const { result: r } = renderHook(() => useFly(onFlown));
    act(() => r.current.fly("tc-town", false));
    await flush();
    expect(invoke).toHaveBeenCalledWith("fly_to", { town: "tc-town" });
    expect(onFlown).toHaveBeenCalledWith(result);
    expect(r.current.msg).toBeNull();
  });
  it("도라지시티(jh-town)로도 간다", async () => {
    const onFlown = vi.fn();
    const { result: r } = renderHook(() => useFly(onFlown));
    act(() => r.current.fly("jh-town", false));
    await flush();
    expect(invoke).toHaveBeenCalledWith("fly_to", { town: "jh-town" });
  });
  it("실패하면 이유를 보이고 이동하지 않는다(뱃지 없음·이미 그 마을)", async () => {
    const onFlown = vi.fn();
    const { result: r } = renderHook(() => useFly(onFlown));
    fail = "no_badge";
    act(() => r.current.fly("plaza", false));
    await flush();
    expect(onFlown).not.toHaveBeenCalled();
    expect(r.current.msg).toContain("뱃지가 없어 쓸 수 없다");
    fail = "already_here";
    act(() => r.current.fly("plaza", false));
    await flush();
    expect(r.current.msg).toContain("이미 여기에 있다");
    act(() => r.current.clear());
    expect(r.current.msg).toBeNull();
  });
  it("건물 안·상점 화면이 열려 있으면(blocked) 서버에 묻지 않고 안내한다", async () => {
    const { result: r } = renderHook(() => useFly(vi.fn()));
    act(() => r.current.fly("plaza", true));
    await flush();
    expect(invoke).not.toHaveBeenCalled();
    expect(r.current.msg).toContain("건물 안에서는 쓸 수 없다");
  });
});
