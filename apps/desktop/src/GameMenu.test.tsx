// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { GameMenu, type MenuRow } from "./GameMenu";
import { keyInit } from "./testKeys";
import { setControls } from "./keymap";

afterEach(() => { cleanup(); setControls("arrows"); });
const press = (key: string, target: Element = document.body) => act(() => { fireEvent.keyDown(target, keyInit(key)); });
const on = () => document.querySelector(".gw-row.on")?.textContent ?? "";

function Demo({ enterSelects = false, onBack, onSubmit, run }: { enterSelects?: boolean; onBack?: () => void; onSubmit?: () => void; run?: () => void }) {
  const [v, setV] = useState(1);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const rows: MenuRow[] = [
    { kind: "choice", id: "c", label: "값", value: String(v), step: (d, w) => setV(w ? (v + d + 3) % 3 : Math.min(2, Math.max(0, v + d))) },
    { kind: "field", id: "a", label: "아이디", value: a, onChange: setA },
    { kind: "field", id: "b", label: "비밀번호", value: b, onChange: setB, secret: true },
    { kind: "action", id: "go", label: "실행", run: run ?? (() => {}) },
  ];
  return <GameMenu title="시험" rows={rows} onBack={onBack} onSubmit={onSubmit} enterSelects={enterSelects} />;
}

describe("GameMenu", () => {
  it("▲▼ 로 커서를 옮기고 ◀▶ 로 값을 바꾼다(끝에서 멈춤)", () => {
    render(<Demo />);
    expect(on()).toContain("값");
    press("ArrowRight");
    press("ArrowRight");
    press("ArrowRight");
    expect(screen.getByText("2")).toBeTruthy();
    press("ArrowLeft");
    expect(screen.getByText("1")).toBeTruthy();
  });

  it("글자 칸에서는 z·방향 글자가 입력으로 가고, 위·아래 화살표로 칸을 옮긴다", () => {
    render(<Demo />);
    press("ArrowDown"); // 아이디 칸: 바로 입력 상태
    const id = screen.getByLabelText("아이디") as HTMLInputElement;
    expect(document.activeElement).toBe(id);
    press("z", id); // 입력이 가로채이지 않는다(전체 선택 등 동작은 브라우저 몫)
    expect(on()).toContain("아이디");
    press("ArrowDown", id);
    expect(document.activeElement).toBe(screen.getByLabelText("비밀번호"));
    press("ArrowUp", screen.getByLabelText("비밀번호"));
    expect(document.activeElement).toBe(id);
  });

  it("Enter: 글자 칸이 더 있으면 다음 칸, 마지막 글자 칸이면 제출", () => {
    const onSubmit = vi.fn();
    render(<Demo onSubmit={onSubmit} />);
    press("ArrowDown");
    const id = screen.getByLabelText("아이디");
    press("Enter", id);
    expect(document.activeElement).toBe(screen.getByLabelText("비밀번호"));
    expect(onSubmit).not.toHaveBeenCalled();
    press("Enter", screen.getByLabelText("비밀번호"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("z 로 실행하고, Enter 는 enterSelects 일 때만 고른다", () => {
    const run = vi.fn();
    const { unmount } = render(<Demo run={run} />);
    press("ArrowUp"); // 맨 아래(실행)로 돌아감
    expect(on()).toContain("실행");
    press("Enter");
    expect(run).not.toHaveBeenCalled();
    press("z");
    expect(run).toHaveBeenCalledTimes(1);
    unmount();
    const run2 = vi.fn();
    render(<Demo run={run2} enterSelects />);
    press("ArrowUp");
    press("Enter");
    expect(run2).toHaveBeenCalledTimes(1);
  });

  it("x 로 돌아가지만 글자 칸에서 치는 x 는 돌아가지 않는다", () => {
    const onBack = vi.fn();
    render(<Demo onBack={onBack} />);
    press("x");
    expect(onBack).toHaveBeenCalledTimes(1);
    press("ArrowDown");
    press("x", screen.getByLabelText("아이디"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("클릭하면 그 줄을 고르고 실행한다", () => {
    const run = vi.fn();
    render(<Demo run={run} />);
    fireEvent.click(screen.getByRole("menuitem", { name: "실행" }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(on()).toContain("실행");
  });

  it("WASD 방식에서는 글자 칸 밖에서 W/S 로 커서를 옮긴다", () => {
    setControls("wasd");
    render(<Demo />);
    press("s");
    expect(on()).toContain("아이디");
  });
});
