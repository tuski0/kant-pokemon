// 괴력 바위(밀기)·폭포오르기(폭포 오르내리기)·암벽오르기(암벽 줄 오르내리기)의 필드 판정. 순수 함수(상태는 FieldView 가 메모리에만 둔다: 앱을 다시 켜면 바위는 제자리).
import { rockClimbMove, type Dir } from "@kant/field";
import type { TreeCell } from "./cutTree";

const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** 지도의 괴력 바위 처음 자리(월드 칸)와 밀어 옮긴 자리를 합쳐 지금 서 있는 칸 목록. moved 의 키는 처음 자리 `x,y`. */
export function boulderCells(all: readonly TreeCell[] | undefined, moved: ReadonlyMap<string, TreeCell>): TreeCell[] {
  return (all ?? []).map((b) => moved.get(`${b.x},${b.y}`) ?? b);
}

/** 바로 앞 칸의 바위(없으면 null). 처음 자리 키도 같이 돌려준다. */
export function boulderInFront(all: readonly TreeCell[] | undefined, moved: ReadonlyMap<string, TreeCell>, me: { x: number; y: number; facing: Dir }): { origin: TreeCell; at: TreeCell } | null {
  const [dx, dy] = STEP[me.facing];
  for (const o of all ?? []) {
    const at = moved.get(`${o.x},${o.y}`) ?? o;
    if (at.x === me.x + dx && at.y === me.y + dy) return { origin: o, at };
  }
  return null;
}

/**
 * 바위를 한 칸 민 자리. 밀리지 않으면 null: 뒤 칸이 지도 밖이거나 걸을 수 있는 땅('.'·풀숲 'g')이 아니거나, 높이가 다르거나, 다른 것(막는 칸 목록)이 있을 때.
 * collision/heights 는 world.json 의 격자, blocked 는 다른 바위·나무·줍기·플레이어 등 지금 서 있는 막는 칸.
 */
export function boulderPushTarget(
  at: TreeCell,
  dir: Dir,
  collision: readonly string[],
  heights: readonly (readonly number[])[],
  blocked: readonly TreeCell[],
): TreeCell | null {
  const [dx, dy] = STEP[dir];
  const nx = at.x + dx;
  const ny = at.y + dy;
  const c = collision[ny]?.[nx];
  if (c !== "." && c !== "g") return null;
  if ((heights[ny]?.[nx] ?? 0) !== (heights[at.y]?.[at.x] ?? 0)) return null;
  if (blocked.some((b) => b.x === nx && b.y === ny)) return null;
  return { x: nx, y: ny };
}

/**
 * 암벽 앞에서 A 를 눌렀을 때의 이동(암벽오르기). 암벽 줄의 반대쪽 끝 칸으로 간다(계산은 @kant/field 의 rockClimbMove).
 * collision 은 world.json 의 충돌 격자(걸을 수 있는 칸은 '.'·'g').
 */
export function climbMove(rects: readonly FallRect[] | undefined, collision: readonly string[], me: { x: number; y: number; facing: Dir }) {
  return rockClimbMove(rects, (x, y) => ".g".includes(collision[y]?.[x] ?? "#"), me);
}

export type FallRect = { x0: number; y0: number; x1: number; y1: number };

/**
 * 폭포 앞에서 A 를 눌렀을 때의 이동. 아래(남쪽) 물에서 위를 보면 폭포를 올라 위 줄 바로 위 물 칸으로(climb, 뱃지·기술 필요),
 * 위(북쪽) 물에서 아래를 보면 내려가 아래 줄 바로 아래 물 칸으로(descend, 조건 없음) 간다. 폭포 앞이 아니면 null.
 */
export function fallMove(
  falls: readonly FallRect[] | undefined,
  me: { x: number; y: number; facing: Dir },
): { kind: "climb" | "descend"; toX: number; toY: number; dir: Dir } | null {
  for (const f of falls ?? []) {
    if (me.x < f.x0 || me.x > f.x1) continue;
    if (me.facing === "up" && me.y === f.y1 + 1) return { kind: "climb", toX: me.x, toY: f.y0 - 1, dir: "up" };
    if (me.facing === "down" && me.y === f.y0 - 1) return { kind: "descend", toX: me.x, toY: f.y1 + 1, dir: "down" };
  }
  return null;
}

const CLIMB_ERRORS: Record<string, string> = {
  no_badge: "가파른 바위벽이다. 오르려면 체육관 뱃지가 1개 이상 필요하다.",
  no_move_pokemon: "가파른 바위벽이다. 파티에 암벽오르기를 배운 포켓몬이 필요하다.",
  battle_active: "지금은 쓸 수 없다.",
  duel_active: "지금은 쓸 수 없다.",
  trade_active: "지금은 쓸 수 없다.",
  too_far: "지금은 쓸 수 없다.",
  no_position: "지금은 쓸 수 없다.",
  no_field: "아직 이 바위벽에서는 암벽오르기를 쓸 수 없다.",
};
const STRENGTH_ERRORS: Record<string, string> = {
  no_badge: "큰 바위다. 아직 뱃지가 없어 밀 수 없다.",
  no_move_pokemon: "큰 바위다. 괴력을 쓸 수 있는 포켓몬이 있으면 밀 수 있을 것 같다.",
  battle_active: "지금은 쓸 수 없다.",
  duel_active: "지금은 쓸 수 없다.",
  trade_active: "지금은 쓸 수 없다.",
};
const FALL_ERRORS: Record<string, string> = {
  no_badge: "큰 폭포다. 아직 뱃지가 없어 오를 수 없다.",
  no_move_pokemon: "큰 폭포다. 폭포오르기를 쓸 수 있는 포켓몬이 있으면 오를 수 있을 것 같다.",
  battle_active: "지금은 쓸 수 없다.",
  duel_active: "지금은 쓸 수 없다.",
  trade_active: "지금은 쓸 수 없다.",
};

export const climbErrorText = (e: unknown): string => CLIMB_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
/** 조건이 맞을 때 묻는 문장(A 예, B 아니오) */
export const climbAskText = (byNameKo: string): string => `가파른 바위벽이다. ${byNameKo}의 암벽오르기를 쓸까?`;
export const climbSuccessText = (byNameKo: string): string => `${byNameKo}의 암벽오르기!`;
export const strengthErrorText = (e: unknown): string => STRENGTH_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
export const fallErrorText = (e: unknown): string => FALL_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
export const strengthSuccessText = (byNameKo: string): string => `${byNameKo}의 괴력!`;
export const fallSuccessText = (byNameKo: string): string => `${byNameKo}의 폭포오르기!`;
export const BOULDER_STUCK_TEXT = "바위가 꿈쩍도 하지 않는다.";
