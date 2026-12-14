// 조작 방식(방향키 / WASD)과 키 판정을 한곳에 모은다. 판정은 e.key 가 아니라 e.code(물리 키)로 해서
// 한글 입력기가 켜져 있어도 같은 키로 동작한다. 키 내용은 저장하지 않는다(설정 값만 localStorage 에 둔다).
import { useSyncExternalStore } from "react";

export type ControlScheme = "arrows" | "wasd";
export type KeyDir = "up" | "down" | "left" | "right";
export type ArrowName = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";
type KeyLike = { code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean };

const STORAGE_KEY = "kant.controls";
const DEFAULT_SCHEME: ControlScheme = "arrows";

const CODES: Record<ControlScheme, { dir: Record<string, KeyDir>; a: string; b: string; bike: string; fish: string }> = {
  arrows: { dir: { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" }, a: "KeyZ", b: "KeyX", bike: "KeyC", fish: "KeyV" },
  wasd: { dir: { KeyW: "up", KeyS: "down", KeyA: "left", KeyD: "right" }, a: "Period", b: "Slash", bike: "Comma", fish: "KeyM" },
};
const ARROW_OF: Record<KeyDir, ArrowName> = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };

function load(): ControlScheme {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === "wasd" || v === "arrows" ? v : DEFAULT_SCHEME;
  } catch {
    return DEFAULT_SCHEME;
  }
}

let current: ControlScheme = load();
const listeners = new Set<() => void>();

export function getControls(): ControlScheme {
  return current;
}

export function setControls(s: ControlScheme): void {
  if (s !== "wasd" && s !== "arrows") return;
  current = s;
  try {
    localStorage.setItem(STORAGE_KEY, s);
  } catch {
    // 저장 실패해도 이번 실행에서는 그대로 동작한다
  }
  listeners.forEach((f) => f());
}

export function onControlsChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** 화면이 현재 방식을 따라 다시 그려지게 한다(안내 문구용). */
export function useControls(): ControlScheme {
  return useSyncExternalStore(onControlsChange, getControls, getControls);
}

const plain = (e: KeyLike) => !e.ctrlKey && !e.metaKey && !e.altKey;

/** 키를 뗄 때용: 조합키 검사 없이 코드만 본다. */
export const dirOfCode = (code: string): KeyDir | null => CODES[current].dir[code] ?? null;
export const isRunCode = (code: string): boolean => code === CODES[current].b;

export const dirOf = (e: KeyLike): KeyDir | null => (plain(e) ? dirOfCode(e.code) : null);
/** 기존 화면 코드가 쓰는 "ArrowUp" 같은 이름으로 돌려준다. */
export const arrowOf = (e: KeyLike): ArrowName | null => {
  const d = dirOf(e);
  return d ? ARROW_OF[d] : null;
};
export const isA = (e: KeyLike): boolean => plain(e) && e.code === CODES[current].a;
/** 스페이스: 타운맵 "모든 지도" 목록 켜고 끄기(조작 방식과 무관). */
export const isSpaceKey = (e: KeyLike): boolean => plain(e) && e.code === "Space";
/** R: 타운맵 지역 전체 한 장 보기 켜고 끄기(조작 방식과 무관). */
export const isRegionKey = (e: KeyLike): boolean => plain(e) && e.code === "KeyR";
/** B(취소/뒤로): 현재 방식의 B 키 + Esc + Backspace. */
export const isB = (e: KeyLike): boolean => plain(e) && (e.code === CODES[current].b || e.code === "Escape" || e.code === "Backspace");
/** Esc·Backspace 만(B 키는 제외). */
export const isEsc = (e: KeyLike): boolean => plain(e) && (e.code === "Escape" || e.code === "Backspace");
export const isRunKey = (e: KeyLike): boolean => plain(e) && isRunCode(e.code);
export const isBikeKey = (e: KeyLike): boolean => plain(e) && e.code === CODES[current].bike;
/** 낚시 키: 방향키 방식 v, WASD 방식 m. */
export const isFishKey = (e: KeyLike): boolean => plain(e) && e.code === CODES[current].fish;
/** 낚시 끌어올리기 키: 방향키 방식은 키보드 A(KeyA), WASD 방식은 낚시 키(m)를 한 번 더. */
export const isReelKey = (e: KeyLike): boolean => plain(e) && e.code === (current === "wasd" ? CODES.wasd.fish : "KeyA");
export const fishLabel = (): string => (current === "wasd" ? "m" : "v");
export const reelLabel = (): string => (current === "wasd" ? "m" : "a");
export const isEnter = (e: KeyLike): boolean => plain(e) && (e.code === "Enter" || e.code === "NumpadEnter");

export const aLabel = (): string => (current === "wasd" ? "." : "z");
export const bLabel = (): string => (current === "wasd" ? "/" : "x");
export const bikeLabel = (): string => (current === "wasd" ? "," : "c");
export const dirLabel = (): string => (current === "wasd" ? "W/A/S/D" : "방향키");
export const controlName = (s: ControlScheme = current): string => (s === "wasd" ? "WASD" : "방향키");
export const controlsHelp = (): string => `A = ${aLabel()} · B = ${bLabel()} · 달리기 = ${bLabel()} 누른 채 · 자전거 = ${bikeLabel()} · 낚시 = ${fishLabel()} (끌어올리기 = ${reelLabel()})`;
/** 현재 방식의 B 키만(Esc·Backspace 제외). */
export const isBKey = (e: KeyLike): boolean => plain(e) && e.code === CODES[current].b;
