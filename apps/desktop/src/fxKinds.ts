// 전투 연출 종류를 정하는 순수 함수. 기술마다 원작 연출을 하나씩 옮길 수는 없어서, 분류(물리·특수·변화)와 타입으로 나눠 연출한다.
export type FxKind = "contact" | "projectile" | "cast";

/** 물리 기술이지만 몸으로 부딪히지 않고 날아가는 기술 */
const RANGED_PHYSICAL = new Set(["razor-leaf", "pin-missile", "rock-throw", "bonemerang", "egg-bomb", "barrage", "spike-cannon", "vine-whip", "rock-slide", "swift", "double-kick-x"]);
/** 상대 화면 전체를 흔드는 기술 */
export const QUAKE = new Set(["earthquake", "fissure", "magnitude", "self-destruct", "explosion"]);

export function fxKindFor(m: { cls: "physical" | "special" | "status"; identifier: string }): FxKind {
  if (m.cls === "status") return "cast";
  if (m.cls === "special" || RANGED_PHYSICAL.has(m.identifier)) return "projectile";
  return "contact";
}

export type Shape = "orb" | "leaf" | "drop" | "diamond" | "ring" | "bolt" | "star";
/** 타입별 알갱이 모양(색은 타입 색을 쓴다) */
export const SHAPE_BY_TYPE: Record<number, Shape> = {
  1: "star", 2: "star", 3: "ring", 4: "orb", 5: "orb", 6: "diamond", 7: "leaf", 8: "ring", 9: "diamond",
  10: "orb", 11: "drop", 12: "leaf", 13: "bolt", 14: "ring", 15: "diamond", 16: "ring", 17: "star", 18: "star",
};
export const shapeOf = (typeId: number): Shape => SHAPE_BY_TYPE[typeId] ?? "orb";

/** 연출 요청: k 가 바뀔 때마다 한 번 재생한다. */
export type FxCall =
  | { k: number; kind: "attack"; from: 0 | 1; typeId: number; style: FxKind; quake: boolean }
  | { k: number; kind: "stage"; on: 0 | 1; up: boolean }
  | { k: number; kind: "ailment"; on: 0 | 1; status: string }
  | { k: number; kind: "heal"; on: 0 | 1 }
  | { k: number; kind: "shake" }
  | { k: number; kind: "throw"; item: string }
  | { k: number; kind: "ballshake"; times: number }
  | { k: number; kind: "caught" }
  | { k: number; kind: "broke" };
