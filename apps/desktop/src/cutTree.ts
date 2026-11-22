// 풀베기 나무: 바라보고 A 로 베어 낸다. 베어 낸 목록은 필드 화면이 켜져 있는 동안만 메모리에 둔다(저장·전송 없음).
import type { Dir } from "@kant/field";

export type TreeCell = { x: number; y: number };

const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** 아직 서 있는 나무 = world.json 의 나무 중 베어 낸 것을 뺀 것. */
export function standingTrees(all: readonly TreeCell[] | undefined, cut: ReadonlySet<string>): TreeCell[] {
  return (all ?? []).filter((t) => !cut.has(treeKey(t)));
}

export const treeKey = (t: TreeCell): string => `${t.x},${t.y}`;

/** 바로 앞 칸의 나무(없으면 null). */
export function treeInFront(trees: readonly TreeCell[], me: { x: number; y: number; facing: Dir }): TreeCell | null {
  const [dx, dy] = STEP[me.facing];
  return trees.find((t) => t.x === me.x + dx && t.y === me.y + dy) ?? null;
}

const CUT_ERRORS: Record<string, string> = {
  no_badge: "작은 나무다. 아직 뱃지가 없어 베어 낼 수 없다.",
  no_move_pokemon: "작은 나무다. 풀베기를 쓸 수 있는 포켓몬이 있으면 베어 낼 수 있을 것 같다.",
  battle_active: "지금은 쓸 수 없다.",
  duel_active: "지금은 쓸 수 없다.",
  trade_active: "지금은 쓸 수 없다.",
};

/** 서버 오류 코드 → 안내 문구(그 밖의 오류는 짧은 연결 안내). */
export function cutErrorText(e: unknown): string {
  return CUT_ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
}

/** 성공 대사 한 줄. */
export const cutSuccessText = (byNameKo: string): string => `${byNameKo}의 풀베기!`;
