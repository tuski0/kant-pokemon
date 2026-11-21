import { interiorCollision, opposite, type InteriorDef, type InteriorDir, type InteriorNpc } from "@kant/shared";
import { withObjectParticle, withWaParticle } from "./josa";

export const SIGHT_RANGE = 4;
const STEP: Record<InteriorDir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export interface Sighted {
  npc: InteriorNpc;
  /** 트레이너와 플레이어 사이 칸 거리(1 = 바로 앞) */
  distance: number;
}

/** 지금 도전할 수 있는 트레이너: 아직 이기지 않았고, 바로 앞 단계(requires)를 이겼거나 앞 단계가 없다. */
export function isChallengeable(npc: InteriorNpc, defeated: readonly string[]): boolean {
  if (!npc.trainerId || defeated.includes(npc.trainerId)) return false;
  return !npc.requires || defeated.includes(npc.requires);
}

/** 순서를 어긴 도전에 해 줄 안내. 아직 이기지 않은 앞 단계가 없으면 null. */
export function orderHint(def: InteriorDef, npc: InteriorNpc, defeated: readonly string[]): string | null {
  const missing: InteriorNpc[] = [];
  let cur: InteriorNpc | undefined = npc;
  while (cur?.requires && !defeated.includes(cur.requires)) {
    cur = def.npcs.find((n) => n.trainerId === cur!.requires);
    if (cur) missing.unshift(cur);
  }
  if (missing.length === 0) return null;
  if (missing.length === 1) {
    const only = missing[0]!;
    return only.requires ? `먼저 ${withObjectParticle(only.nameKo)} 쓰러뜨리고 와라!` : `먼저 입구 쪽 ${only.nameKo}부터 쓰러뜨리고 와라!`;
  }
  const names = missing.map((m) => m.nameKo);
  const last = names.pop()!;
  return `먼저 ${names.map(withWaParticle).join(" ")} ${withObjectParticle(last)} 차례로 쓰러뜨리고 와라!`;
}

/**
 * (px, py)에 서 있는 플레이어를 보고 있는 트레이너. 이기지 않은(defeated 에 없는) 시야 트레이너가 보는 방향 직선
 * 4칸 안에 있고, 사이에 막힌 칸(바위·벽·다른 NPC·석상)이 없을 때만 걸린다. 여럿이면 가까운 쪽.
 */
export function sightedBy(def: InteriorDef, defeated: readonly string[], px: number, py: number): Sighted | null {
  const col = interiorCollision(def);
  let best: Sighted | null = null;
  for (const npc of def.npcs) {
    if (!npc.sight || !isChallengeable(npc, defeated)) continue;
    const [dx, dy] = STEP[npc.facing];
    for (let k = 1; k <= SIGHT_RANGE; k++) {
      const x = npc.x + dx * k;
      const y = npc.y + dy * k;
      if (x === px && y === py) {
        if (!best || k < best.distance) best = { npc, distance: k };
        break;
      }
      if (col[y]?.[x] !== ".") break; // 막힘(밖으로 나간 경우 포함)
    }
  }
  return best;
}

/** 트레이너가 플레이어 앞 칸까지 걸어올 때 지나는 칸(트레이너 자리 다음 칸부터 플레이어 바로 앞 칸까지). */
export function approachPath(s: Sighted): { x: number; y: number }[] {
  const [dx, dy] = STEP[s.npc.facing];
  return Array.from({ length: s.distance - 1 }, (_, i) => ({ x: s.npc.x + dx * (i + 1), y: s.npc.y + dy * (i + 1) }));
}

/** 플레이어가 트레이너를 바라보는 방향 */
export const faceToward = (s: Sighted): InteriorDir => opposite(s.npc.facing);
