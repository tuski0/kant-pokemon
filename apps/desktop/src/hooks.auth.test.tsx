// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { invoke, listen } = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen }));
import { type AuthSnapshot, useAuth } from "./hooks";

beforeEach(() => {
  vi.useFakeTimers();
  invoke.mockReset();
  listen.mockReset().mockResolvedValue(vi.fn());
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const settle = () => act(async () => { await Promise.resolve(); });

it("첫 상태 조회가 준비 중 오류로 실패하면 재조회해 로그인 화면을 복구한다", async () => {
  invoke.mockRejectedValueOnce("state not managed").mockResolvedValue({ status: "loggedOut" });
  const { result } = renderHook(useAuth);
  await settle();
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  expect(result.current.auth?.status).toBe("loggedOut");
  expect(result.current.error).toBeNull();
});

it("조회 도중 로그인 이벤트가 오면 이전 조회 결과로 덮어쓰지 않는다", async () => {
  let resolve!: (s: AuthSnapshot) => void;
  invoke.mockReturnValue(new Promise<AuthSnapshot>((r) => { resolve = r; }));
  const { result } = renderHook(useAuth);
  await settle();
  act(() => { listen.mock.calls[0]![1]({ payload: { status: "loggedIn", loginId: "player" } }); });
  await act(async () => { resolve({ status: "checking" }); });
  expect(result.current.auth?.status).toBe("loggedIn");
});

it("응답이 아예 없어도 무한 로딩 대신 재시도 가능한 오류를 표시한다", async () => {
  invoke.mockReturnValue(new Promise(() => {}));
  const { result } = renderHook(useAuth);
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(result.current.error).toContain("앱을 초기화하지 못했습니다");
  invoke.mockResolvedValue({ status: "loggedOut" });
  act(() => { result.current.retry(); });
  await settle();
  expect(result.current.auth?.status).toBe("loggedOut");
  expect(result.current.error).toBeNull();
});

it("자동 로그인 확인이 계속되면 서버 안내를 표시하고 이후 이벤트로 복구한다", async () => {
  invoke.mockResolvedValue({ status: "checking" });
  const { result } = renderHook(useAuth);
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(result.current.error).toContain("서버에서 로그인 정보를 확인하지 못했습니다");
  act(() => { listen.mock.calls[0]![1]({ payload: { status: "loggedIn" } }); });
  expect(result.current.error).toBeNull();
  expect(result.current.auth?.status).toBe("loggedIn");
});

it("구독 등록이 늦게 끝나도 해제된 컴포넌트에 리스너를 남기지 않는다", async () => {
  let resolve!: (fn: () => void) => void;
  const unlisten = vi.fn();
  listen.mockReturnValue(new Promise<() => void>((r) => { resolve = r; }));
  invoke.mockResolvedValue({ status: "loggedOut" });
  const { unmount } = renderHook(useAuth);
  unmount();
  await act(async () => { resolve(unlisten); });
  expect(unlisten).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("이벤트 구독이 실패해도 주기 조회로 상태 변경을 읽는다", async () => {
  listen.mockRejectedValue("event unavailable");
  invoke.mockResolvedValueOnce({ status: "loggedOut" }).mockResolvedValue({ status: "loggedIn" });
  const { result } = renderHook(useAuth);
  await settle();
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  expect(result.current.auth?.status).toBe("loggedIn");
});
