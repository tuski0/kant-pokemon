// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { aLabel, arrowOf, bLabel, dirOf, getControls, isA, isB, isBikeKey, isEnter, isFishKey, isReelKey, isRunKey, reelLabel, onControlsChange, setControls } from "./keymap";

const k = (code: string, extra: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({ code, ...extra });

afterEach(() => {
  setControls("arrows");
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("방향키 방식", () => {
  it("방향키·z·x·c", () => {
    setControls("arrows");
    expect(dirOf(k("ArrowUp"))).toBe("up");
    expect(dirOf(k("ArrowLeft"))).toBe("left");
    expect(arrowOf(k("ArrowDown"))).toBe("ArrowDown");
    expect(dirOf(k("KeyW"))).toBeNull();
    expect(isA(k("KeyZ"))).toBe(true);
    expect(isA(k("Period"))).toBe(false);
    expect(isB(k("KeyX"))).toBe(true);
    expect(isB(k("Escape"))).toBe(true);
    expect(isB(k("Backspace"))).toBe(true);
    expect(isRunKey(k("KeyX"))).toBe(true);
    expect(isRunKey(k("Escape"))).toBe(false);
    expect(isBikeKey(k("KeyC"))).toBe(true);
    expect(isBikeKey(k("Comma"))).toBe(false);
    expect([aLabel(), bLabel()]).toEqual(["z", "x"]);
  });
  it("Enter 는 A 가 아니다", () => {
    expect(isA(k("Enter"))).toBe(false);
    expect(isEnter(k("Enter"))).toBe(true);
  });
});

describe("WASD 방식", () => {
  it("WASD · . / ,", () => {
    setControls("wasd");
    expect(dirOf(k("KeyW"))).toBe("up");
    expect(dirOf(k("KeyA"))).toBe("left");
    expect(dirOf(k("KeyS"))).toBe("down");
    expect(dirOf(k("KeyD"))).toBe("right");
    expect(dirOf(k("ArrowUp"))).toBeNull();
    expect(isA(k("Period"))).toBe(true);
    expect(isA(k("KeyZ"))).toBe(false);
    expect(isA(k("Enter"))).toBe(false);
    expect(isB(k("Slash"))).toBe(true);
    expect(isB(k("KeyX"))).toBe(false);
    expect(isB(k("Escape"))).toBe(true);
    expect(isRunKey(k("Slash"))).toBe(true);
    expect(isBikeKey(k("Comma"))).toBe(true);
    expect(isBikeKey(k("KeyC"))).toBe(false);
    expect([aLabel(), bLabel()]).toEqual([".", "/"]);
  });
  it("Ctrl·Meta·Alt 조합은 무시한다", () => {
    setControls("wasd");
    expect(dirOf(k("KeyW", { ctrlKey: true }))).toBeNull();
    expect(isA(k("Period", { metaKey: true }))).toBe(false);
    expect(isB(k("Slash", { altKey: true }))).toBe(false);
  });
  it("판정은 code 로만 한다(한글 key 는 상관없다)", () => {
    setControls("wasd");
    expect(dirOf({ code: "KeyS", key: "ㄴ" } as never)).toBe("down");
  });
});

describe("저장", () => {
  it("바꾸면 localStorage 에 저장하고 구독자에게 알린다", () => {
    const f = vi.fn();
    const off = onControlsChange(f);
    setControls("wasd");
    expect(localStorage.getItem("kant.controls")).toBe("wasd");
    expect(getControls()).toBe("wasd");
    expect(f).toHaveBeenCalledTimes(1);
    off();
  });
  it("저장이 실패해도 이번 실행에서는 바뀐다", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(() => setControls("wasd")).not.toThrow();
    expect(getControls()).toBe("wasd");
  });
});

describe("불러오기", () => {
  const load = async () => {
    vi.resetModules();
    return (await import("./keymap")).getControls();
  };
  it("저장된 값을 읽는다", async () => {
    localStorage.setItem("kant.controls", "wasd");
    expect(await load()).toBe("wasd");
  });
  it("이상한 값이면 방향키", async () => {
    localStorage.setItem("kant.controls", "zzz");
    expect(await load()).toBe("arrows");
  });
  it("읽기가 실패해도 방향키", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(await load()).toBe("arrows");
  });
});

describe("낚시 키", () => {
  it("방향키 방식: 던지기 v, 끌어올리기 키보드 A", () => {
    setControls("arrows");
    expect(isFishKey(k("KeyV"))).toBe(true);
    expect(isReelKey(k("KeyA"))).toBe(true);
    expect(isReelKey(k("KeyZ"))).toBe(false);
    expect(isReelKey(k("Enter"))).toBe(false);
    expect(isReelKey(k("KeyA", { ctrlKey: true }))).toBe(false);
    expect(reelLabel()).toBe("a");
  });
  it("WASD 방식: 던지기·끌어올리기 모두 m, A 버튼(.)은 아님", () => {
    setControls("wasd");
    expect(isFishKey(k("KeyM"))).toBe(true);
    expect(isReelKey(k("KeyM"))).toBe(true);
    expect(isReelKey(k("Period"))).toBe(false);
    expect(isReelKey(k("KeyA"))).toBe(false);
    expect(reelLabel()).toBe("m");
  });
});
