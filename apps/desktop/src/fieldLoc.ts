import { useSyncExternalStore } from "react";
import type { MapAttach, MapExit } from "@kant/field";
import { areaMapAt, type AreaMap } from "./worldAreas";

/** 필드가 마지막으로 알려 준 내 위치와 월드 크기·지도 목록. 칸을 옮길 때만 바뀐다(위치만 저장, 입력 내용은 없다).
 * exits·attach·pics 는 타운맵용 지도 연결 정보와 구간 그림 정보(world.json, 옛 서버 파일에는 없다). */
export type FieldLoc = {
  x: number;
  y: number;
  w: number;
  h: number;
  maps: AreaMap[];
  exits?: MapExit[];
  attach?: MapAttach[];
  pics?: { px: number };
  /** 건물 문(world.json doors): 타운맵 건물 이름표용 */
  doors?: { x: number; y: number; interior: string; name: string }[];
};

/** 내가 바라보는 방향을 알려 주는 함수(필드가 등록, 타운맵이 열릴 때 읽는다). 칸을 옮기지 않고 방향만 돌려도 맞는다. */
let facingSource: (() => "up" | "right" | "down" | "left" | undefined) | null = null;
export const setFacingSource = (f: typeof facingSource): void => {
  facingSource = f;
};
export const getFacing = (): "up" | "right" | "down" | "left" | undefined => facingSource?.();

/** 마지막으로 서 있던 바깥(동굴·연결 조각이 아닌) 지도의 칸: 동굴 안에서 타운맵을 열면 어느 입구로 들어왔는지 고르는 데 쓴다. 지도 안 좌표. */
export type OutdoorHint = { mapId: string; x: number; y: number };

let loc: FieldLoc | null = null;
let hint: OutdoorHint | null = null;
const subs = new Set<() => void>();

export const getFieldLoc = (): FieldLoc | null => loc;
export const getOutdoorHint = (): OutdoorHint | null => hint;
export function setFieldLoc(next: FieldLoc | null): void {
  if (next) {
    const m = areaMapAt(next.maps, next.x, next.y);
    if (m && !m.indoor && !m.id.includes("-link")) hint = { mapId: m.id, x: next.x - m.x, y: next.y - m.y };
  } else hint = null;
  if (next && loc && next.x === loc.x && next.y === loc.y && next.maps === loc.maps && next.exits === loc.exits) return;
  loc = next;
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const useFieldLoc = (): FieldLoc | null => useSyncExternalStore(subscribe, getFieldLoc);
