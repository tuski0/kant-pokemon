import { useSyncExternalStore } from "react";
import type { AreaMap, MiniLayout } from "./worldAreas";

/** 필드가 마지막으로 알려 준 내 위치와 월드 크기·지도 목록. 칸을 옮길 때만 바뀐다(위치만 저장, 입력 내용은 없다). */
export type FieldLoc = { x: number; y: number; w: number; h: number; maps: AreaMap[]; minis?: Record<string, MiniLayout> };

let loc: FieldLoc | null = null;
const subs = new Set<() => void>();

export const getFieldLoc = (): FieldLoc | null => loc;
export function setFieldLoc(next: FieldLoc | null): void {
  if (next && loc && next.x === loc.x && next.y === loc.y && next.maps === loc.maps && next.minis === loc.minis) return;
  loc = next;
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const useFieldLoc = (): FieldLoc | null => useSyncExternalStore(subscribe, getFieldLoc);
