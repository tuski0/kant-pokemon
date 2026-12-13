// 필드 걷기 키를 켤지 정하는 스위치. 아래 화면이 홈일 때만 켠다(Game 이 정하고 FieldView 가 읽는다).
import { useSyncExternalStore } from "react";

let enabled = false;
const listeners = new Set<() => void>();

export function setFieldKeysEnabled(on: boolean): void {
  if (enabled === on) return;
  enabled = on;
  listeners.forEach((listener) => listener());
}

export function fieldKeysEnabled(): boolean {
  return enabled;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 필드가 보여도 홈 이외 화면에서는 조작 안내를 숨긴다. */
export function useFieldKeysEnabled(): boolean {
  return useSyncExternalStore(subscribe, fieldKeysEnabled, fieldKeysEnabled);
}
