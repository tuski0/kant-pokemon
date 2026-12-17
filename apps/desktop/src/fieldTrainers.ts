// 필드 트레이너(지도 `trainer:` 줄 → world.json trainers) 순수 도우미: 시야 판정·다가오는 길·막는 칸.
// 싸움 자체는 체육관 트레이너와 같은 서버 길(`trainer_start`, 이긴 기록 `trainers_get`)을 쓴다.
import type { Dir } from "@kant/field";

export interface FieldTrainer {
  id: string;
  x: number;
  y: number;
  dir: Dir;
  /** /field/npc-<sheet>.png */
  sheet: string;
  talkOnly?: boolean;
  nameKo: string;
  line: string;
  afterLine: string;
}

/** 시야(보는 방향 직선 칸 수). 체육관과 같다. */
export const FIELD_SIGHT = 4;
const VEC: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
/** 주인공 시트와 같은 4방향 줄(아래·왼·오른·위) */
export const NPC_ROW: Record<Dir, number> = { down: 0, left: 1, right: 2, up: 3 };

/** 싸우지 않고 말만 하는 사람(id 가 `npc-` 로 시작) */
export const isTalker = (t: Pick<FieldTrainer, "id">): boolean => t.id.startsWith("npc-");

export const opposite = (d: Dir): Dir => ({ up: "down", down: "up", left: "right", right: "left" } as const)[d];

/** (px,py)에서 (tx,ty)를 바라보는 방향(바로 옆·같은 줄일 때만 정확하다) */
export function dirToward(px: number, py: number, tx: number, ty: number): Dir {
  const dx = tx - px;
  const dy = ty - py;
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? "left" : "right";
  return dy < 0 ? "up" : "down";
}

const walkableChar = (c: string | undefined) => c === "." || c === "g";

export interface FieldSighted {
  trainer: FieldTrainer;
  /** 트레이너와 플레이어 사이 칸 거리(1 = 바로 앞) */
  distance: number;
}

/**
 * (px,py)에 선 플레이어를 보고 있는 트레이너. 아직 이기지 않은 싸우는 트레이너가 보는 방향 직선 4칸 안에 있고,
 * 사이에 막힌 칸(벽·물·다른 트레이너)이 없을 때만 걸린다. 여럿이면 가까운 쪽.
 */
export function sightedFieldTrainer(list: readonly FieldTrainer[], defeated: ReadonlySet<string>, collision: readonly string[], px: number, py: number): FieldSighted | null {
  let best: FieldSighted | null = null;
  const occupied = new Set(list.map((t) => `${t.x},${t.y}`));
  for (const t of list) {
    if (isTalker(t) || t.talkOnly || t.id === "red" || defeated.has(t.id)) continue;
    const [dx, dy] = VEC[t.dir];
    for (let k = 1; k <= FIELD_SIGHT; k++) {
      const x = t.x + dx * k;
      const y = t.y + dy * k;
      if (x === px && y === py) {
        if (!best || k < best.distance) best = { trainer: t, distance: k };
        break;
      }
      if (!walkableChar(collision[y]?.[x]) || occupied.has(`${x},${y}`)) break;
    }
  }
  return best;
}

/** 트레이너가 플레이어 앞 칸까지 걸어올 때 지나는 칸(트레이너 다음 칸부터 플레이어 바로 앞 칸까지) */
export function approachCells(t: Pick<FieldTrainer, "x" | "y" | "dir">, distance: number): { x: number; y: number }[] {
  const [dx, dy] = VEC[t.dir];
  return Array.from({ length: Math.max(0, distance - 1) }, (_, i) => ({ x: t.x + dx * (i + 1), y: t.y + dy * (i + 1) }));
}

/** 바라보는 칸에 선 트레이너(말 걸기) */
export function trainerInFront(list: readonly FieldTrainer[], at: { x: number; y: number; facing: Dir }): FieldTrainer | null {
  const [dx, dy] = VEC[at.facing];
  return list.find((t) => t.x === at.x + dx && t.y === at.y + dy) ?? null;
}

/** 트레이너가 서 있는 칸(막힘) */
export const trainerBlockCells = (list: readonly FieldTrainer[]): { x: number; y: number }[] => list.map((t) => ({ x: t.x, y: t.y }));

/** 트레이너 시작 오류 안내 */
export function fieldTrainerError(code: string): string {
  if (code.includes("already_defeated")) return "이미 이긴 상대다.";
  if (code.includes("no_party") || code.includes("party_fainted")) return "싸울 수 있는 포켓몬이 없다.";
  if (code.includes("battle_active")) return "지금은 싸울 수 없다.";
  return "지금은 싸울 수 없다.";
}
