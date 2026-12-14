import { computeDamage, effectiveness, type Action, type BattleData, type Mon } from "@kant/battle";
import type { LoadedMoveData, MoveInfo } from "@kant/gamedata";

/**
 * 포켓몬리그(사천왕·챔피언) 전용 전투 보조(2026-12-14, 챔피언로드 3단계).
 * 1) 기술 구성: 그 레벨까지 배우는 기술 중 위력 × 명중 × 자속 보정이 큰 공격 기술을 고르되, 같은 타입은 한 번 더 고르는 것을 뒤로 미뤄 타입 폭을 넓힌다.
 * 2) 행동 선택: 상대(지금 나와 있는 포켓몬)에게 줄 예상 피해(상성·자속·능력치 단계 포함, 난수·급소 제외)를 기술마다 계산해
 *    - 확실히 쓰러뜨릴 수 있는 기술이 있으면 그 중 가장 확실한(명중 높고 우선도 높은) 기술,
 *    - 없으면 명중을 곱한 예상 피해가 가장 큰 기술을 쓴다. 공격 기술이 하나도 없거나 모두 무효면 PP 가 남은 첫 기술.
 *   교체 판단은 하지 않는다(쓰러지면 순서대로 다음 포켓몬이 나온다).
 */

/**
 * 스스로 쓰러지거나, 원작에서 반동(다음 턴 못 움직임)·준비 턴(공중날기·구멍파기 등)이 있는데 이 엔진은 그걸 구현하지 않아
 * 공짜로 쓰게 되는 기술은 고르지 않는다(파괴광선이 모두의 첫 기술이 되는 것을 막는다).
 */
const AVOID = new Set(["hyper-beam", "giga-impact", "blast-burn", "hydro-cannon", "frenzy-plant", "roar-of-time", "rock-wrecker", "solar-beam", "sky-attack", "fly", "dig", "dive", "bounce", "skull-bash", "razor-wind", "shadow-force", "freeze-shock", "ice-burn", "geomancy", "explosion", "self-destruct", "memento", "final-gambit", "destiny-bond", "focus-punch", "dream-eater", "last-resort", "belch", "fake-out", "future-sight", "doom-desire", "return", "frustration"]);

const accuracyOf = (m: MoveInfo): number => (m.accuracy === null ? 1 : m.accuracy / 100);

/** 기술을 고르는 점수(위력 × 명중 × 자속 1.5, 연타는 평균 횟수). */
export function moveScore(m: MoveInfo, userTypes: readonly number[]): number {
  if (m.power === null || m.power <= 0 || AVOID.has(m.identifier)) return 0;
  const hits = m.minHits && m.maxHits ? (m.minHits + m.maxHits) / 2 : 1;
  return m.power * hits * accuracyOf(m) * (userTypes.includes(m.typeId) ? 1.5 : 1);
}

/**
 * 리그 포켓몬의 기술 4개(배울 수 있는 공격 기술 중 강한 것, 타입이 겹치면 한 칸 뒤로). 배울 수 있는 기술 = 그 레벨까지의 레벨업 기술
 * + 이 게임의 기술머신 CD·비전머신 호환표(cdLearners·hmLearners)에 그 종이 들어 있는 기술(원작 사천왕도 기술머신 기술을 쓴다).
 * 후보가 하나도 없으면 기존 규칙(수록 범위 밖 종 보호)처럼 몸통박치기.
 */
export function leagueMoveset(moves: LoadedMoveData, speciesId: number, level: number, types: readonly number[]): { moveId: number; pp: number; maxPp: number }[] {
  const learned = new Set<number>();
  for (const [lv, id] of moves.learnsets[String(speciesId)] ?? []) if (lv <= level) learned.add(id);
  for (const table of [moves.cdLearners, moves.hmLearners]) for (const [id, list] of Object.entries(table ?? {})) if (list.includes(speciesId)) learned.add(Number(id));
  const scored = [...learned]
    .map((id) => moves.moveById.get(id))
    .filter((m): m is MoveInfo => !!m)
    .map((m) => ({ m, s: moveScore(m, types) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.m.id - b.m.id);
  const picked: MoveInfo[] = [];
  const usedTypes = new Set<number>();
  // 첫 바퀴: 타입이 안 겹치는 강한 기술, 둘째 바퀴: 남은 것 중 강한 순
  for (const x of scored) if (picked.length < 4 && !usedTypes.has(x.m.typeId)) { picked.push(x.m); usedTypes.add(x.m.typeId); }
  for (const x of scored) if (picked.length < 4 && !picked.includes(x.m)) picked.push(x.m);
  if (picked.length === 0) {
    const fallback = moves.moveById.get(33);
    if (fallback) picked.push(fallback);
  }
  return picked.map((m) => ({ moveId: m.id, pp: m.pp, maxPp: m.pp }));
}

/** 이 기술로 상대에게 줄 예상 피해(난수 평균 92%, 급소 없음, 명중 미반영). */
export function expectedDamage(att: Mon, def: Mon, m: MoveInfo, data: BattleData): number {
  if (m.power === null) return 0;
  const eff = effectiveness(data, m.typeId, def.types);
  return computeDamage(att, def, m, { crit: false, roll: 92, eff });
}

/**
 * 상대(def)에게 쓸 기술 칸을 고른다. rng 는 완전히 같은 점수일 때만 쓴다.
 * 쓸 수 있는(PP 남은) 기술이 하나도 없으면 0 칸(엔진이 발버둥으로 처리한다).
 */
export function chooseSmartSlot(att: Mon, def: Mon, data: BattleData, rng: { int(n: number): number }): number {
  const usable = att.moves.map((mv, i) => ({ mv, i })).filter((x) => x.mv.pp > 0);
  if (usable.length === 0) return 0;
  const rated = usable.map(({ mv, i }) => {
    const info = data.move(mv.moveId);
    const dmg = info ? expectedDamage(att, def, info, data) : 0;
    return { i, info, dmg, acc: info ? accuracyOf(info) : 1, prio: info?.priority ?? 0 };
  });
  const attacks = rated.filter((r) => r.dmg > 0);
  if (attacks.length === 0) return usable[rng.int(usable.length)]!.i;
  // 확실히 쓰러뜨릴 수 있다 = 예상 피해(난수 평균)가 남은 체력 이상. 그중 우선도·명중이 높은 쪽.
  const kills = attacks.filter((r) => r.dmg >= def.hp);
  if (kills.length > 0) {
    kills.sort((a, b) => b.prio - a.prio || b.acc - a.acc || b.dmg - a.dmg || a.i - b.i);
    return kills[0]!.i;
  }
  const best = Math.max(...attacks.map((r) => r.dmg * r.acc));
  const top = attacks.filter((r) => r.dmg * r.acc === best);
  return top[top.length === 1 ? 0 : rng.int(top.length)]!.i;
}

export const smartAction = (att: Mon, def: Mon, data: BattleData, rng: { int(n: number): number }): Action => ({ kind: "move", slot: chooseSmartSlot(att, def, data, rng) });
