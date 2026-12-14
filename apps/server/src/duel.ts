import { markSeen } from "./dex.js";
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { newBattle, runTurn, type Action, type BattleState, type Mon } from "@kant/battle";
import {
  DUEL_BANK_MS,
  DUEL_DISCONNECT_MS,
  DUEL_INVITE_TIMEOUT_MS,
  DUEL_READY_MS,
  DUEL_TOTAL_MS,
  DUEL_TURN_MS,
  type DuelEnd,
  type DuelEndReason,
  type DuelMoveInfo,
  type DuelStateResponse,
  type DuelView,
  type DuelWsMessage,
} from "@kant/shared";
import { getLayout, sortFaintedToBack } from "./party.js";
import { toCreature } from "./starter.js";
import { DUEL_EXP_MULT, applyExp, monView, playerMon, type Row, type WildCtx } from "./wild.js";

export class DuelError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

export interface DuelReg {
  sendToAccount(id: string, msg: DuelWsMessage): boolean;
  isConnected(id: string): boolean;
}
export interface DuelPresence {
  positionOf(id: string): { x: number; y: number } | null;
}

interface Invite {
  id: string;
  from: string;
  to: string;
  at: number;
}
interface Player {
  id: string;
  name: string;
  creatureIds: string[];
  action: Action | null;
  /** 이번 선택 단계에서 행동을 보낸 시각(서버 시계) */
  actedAt: number | null;
  bankLeft: number;
  disconnectedAt: number | null;
}
interface Duel {
  id: string;
  startedAt: number;
  /** 지금 선택 단계가 시작된 시각 */
  phaseStart: number;
  /** 턴 처리 직후 연출을 기다리는 중이면 true(선택 시간이 흐르지 않는다) */
  waiting: boolean;
  waitSince: number;
  ready: [boolean, boolean];
  seq: number;
  state: BattleState;
  p: [Player, Player];
}

export interface DuelActionResult {
  resolved: boolean;
  view: DuelView | null;
  events: unknown[];
  moveInfo: Record<number, DuelMoveInfo>;
  end: DuelEnd | null;
}

/** 진행 중인 대전과 신청을 서버 메모리에 둔다. DB 는 시작 때 읽고 끝날 때 한 번만 쓴다. */
export class DuelManager {
  private invites = new Map<string, Invite>();
  private duels = new Map<string, Duel>();
  private byAccount = new Map<string, Duel>();
  private lastEnd = new Map<string, DuelEnd>();

  constructor(
    private db: Database.Database,
    private ctx: WildCtx,
    private reg: DuelReg,
    private presence: DuelPresence,
    /** 교환과 서로 배타적으로 만들기 위한 연결(없으면 무시). */
    private others?: { tradeBusy(id: string): boolean },
  ) {}

  private now() {
    return this.ctx.now();
  }
  private send(id: string, msg: DuelWsMessage) {
    this.reg.sendToAccount(id, msg);
  }
  private battleData() {
    return { move: (id: number) => this.ctx.moves.moveById.get(id), typeChart: this.ctx.moves.typeChart };
  }

  /** 신청을 주고받는 중이거나 대전 중이면 true(야생 전투 시작 등을 막을 때 쓴다). */
  /** 진행 중인 대전이 있으면 true(포켓몬 상태·명단을 바꾸는 요청을 막을 때 쓴다). 대기 중인 신청은 해당하지 않는다. */
  inDuel(id: string): boolean {
    return this.byAccount.has(id);
  }
  busy(id: string): boolean {
    return this.byAccount.has(id) || this.inviteOf(id) !== null;
  }
  private inviteOf(id: string): Invite | null {
    for (const i of this.invites.values()) if (i.from === id || i.to === id) return i;
    return null;
  }
  private inWild(id: string): boolean {
    return !!this.db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(id);
  }
  private nameOf(id: string): string {
    const r = this.db.prepare(`SELECT COALESCE(p.trainer_name, a.login_id) AS name FROM accounts a LEFT JOIN players p ON p.id = a.id WHERE a.id = ?`).get(id) as { name: string } | undefined;
    return r?.name ?? "?";
  }

  // ---------- 신청 ----------
  invite(from: string, targetId: unknown): { inviteId: string; expiresInMs: number } {
    this.tick();
    if (typeof targetId !== "string" || targetId === "") throw new DuelError(400, "invalid_request");
    if (targetId === from) throw new DuelError(400, "self_duel");
    const t = this.db.prepare(`SELECT 1 FROM accounts WHERE id = ? AND role = 'player'`).get(targetId);
    if (!t) throw new DuelError(404, "target_not_found");
    if (this.byAccount.has(from) || this.byAccount.has(targetId)) throw new DuelError(409, "already_in_duel");
    if (this.others?.tradeBusy(from) || this.others?.tradeBusy(targetId)) throw new DuelError(409, "already_in_trade");
    if (this.inviteOf(from) || this.inviteOf(targetId)) throw new DuelError(409, "invite_pending");
    if (this.inWild(from) || this.inWild(targetId)) throw new DuelError(409, "in_wild_battle");
    if (!this.reg.isConnected(targetId)) throw new DuelError(409, "target_offline");
    const a = this.presence.positionOf(from);
    const b = this.presence.positionOf(targetId);
    if (!a || !b) throw new DuelError(409, "not_in_field");
    if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) throw new DuelError(409, "not_adjacent");
    this.snapshot(from); // 파티가 비었거나 전원 기절이면 여기서 오류
    const inv: Invite = { id: randomUUID(), from, to: targetId, at: this.now() };
    this.invites.set(inv.id, inv);
    this.send(targetId, { type: "duel_invite", inviteId: inv.id, fromId: from, fromName: this.nameOf(from), expiresInMs: DUEL_INVITE_TIMEOUT_MS });
    return { inviteId: inv.id, expiresInMs: DUEL_INVITE_TIMEOUT_MS };
  }

  private dropInvite(inv: Invite, reason: Extract<DuelWsMessage, { type: "duel_cancelled" }>["reason"]) {
    this.invites.delete(inv.id);
    this.send(inv.from, { type: "duel_cancelled", inviteId: inv.id, reason });
    this.send(inv.to, { type: "duel_cancelled", inviteId: inv.id, reason });
  }

  decline(id: string, inviteId: unknown) {
    this.tick();
    const inv = this.invites.get(String(inviteId));
    if (!inv || inv.to !== id) throw new DuelError(404, "no_invite");
    this.dropInvite(inv, "declined");
  }

  cancel(id: string, inviteId: unknown) {
    this.tick();
    const inv = this.invites.get(String(inviteId));
    if (!inv || inv.from !== id) throw new DuelError(404, "no_invite");
    this.dropInvite(inv, "cancelled");
  }

  accept(id: string, inviteId: unknown): DuelView {
    this.tick();
    const inv = this.invites.get(String(inviteId));
    if (!inv || inv.to !== id) throw new DuelError(404, "no_invite");
    if (this.inWild(id)) throw new DuelError(409, "in_wild_battle");
    if (this.others?.tradeBusy(id)) throw new DuelError(409, "already_in_trade");
    const mine = this.snapshot(id); // 내 파티가 못 쓰는 상태면 신청은 그대로 두고 오류만
    let theirs: ReturnType<DuelManager["snapshot"]>;
    try {
      if (this.inWild(inv.from)) throw new DuelError(409, "in_wild_battle");
      if (this.others?.tradeBusy(inv.from)) throw new DuelError(409, "already_in_trade");
      if (!this.reg.isConnected(inv.from)) throw new DuelError(409, "target_offline");
      theirs = this.snapshot(inv.from);
    } catch {
      this.dropInvite(inv, "not_ready");
      throw new DuelError(409, "foe_not_ready");
    }
    this.invites.delete(inv.id);
    const now = this.now();
    const mk = (pid: string, s: { ids: string[] }): Player => ({ id: pid, name: this.nameOf(pid), creatureIds: s.ids, action: null, actedAt: null, bankLeft: DUEL_BANK_MS, disconnectedAt: null });
    const d: Duel = {
      id: randomUUID(),
      startedAt: now,
      phaseStart: now,
      waiting: false,
      waitSince: now,
      ready: [false, false],
      seq: 0,
      state: newBattle(theirs.mons, mine.mons),
      p: [mk(inv.from, theirs), mk(id, mine)],
    };
    this.duels.set(d.id, d);
    this.byAccount.set(inv.from, d);
    this.byAccount.set(id, d);
    this.lastEnd.delete(inv.from);
    this.lastEnd.delete(id);
    this.send(inv.from, { type: "duel_start", view: this.view(d, 0, now) });
    return this.view(d, 1, now);
  }

  /** 시작 시점의 파티를 고정한다. 비었거나 전원 기절이면 오류. */
  private snapshot(accountId: string): { ids: string[]; mons: Mon[] } {
    const ids = getLayout(this.db, accountId).party;
    if (ids.length === 0) throw new DuelError(400, "no_party");
    const mons = ids.map((cid) => {
      const row = this.db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(cid) as Row;
      return playerMon(this.ctx, row, toCreature(this.ctx.data, row as never));
    });
    if (!mons.some((m) => m.hp > 0)) throw new DuelError(400, "party_fainted");
    return { ids, mons };
  }

  // ---------- 조회 ----------
  getState(id: string): DuelStateResponse {
    this.tick();
    const d = this.byAccount.get(id);
    const inv = this.inviteOf(id);
    const now = this.now();
    return {
      duel: d ? this.view(d, d.p[0].id === id ? 0 : 1, now) : null,
      pendingInvite: inv
        ? {
            inviteId: inv.id,
            direction: inv.from === id ? "out" : "in",
            otherId: inv.from === id ? inv.to : inv.from,
            otherName: this.nameOf(inv.from === id ? inv.to : inv.from),
            expiresInMs: Math.max(0, DUEL_INVITE_TIMEOUT_MS - (now - inv.at)),
          }
        : null,
      lastEnd: this.lastEnd.get(id) ?? null,
    };
  }

  private needs(d: Duel, s: 0 | 1): boolean {
    return d.state.pending.length > 0 ? d.state.pending.includes(s) : true;
  }

  private view(d: Duel, s: 0 | 1, now: number): DuelView {
    const me = d.state.sides[s];
    const foe = d.state.sides[s === 0 ? 1 : 0];
    const mine = d.p[s];
    const theirs = d.p[s === 0 ? 1 : 0];
    const elapsed = d.waiting ? 0 : Math.max(0, now - d.phaseStart);
    const running = (p: Player, side: 0 | 1) => (this.needs(d, side) && !p.action ? elapsed : 0);
    const fm = foe.mons[foe.active]!;
    markSeen(this.db, mine.id, fm.speciesId, now); // 도감: 대전 상대가 내보낸 포켓몬을 본 것으로 기록
    const fv = monView(this.ctx, fm);
    delete fv.moves;
    return {
      duelId: d.id,
      turn: d.seq,
      phase: d.state.pending.length > 0 ? "force_switch" : "choose",
      me: { name: mine.name, party: me.mons.map((m, i) => monView(this.ctx, m, mine.creatureIds[i])), active: me.active },
      foe: { id: theirs.id, name: theirs.name, active: fv, partyTotal: foe.mons.length, partyAlive: foe.mons.filter((m) => m.hp > 0).length },
      waitingReady: d.waiting,
      needAction: this.needs(d, s),
      submitted: mine.action !== null,
      turnLeftMs: Math.max(0, DUEL_TURN_MS - elapsed),
      myBankLeftMs: Math.max(0, mine.bankLeft - running(mine, s)),
      foeBankLeftMs: Math.max(0, theirs.bankLeft - running(theirs, s === 0 ? 1 : 0)),
      totalLeftMs: Math.max(0, DUEL_TOTAL_MS - (now - d.startedAt)),
    };
  }

  // ---------- 행동 ----------
  act(id: string, raw: unknown): DuelActionResult {
    this.tick();
    const d = this.byAccount.get(id);
    if (!d) throw new DuelError(404, "no_duel");
    const s: 0 | 1 = d.p[0].id === id ? 0 : 1;
    const a = (raw ?? {}) as { kind?: unknown; slot?: unknown; to?: unknown; turn?: unknown };
    if (typeof a.turn !== "number" || !Number.isInteger(a.turn)) throw new DuelError(400, "invalid_action");
    if (a.turn !== d.seq) throw new DuelError(409, "stale_turn");
    if (!this.needs(d, s)) throw new DuelError(409, "not_your_turn");
    const mon = d.state.sides[s].mons[d.state.sides[s].active]!;
    const forced = d.state.pending.length > 0;
    let action: Action;
    if (a.kind === "move" && !forced) {
      const slot = a.slot;
      if (typeof slot !== "number" || !Number.isInteger(slot) || !mon.moves[slot]) throw new DuelError(400, "invalid_action");
      // 기술이 남아 있으면 PP 0 인 기술은 고를 수 없다(전부 0 이면 발버둥이 나가므로 아무 칸이나 된다).
      if (mon.moves[slot]!.pp <= 0 && mon.moves.some((m) => m.pp > 0)) throw new DuelError(400, "invalid_action");
      action = { kind: "move", slot };
    } else if (a.kind === "switch") {
      const to = a.to;
      const target = typeof to === "number" && Number.isInteger(to) ? d.state.sides[s].mons[to] : undefined;
      if (typeof to !== "number" || !target || target.hp <= 0 || (!forced && to === d.state.sides[s].active)) throw new DuelError(400, "invalid_action");
      action = { kind: "switch", to };
    } else throw new DuelError(400, "invalid_action");

    const me = d.p[s];
    const now = this.now();
    if (me.action) {
      // 같은 턴의 재전송: 같은 행동이면 그대로 받아들이고(두 번 처리하지 않는다), 다르면 거절
      if (JSON.stringify(me.action) !== JSON.stringify(action)) throw new DuelError(409, "already_chosen");
      return { resolved: false, view: this.view(d, s, now), events: [], moveInfo: {}, end: null };
    }
    if (d.waiting) {
      // 연출을 기다리는 중에 행동을 보냈다 = 이 사람은 연출을 끝냈다
      d.ready[s] = true;
      if (d.ready[0] && d.ready[1]) this.startPhase(d, now, s);
    }
    me.action = action;
    me.actedAt = now;
    return this.maybeResolve(d, s, now);
  }

  private maybeResolve(d: Duel, who: 0 | 1 | null, now: number): DuelActionResult {
    const viewer: 0 | 1 = who ?? 0;
    const ready = ([0, 1] as const).every((s) => !this.needs(d, s) || d.p[s].action);
    if (!ready) return { resolved: false, view: this.view(d, viewer, now), events: [], moveInfo: {}, end: null };

    // 쓴 시간 합산
    for (const s of [0, 1] as const) {
      const p = d.p[s];
      if (this.needs(d, s)) p.bankLeft = Math.max(0, p.bankLeft - Math.max(0, (p.actedAt ?? now) - d.phaseStart));
    }
    const events = runTurn(d.state, [d.p[0].action, d.p[1].action], this.battleData(), this.ctx.rng);
    d.seq++;
    d.phaseStart = now;
    d.waiting = true;
    d.waitSince = now;
    d.ready = [false, false];
    for (const p of d.p) {
      p.action = null;
      p.actedAt = null;
    }
    if (d.state.winner !== null) {
      const w = d.state.winner;
      const ends = this.finish(d, w === "draw" ? "draw" : w, "faint", events);
      return { resolved: true, view: null, events: this.flip(events, viewer), moveInfo: this.moveInfo(events), end: ends[viewer] };
    }
    const info = this.moveInfo(events);
    for (const s of [0, 1] as const) {
      if (s === who) continue;
      this.send(d.p[s].id, { type: "duel_turn", events: this.flip(events, s), moveInfo: info, view: this.view(d, s, now) });
    }
    return { resolved: true, view: this.view(d, viewer, now), events: this.flip(events, viewer), moveInfo: info, end: null };
  }

  /** 선택 시간을 시작한다. except 를 뺀 쪽에게 새 상태를 알린다(except 가 null 이면 양쪽). */
  private startPhase(d: Duel, at: number, except: 0 | 1 | null) {
    d.waiting = false;
    d.phaseStart = at;
    const now = this.now();
    for (const s of [0, 1] as const) if (s !== except) this.send(d.p[s].id, { type: "duel_phase", view: this.view(d, s, now) });
  }

  /** 턴 연출을 끝냈다는 신호. 양쪽이 보내면 선택 시간이 시작된다. 재전송·지난 턴 번호는 아무 일도 하지 않는다. */
  readyFor(id: string, raw: unknown): DuelView {
    this.tick();
    const d = this.byAccount.get(id);
    if (!d) throw new DuelError(404, "no_duel");
    const s: 0 | 1 = d.p[0].id === id ? 0 : 1;
    const turn = (raw as { turn?: unknown } | null | undefined)?.turn;
    if (typeof turn !== "number" || !Number.isInteger(turn)) throw new DuelError(400, "invalid_request");
    if (turn > d.seq) throw new DuelError(409, "stale_turn");
    if (turn === d.seq && d.waiting) {
      d.ready[s] = true;
      if (d.ready[0] && d.ready[1]) this.startPhase(d, this.now(), s);
    }
    return this.view(d, s, this.now());
  }

  /** 항복(도망치기). 즉시 패배. */
  forfeit(id: string): DuelEnd {
    this.tick();
    const d = this.byAccount.get(id);
    if (!d) throw new DuelError(404, "no_duel");
    const s: 0 | 1 = d.p[0].id === id ? 0 : 1;
    const ends = this.finish(d, s === 0 ? 1 : 0, "forfeit", []);
    return ends[s];
  }

  // ---------- 시간 ----------
  /** 서버 시계 기준으로 시간 규칙을 적용한다(앱이 1초마다 부르고, 요청이 올 때도 부른다). */
  tick() {
    const now = this.now();
    for (const inv of [...this.invites.values()]) if (now - inv.at >= DUEL_INVITE_TIMEOUT_MS) this.dropInvite(inv, "timeout");
    for (const d of [...this.duels.values()]) {
      if (!this.duels.has(d.id)) continue;
      try {
        this.tickDuel(d, now);
      } catch {
        /* 저장 실패 등: 다음 tick 에 다시 시도한다 */
      }
    }
  }

  private tickDuel(d: Duel, now: number) {
    // 1) 연결 끊김 30초
    const gone = ([0, 1] as const).filter((s) => d.p[s].disconnectedAt !== null && now - d.p[s].disconnectedAt! >= DUEL_DISCONNECT_MS);
    if (gone.length > 0) {
      const loser = gone.sort((x, y) => d.p[x].disconnectedAt! - d.p[y].disconnectedAt!)[0]!;
      this.finish(d, loser === 0 ? 1 : 0, "disconnect", []);
      return;
    }
    // 2) 대전 전체 20분
    if (now - d.startedAt >= DUEL_TOTAL_MS) {
      const w = this.judge(d);
      this.finish(d, w.winner, "total_time", [], w.detail);
      return;
    }
    // 연출 대기: 한쪽이 ready 를 안 보내도 15초 뒤에는 선택 시간을 시작한다
    if (d.waiting) {
      if (now - d.waitSince < DUEL_READY_MS) return;
      this.startPhase(d, d.waitSince + DUEL_READY_MS, null);
    }
    // 3) 내 시간(7분) 소진
    const elapsed = now - d.phaseStart;
    const out = ([0, 1] as const).filter((s) => this.needs(d, s) && !d.p[s].action && d.p[s].bankLeft - elapsed <= 0);
    if (out.length > 0) {
      const left = (s: 0 | 1) => d.p[s].bankLeft - elapsed;
      const [x, y] = out;
      if (y !== undefined && left(x!) === left(y)) this.finish(d, "draw", "bank_time", []);
      else {
        const loser = y !== undefined && left(y) < left(x!) ? y : x!;
        this.finish(d, loser === 0 ? 1 : 0, "bank_time", []);
      }
      return;
    }
    // 4) 한 턴 45초: 고를 수 있는 행동 중 무작위로 고른다
    if (elapsed >= DUEL_TURN_MS) {
      for (const s of [0, 1] as const) {
        const p = d.p[s];
        if (this.needs(d, s) && !p.action) {
          p.action = this.randomAction(d, s);
          p.actedAt = d.phaseStart + DUEL_TURN_MS;
        }
      }
      this.maybeResolve(d, null, now);
    }
  }

  private randomAction(d: Duel, s: 0 | 1): Action {
    const side = d.state.sides[s];
    const mon = side.mons[side.active]!;
    const choices: Action[] = [];
    if (d.state.pending.length === 0) {
      // 자동 선택은 기술만 고른다(교체는 뽑지 않는다). PP 가 모두 0 이면 발버둥(야생 전투와 같다).
      mon.moves.forEach((m, slot) => {
        if (m.pp > 0) choices.push({ kind: "move", slot });
      });
      if (choices.length === 0) choices.push({ kind: "move", slot: 0 });
    } else {
      // 강제 교체: 교체할 수 있는 포켓몬 중 무작위
      side.mons.forEach((m, to) => {
        if (m.hp > 0 && to !== side.active) choices.push({ kind: "switch", to });
      });
    }
    return choices[this.ctx.rng.int(choices.length)]!;
  }

  private judge(d: Duel): { winner: 0 | 1 | "draw"; detail: { alive: [number, number]; ratio: [number, number] } } {
    const alive = ([0, 1] as const).map((s) => d.state.sides[s].mons.filter((m) => m.hp > 0).length) as [number, number];
    const ratio = ([0, 1] as const).map((s) => {
      const ms = d.state.sides[s].mons;
      return ms.reduce((a, m) => a + m.hp, 0) / Math.max(1, ms.reduce((a, m) => a + m.stats.hp, 0));
    }) as [number, number];
    const detail = { alive, ratio };
    if (alive[0] !== alive[1]) return { winner: alive[0] > alive[1] ? 0 : 1, detail };
    if (ratio[0] !== ratio[1]) return { winner: ratio[0] > ratio[1] ? 0 : 1, detail };
    return { winner: "draw", detail };
  }

  // ---------- 연결 ----------
  onDisconnect(id: string) {
    const inv = this.inviteOf(id);
    if (inv) this.dropInvite(inv, "offline");
    const d = this.byAccount.get(id);
    if (d) {
      const p = d.p[d.p[0].id === id ? 0 : 1];
      if (p.disconnectedAt === null) p.disconnectedAt = this.now();
    }
  }
  onConnect(id: string) {
    const d = this.byAccount.get(id);
    if (d) d.p[d.p[0].id === id ? 0 : 1].disconnectedAt = null;
  }

  // ---------- 끝내기 ----------
  private finish(d: Duel, winner: 0 | 1 | "draw", reason: DuelEndReason, events: ReturnType<typeof runTurn>, detail?: { alive: [number, number]; ratio: [number, number] }): [DuelEnd, DuelEnd] {
    // 결과 저장: 양쪽 포켓몬의 HP·PP·상태와 경험치를 한 트랜잭션으로(보상은 없다).
    // 경험치는 원작 공식 1배: 상대 파티에서 쓰러뜨린 포켓몬마다 내 파티 전원에게(이기든 지든 비기든 항복이든 쓰러뜨린 만큼).
    // 파티 전원이 기절한 쪽은 야생 전멸처럼 전원 회복시키고 wiped 로 알린다(앱이 센터 문 앞으로 보낸다).
    const wiped = ([0, 1] as const).map((s) => d.state.sides[s].mons.every((m) => m.hp <= 0)) as [boolean, boolean];
    const expEvents: [unknown[], unknown[]] = [[], []];
    const upd = this.db.prepare(`UPDATE creatures SET cur_hp = ?, moves_json = ?, status = ?, exp = ?, level = ? WHERE id = ? AND account_id = ?`);
    this.db.transaction(() => {
      for (const s of [0, 1] as const) {
        const foes = d.state.sides[s === 0 ? 1 : 0].mons.filter((f) => f.hp <= 0);
        d.state.sides[s].mons.forEach((m, i) => {
          const id = d.p[s].creatureIds[i]!;
          const row = this.db.prepare(`SELECT * FROM creatures WHERE id = ? AND account_id = ?`).get(id, d.p[s].id) as Row | undefined;
          if (!row) return;
          const r = applyExp(this.ctx, row, m, foes, DUEL_EXP_MULT);
          expEvents[s].push(...r.events);
          if (wiped[s]) upd.run(null, JSON.stringify(m.moves.map((x) => ({ ...x, pp: x.maxPp }))), null, r.exp, r.level, id, d.p[s].id);
          else upd.run(r.hp, JSON.stringify(m.moves), m.status, r.exp, r.level, id, d.p[s].id);
        });
        // 기절한 포켓몬은 파티 맨 뒤로(전멸한 쪽은 위에서 전원 회복돼 순서가 그대로).
        sortFaintedToBack(this.db, d.p[s].id);
      }
    })();
    this.duels.delete(d.id);
    for (const p of d.p) this.byAccount.delete(p.id);
    const info = this.moveInfo(events);
    const ends = ([0, 1] as const).map((s): DuelEnd => {
      const e: DuelEnd = {
        duelId: d.id,
        result: winner === "draw" ? "draw" : winner === s ? "win" : "lose",
        reason,
        winnerId: winner === "draw" ? null : d.p[winner].id,
        wiped: wiped[s],
      };
      if (detail) {
        const o = s === 0 ? 1 : 0;
        e.detail = { myAlive: detail.alive[s], foeAlive: detail.alive[o], myHpRatio: detail.ratio[s], foeHpRatio: detail.ratio[o] };
      }
      return e;
    }) as [DuelEnd, DuelEnd];
    for (const s of [0, 1] as const) {
      this.lastEnd.set(d.p[s].id, ends[s]);
      this.send(d.p[s].id, { type: "duel_end", end: ends[s], events: [...this.flip(events, s), ...expEvents[s]], moveInfo: info });
    }
    return ends;
  }

  // ---------- 이벤트 변환 ----------
  /** 엔진 이벤트(side 0 = 대전 앞쪽 플레이어)를 보는 사람 시점(0 = 나)으로 바꾼다. */
  private flip(events: unknown[], viewer: 0 | 1): unknown[] {
    if (viewer === 0) return events;
    return events.map((e) => {
      const o = { ...(e as Record<string, unknown>) };
      if (o.side === 0 || o.side === 1) o.side = o.side === 0 ? 1 : 0;
      if (o.type === "end" && (o.winner === 0 || o.winner === 1)) o.winner = o.winner === 0 ? 1 : 0;
      return o;
    });
  }

  private moveInfo(events: unknown[]): Record<number, DuelMoveInfo> {
    const out: Record<number, DuelMoveInfo> = {};
    for (const e of events as { type?: string; moveId?: number }[]) {
      if (e.type !== "move" || typeof e.moveId !== "number" || out[e.moveId]) continue;
      const m = this.ctx.moves.moveById.get(e.moveId);
      out[e.moveId] = { identifier: m?.identifier ?? "struggle", cls: m?.damageClass ?? "physical", nameKo: m?.nameKo ?? "발버둥", typeId: m?.typeId ?? 0 };
    }
    return out;
  }
}
