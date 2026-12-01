// 전투 엔진(9세대 판정 중 이번 조각): 피해·타입 상성·명중·급소·능력치 단계·상태이상(마비·잠듦·얼음·화상·독)·
// 흡수·회복·연타·풀죽음. 특성·날씨·필드·도구는 아직 없다. 순수 함수이고 무작위는 Rng 로 받는다(서버가 시드를 준다).
import type { MoveInfo } from "@kant/gamedata";
import type { DisobeyKind, StatValues } from "@kant/shared";

export interface Rng {
  /** 0 이상 n 미만의 정수 */
  int(n: number): number;
}

export type Status = "par" | "brn" | "psn" | "tox" | "slp" | "frz";
export type StageStat = "atk" | "def" | "spa" | "spd" | "spe" | "acc" | "eva";
export type Stages = Record<StageStat, number>;

export interface MonMove {
  moveId: number;
  pp: number;
  maxPp: number;
}
export interface Mon {
  speciesId: number;
  nameKo: string;
  level: number;
  types: number[];
  /** 실제 능력치. hp 는 최대 체력 */
  stats: StatValues;
  hp: number;
  moves: MonMove[];
  status: Status | null;
  /** 잠든 남은 턴 */
  sleepTurns: number;
  /** 맹독 누적 턴 */
  toxicTurns: number;
  stages: Stages;
  flinched: boolean;
  /** 이로치(모습만 다르다). 없으면 일반. */
  shiny?: boolean;
  /** 모양(안농 글자). 모습만 다르다. 없으면 기본 모양. */
  form?: string;
}
export interface Side {
  mons: Mon[];
  active: number;
}
export interface BattleState {
  sides: [Side, Side];
  turn: number;
  winner: 0 | 1 | "draw" | null;
  /** 앞에 나와 있던 포켓몬이 기절해 새로 내보내야 하는 쪽 */
  pending: (0 | 1)[];
}
/** disobey: 말 안 듣기(교환받은 포켓몬). 이 턴 그 쪽의 기술은 나가지 않고 result 대로 일이 벌어진다. 서버가 판정해서 넘긴다. */
export type Action = { kind: "move"; slot: number } | { kind: "switch"; to: number } | { kind: "disobey"; result: DisobeyKind };

export type BattleEvent =
  | { type: "turn"; turn: number }
  | { type: "switch"; side: 0 | 1; to: number }
  | { type: "move"; side: 0 | 1; moveId: number }
  | { type: "miss"; side: 0 | 1 }
  | { type: "damage"; side: 0 | 1; amount: number; hp: number; maxHp: number; crit: boolean; effectiveness: number }
  | { type: "heal"; side: 0 | 1; amount: number; hp: number }
  | { type: "status"; side: 0 | 1; status: Status }
  | { type: "stage"; side: 0 | 1; stat: StageStat; change: number; stage: number }
  | { type: "cant"; side: 0 | 1; reason: "slp" | "frz" | "par" | "flinch" | "nopp" }
  | { type: "wake"; side: 0 | 1 }
  | { type: "thaw"; side: 0 | 1 }
  | { type: "residual"; side: 0 | 1; status: Status; amount: number; hp: number }
  | { type: "noeffect"; side: 0 | 1 }
  | { type: "fail" }
  /** 말 안 듣기. hurt 일 때만 자기 공격 뒤의 hp */
  | { type: "disobey"; side: 0 | 1; kind: DisobeyKind; hp?: number }
  | { type: "faint"; side: 0 | 1 }
  | { type: "end"; winner: 0 | 1 | "draw" }
  // 아래는 엔진 바깥(야생 전투 진행)에서 덧붙이는 사건이다.
  | { type: "run"; ok: boolean }
  | { type: "exp"; creatureId: string; nameKo: string; amount: number }
  | { type: "levelup"; creatureId: string; nameKo: string; level: number }
  | { type: "learnable"; creatureId: string; nameKo: string; count: number }
  | { type: "wiped" }
  | { type: "item"; item: string; index: number; nameKo: string; hp: number; status: Status | null; healed: number; cured: boolean; revived: boolean }
  | { type: "ball"; item: string }
  | { type: "shake"; times: number }
  | { type: "caught"; speciesId: number; nameKo: string; toBox: boolean }
  | { type: "broke" };

export interface BattleData {
  move(id: number): MoveInfo | undefined;
  /** typeChart[공격][방어] = 배율 */
  typeChart: Record<string, Record<string, number>>;
}

const STRUGGLE: MoveInfo = {
  id: 0, identifier: "struggle", nameKo: "발버둥", typeId: 0, power: 50, pp: 1, accuracy: null, priority: 0,
  damageClass: "physical", target: 10, metaCategory: 0, ailment: 0, ailmentChance: 0, flinchChance: 0, statChance: 0,
  drain: 0, healing: 0, critRate: 0, minHits: null, maxHits: null, statChanges: [],
};
/** 말 안 듣고 자기를 공격할 때의 기술(위력 40, 무속성, 물리) */
const SELF_HIT: MoveInfo = { ...STRUGGLE, id: -1, identifier: "self-hit", nameKo: "자기 공격", power: 40 };
const AILMENT: Record<number, Status> = { 1: "par", 2: "slp", 3: "frz", 4: "brn", 5: "psn" };
const CRIT_CHANCE = [1 / 24, 1 / 8, 1 / 2, 1];

export const freshStages = (): Stages => ({ atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 });

export function makeMon(spec: { speciesId: number; nameKo: string; level: number; types: number[]; stats: StatValues; moves: { moveId: number; pp: number; maxPp: number }[]; hp?: number; status?: Status | null; shiny?: boolean; form?: string }): Mon {
  return {
    speciesId: spec.speciesId, nameKo: spec.nameKo, level: spec.level, types: spec.types, stats: spec.stats,
    hp: spec.hp ?? spec.stats.hp, moves: spec.moves.map((m) => ({ ...m })), status: spec.status ?? null,
    sleepTurns: 0, toxicTurns: 0, stages: freshStages(), flinched: false,
    ...(spec.shiny ? { shiny: true } : {}),
    ...(spec.form ? { form: spec.form } : {}),
  };
}

export function newBattle(a: Mon[], b: Mon[]): BattleState {
  const first = (ms: Mon[]) => Math.max(0, ms.findIndex((m) => m.hp > 0));
  return { sides: [{ mons: a, active: first(a) }, { mons: b, active: first(b) }], turn: 0, winner: null, pending: [] };
}

export const stageMul = (s: number): number => (s >= 0 ? (2 + s) / 2 : 2 / (2 - s));
const accMul = (s: number): number => (s >= 0 ? (3 + s) / 3 : 3 / (3 - s));
const other = (s: 0 | 1): 0 | 1 => (s === 0 ? 1 : 0);
const alive = (side: Side) => side.mons.some((m) => m.hp > 0);
const act = (st: BattleState, s: 0 | 1) => st.sides[s].mons[st.sides[s].active]!;

export function effectiveness(data: BattleData, moveType: number, defTypes: number[]): number {
  return defTypes.reduce((m, t) => m * (data.typeChart[String(moveType)]?.[String(t)] ?? 1), 1);
}

export function speedOf(m: Mon): number {
  return Math.floor(m.stats.spe * stageMul(m.stages.spe) * (m.status === "par" ? 0.5 : 1));
}

/** 피해량 계산(9세대 순서: 기본 → 급소 → 난수 → 자속 → 상성 → 화상). */
export function computeDamage(att: Mon, def: Mon, move: MoveInfo, opts: { crit: boolean; roll: number; eff: number }): number {
  if (move.power === null || opts.eff === 0) return 0;
  const physical = move.damageClass === "physical";
  const aKey: StageStat = physical ? "atk" : "spa";
  const dKey: StageStat = physical ? "def" : "spd";
  const aStage = opts.crit ? Math.max(0, att.stages[aKey]) : att.stages[aKey];
  const dStage = opts.crit ? Math.min(0, def.stages[dKey]) : def.stages[dKey];
  const a = Math.floor((physical ? att.stats.atk : att.stats.spa) * stageMul(aStage));
  const d = Math.max(1, Math.floor((physical ? def.stats.def : def.stats.spd) * stageMul(dStage)));
  let dmg = Math.floor(Math.floor((Math.floor((2 * att.level) / 5 + 2) * move.power * a) / d) / 50) + 2;
  if (opts.crit) dmg = Math.floor(dmg * 1.5);
  dmg = Math.floor((dmg * opts.roll) / 100);
  if (att.types.includes(move.typeId)) dmg = Math.floor(dmg * 1.5);
  dmg = Math.floor(dmg * opts.eff);
  if (att.status === "brn" && physical) dmg = Math.floor(dmg / 2);
  return Math.max(1, dmg);
}

class Turn {
  events: BattleEvent[] = [];
  constructor(
    public st: BattleState,
    public data: BattleData,
    public rng: Rng,
  ) {}

  push(e: BattleEvent) {
    this.events.push(e);
  }

  hurt(side: 0 | 1, amount: number, crit = false, eff = 1): number {
    const m = act(this.st, side);
    const dealt = Math.min(m.hp, amount);
    m.hp -= dealt;
    this.push({ type: "damage", side, amount: dealt, hp: m.hp, maxHp: m.stats.hp, crit, effectiveness: eff });
    if (m.hp === 0) this.faint(side);
    return dealt;
  }

  faint(side: 0 | 1) {
    this.push({ type: "faint", side });
    const s = this.st.sides[side];
    if (alive(s)) {
      if (!this.st.pending.includes(side)) this.st.pending.push(side);
    }
  }

  heal(side: 0 | 1, amount: number) {
    const m = act(this.st, side);
    const got = Math.min(m.stats.hp - m.hp, amount);
    if (got <= 0) return;
    m.hp += got;
    this.push({ type: "heal", side, amount: got, hp: m.hp });
  }

  setStage(side: 0 | 1, stat: StageStat, change: number) {
    const m = act(this.st, side);
    const prev = m.stages[stat];
    const next = Math.max(-6, Math.min(6, prev + change));
    if (next === prev) {
      this.push({ type: "fail" });
      return;
    }
    m.stages[stat] = next;
    this.push({ type: "stage", side, stat, change: next - prev, stage: next });
  }

  inflict(side: 0 | 1, status: Status) {
    const m = act(this.st, side);
    if (m.status || m.hp === 0) return false;
    m.status = status;
    m.sleepTurns = status === "slp" ? 1 + this.rng.int(3) : 0;
    m.toxicTurns = 0;
    this.push({ type: "status", side, status });
    return true;
  }

  canAct(side: 0 | 1): boolean {
    const m = act(this.st, side);
    if (m.flinched) {
      this.push({ type: "cant", side, reason: "flinch" });
      return false;
    }
    if (m.status === "slp") {
      // 잠든 턴 수만큼 못 움직이고, 그 다음 턴에 깨어나서 바로 움직인다.
      if (m.sleepTurns > 0) {
        m.sleepTurns--;
        this.push({ type: "cant", side, reason: "slp" });
        return false;
      }
      m.status = null;
      this.push({ type: "wake", side });
    } else if (m.status === "frz") {
      if (this.rng.int(100) < 20) {
        m.status = null;
        this.push({ type: "thaw", side });
      } else {
        this.push({ type: "cant", side, reason: "frz" });
        return false;
      }
    } else if (m.status === "par" && this.rng.int(4) === 0) {
      this.push({ type: "cant", side, reason: "par" });
      return false;
    }
    return true;
  }

  useMove(side: 0 | 1, slot: number) {
    const st = this.st;
    const user = act(st, side);
    const foeSide = other(side);
    if (!this.canAct(side)) return;
    const slotMove = user.moves[slot];
    let move: MoveInfo | undefined;
    if (!slotMove || slotMove.pp <= 0 || !(move = this.data.move(slotMove.moveId))) {
      if (user.moves.some((m) => m.pp > 0)) {
        this.push({ type: "cant", side, reason: "nopp" });
        return;
      }
      move = STRUGGLE;
    } else slotMove.pp--;
    this.push({ type: "move", side, moveId: move.id });

    const foe = act(st, foeSide);
    const toSelf = move.target === 7;
    if (!toSelf && move.accuracy !== null) {
      const chance = Math.floor(move.accuracy * accMul(user.stages.acc - foe.stages.eva));
      if (this.rng.int(100) >= chance) {
        this.push({ type: "miss", side });
        return;
      }
    }

    const cat = move.metaCategory;
    if (move.power === null) {
      // 변화 기술
      if (cat === 1) {
        const s = AILMENT[move.ailment];
        if (!s || !this.inflict(foeSide, s)) this.push({ type: "fail" });
      } else if (cat === 2) {
        if (move.statChanges.length === 0) this.push({ type: "fail" });
        for (const c of move.statChanges) this.setStage(toSelf ? side : foeSide, c.stat, c.change);
      } else if (cat === 3) {
        if (move.healing > 0) this.heal(side, Math.floor((user.stats.hp * move.healing) / 100));
        else this.push({ type: "fail" });
      } else this.push({ type: "fail" });
      return;
    }

    // 공격 기술
    const eff = effectiveness(this.data, move.typeId, foe.types);
    if (eff === 0) {
      this.push({ type: "noeffect", side: foeSide });
      return;
    }
    const hits = move.maxHits ? (move.minHits === move.maxHits ? move.maxHits : [2, 2, 2, 3, 3, 3, 4, 5][this.rng.int(8)]!) : 1;
    let total = 0;
    for (let i = 0; i < hits && foe.hp > 0; i++) {
      const stage = Math.min(3, move.critRate);
      const crit = this.rng.int(1_000_000) < CRIT_CHANCE[stage]! * 1_000_000;
      const roll = 85 + this.rng.int(16);
      total += this.hurt(foeSide, computeDamage(user, foe, move, { crit, roll, eff }), crit, eff);
    }
    if (move.id === 0 && total > 0) this.hurt(side, Math.max(1, Math.floor(user.stats.hp / 4)));
    if (move.drain > 0 && total > 0 && user.hp > 0) this.heal(side, Math.max(1, Math.floor((total * move.drain) / 100)));
    if (foe.hp > 0) {
      if (move.ailment && AILMENT[move.ailment] && this.rng.int(100) < (move.ailmentChance || 0)) this.inflict(foeSide, AILMENT[move.ailment]!);
      if (move.flinchChance > 0 && this.rng.int(100) < move.flinchChance) foe.flinched = true;
    }
    if (move.statChanges.length > 0 && (move.statChance === 0 ? 0 : this.rng.int(100)) < (move.statChance || 0)) {
      for (const c of move.statChanges) {
        const tgt = c.change > 0 ? side : foeSide;
        if (act(st, tgt).hp > 0) this.setStage(tgt, c.stat, c.change);
      }
    }
  }

  /** 말 안 듣기: 낮잠(이미 상태이상이면 게으름으로 바뀐다)·게으름·말 안 들음·자기 공격(위력 40 무속성 물리, 급소·난수 보정 없음) */
  disobey(side: 0 | 1, kind: DisobeyKind) {
    const m = act(this.st, side);
    if (kind === "nap" && m.status) kind = "loaf";
    if (kind === "hurt") {
      const dealt = Math.min(m.hp, computeDamage(m, m, SELF_HIT, { crit: false, roll: 100, eff: 1 }));
      m.hp -= dealt;
      this.push({ type: "disobey", side, kind, hp: m.hp });
      if (m.hp === 0) this.faint(side);
      return;
    }
    this.push({ type: "disobey", side, kind });
    if (kind === "nap") {
      this.inflict(side, "slp");
      m.sleepTurns = 2 + this.rng.int(3);
    }
  }

  switchTo(side: 0 | 1, to: number) {
    const s = this.st.sides[side];
    const out = s.mons[s.active];
    if (out) {
      out.stages = freshStages();
      out.flinched = false;
      out.toxicTurns = 0;
    }
    s.active = to;
    this.push({ type: "switch", side, to });
  }

  residual() {
    for (const side of [0, 1] as const) {
      const m = act(this.st, side);
      if (m.hp === 0 || !m.status) continue;
      if (m.status === "brn" || m.status === "psn" || m.status === "tox") {
        let div = m.status === "brn" ? 16 : m.status === "psn" ? 8 : 16;
        let n = 1;
        if (m.status === "tox") {
          m.toxicTurns++;
          n = m.toxicTurns;
        }
        const amount = Math.max(1, Math.floor((m.stats.hp * n) / div));
        const dealt = Math.min(m.hp, amount);
        m.hp -= dealt;
        this.push({ type: "residual", side, status: m.status, amount: dealt, hp: m.hp });
        if (m.hp === 0) this.faint(side);
      }
    }
    for (const side of [0, 1] as const) act(this.st, side).flinched = false;
  }

  finish() {
    const [a, b] = this.st.sides;
    const aLost = !alive(a);
    const bLost = !alive(b);
    if (aLost || bLost) {
      this.st.winner = aLost && bLost ? "draw" : aLost ? 1 : 0;
      this.st.pending = [];
      this.push({ type: "end", winner: this.st.winner });
    }
  }
}

/** 한 턴을 진행한다. 기절해서 새로 내보낼 쪽이 있으면(state.pending) 그 쪽의 교체만 받는다. state 를 직접 바꾸고 일어난 일을 돌려준다. */
export function runTurn(state: BattleState, actions: [Action | null, Action | null], data: BattleData, rng: Rng): BattleEvent[] {
  const t = new Turn(state, data, rng);
  if (state.winner !== null) return t.events;

  if (state.pending.length > 0) {
    for (const side of [...state.pending]) {
      const a = actions[side];
      if (a?.kind === "switch" && state.sides[side].mons[a.to] && state.sides[side].mons[a.to]!.hp > 0) {
        t.switchTo(side, a.to);
        state.pending = state.pending.filter((s) => s !== side);
      }
    }
    return t.events;
  }

  state.turn++;
  t.push({ type: "turn", turn: state.turn });
  // 교체가 먼저
  for (const side of [0, 1] as const) {
    const a = actions[side];
    if (a?.kind === "switch" && state.sides[side].mons[a.to]?.hp! > 0 && a.to !== state.sides[side].active) t.switchTo(side, a.to);
  }
  // 말 안 듣기: 그 쪽의 기술은 나가지 않는다(상대는 평소처럼 행동한다)
  for (const side of [0, 1] as const) {
    const a = actions[side];
    if (a?.kind === "disobey" && act(state, side).hp > 0) t.disobey(side, a.result);
  }
  // 기술은 우선도 → 속도 순
  const order = ([0, 1] as const)
    .filter((s) => actions[s]?.kind === "move")
    .map((s) => {
      const slot = (actions[s] as { slot: number }).slot;
      const mv = act(state, s).moves[slot];
      const info = mv ? data.move(mv.moveId) : undefined;
      return { s, slot, pri: info?.priority ?? 0, spd: speedOf(act(state, s)), tie: rng.int(2) };
    })
    .sort((x, y) => y.pri - x.pri || y.spd - x.spd || x.tie - y.tie);
  for (const o of order) {
    if (act(state, o.s).hp === 0 || act(state, other(o.s)).hp === 0 || state.winner !== null) continue;
    t.useMove(o.s, o.slot);
    if (!alive(state.sides[0]) || !alive(state.sides[1])) break;
  }
  if (alive(state.sides[0]) && alive(state.sides[1])) t.residual();
  t.finish();
  return t.events;
}
