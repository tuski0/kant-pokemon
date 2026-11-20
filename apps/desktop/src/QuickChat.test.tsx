// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { QuickChatInput } from "./QuickChat";
import { getOverlay, setQuickOpen, setQuickSender } from "./chatOverlay";

afterEach(() => {
  cleanup();
  act(() => setQuickSender(null));
});

describe("QuickChatInput", () => {
  it("보내는 함수가 없으면(가입 전) 열려도 보이지 않는다", () => {
    const { container } = render(<QuickChatInput />);
    act(() => setQuickOpen(true));
    expect(container.querySelector(".quick-chat")).toBeNull();
  });
  it("Enter 로 전송하고 닫는다, 한글 조합 중 Enter 는 보내지 않는다", async () => {
    const sender = vi.fn(async () => null);
    const { container } = render(<QuickChatInput />);
    act(() => { setQuickSender(sender); setQuickOpen(true); });
    const input = container.querySelector("input")!;
    expect(container.textContent).toContain("전체:");
    fireEvent.change(input, { target: { value: " 안녕 " } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(sender).not.toHaveBeenCalled();
    await act(async () => { fireEvent.keyDown(input, { key: "Enter" }); });
    expect(sender).toHaveBeenCalledWith("안녕");
    expect(getOverlay().quickOpen).toBe(false);
  });
  it("Esc 는 글자가 있어도 닫는다", () => {
    const { container } = render(<QuickChatInput />);
    act(() => { setQuickSender(async () => null); setQuickOpen(true); });
    const input = container.querySelector("input")!;
    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(getOverlay().quickOpen).toBe(false);
  });
  it("전송에 실패하면 열어 둔 채 토스트로 원인을 보인다", async () => {
    const toast = vi.fn();
    window.addEventListener("kant:toast", toast);
    const { container } = render(<QuickChatInput />);
    act(() => { setQuickSender(async () => "너무 빨리 보내고 있습니다"); setQuickOpen(true); });
    const input = container.querySelector("input")!;
    fireEvent.change(input, { target: { value: "a" } });
    await act(async () => { fireEvent.keyDown(input, { key: "Enter" }); });
    expect(toast).toHaveBeenCalled();
    expect(getOverlay().quickOpen).toBe(true);
    window.removeEventListener("kant:toast", toast);
  });
});
