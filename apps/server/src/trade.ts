import { markCaught } from "./dex.js";
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { LoadedGameData } from "@kant/gamedata";
import {
  TRADE_INVITE_TIMEOUT_MS,
  TRADE_TOTAL_MS,
  type TradeActionResponse,
  type TradeCancelReason,
  type TradeEnd,
  type TradeMonInfo,
  type TradeStateResponse,
  type TradeView,
  type TradeWsMessage,
} from "@kant/shared";
import { getLayout } from "./party.js";
import { toCreature } from "./starter.js";

export class TradeError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

export interface TradeReg {
  sendToAccount(id: string, msg: TradeWsMessage): boolean;
  isConnected(id: string): boolean;
}
export interface TradePresence {
  positionOf(id: string): { x: number; y: number } | null;
}
/** 다른 활동(대전)과 서로 배타적으로 만들기 위한 연결. */
export interface TradeOthers {
  duelBusy(id: string): boolean;
}

interface Invite {
  id: string;
  from: string;
  to: string;
  at: number;
}
interface Side {
  id: string;
  offer: string | null;
  confirmed: boolean;
}
interface Session {
  id: string;
  startedAt: number;
  p: [Side, Side];
}

interface CreatureRowLite {
  id: string;
  account_id: string;
  party_slot: number | null;
  box_no: number | null;
  box_slot: number | null;
  [k: string]: unknown;
}

/** 진행 중인 교환과 신청을 서버 메모리에 둔다. DB 는 완료 때 한 번만(한 트랜잭션으로) 쓴다. */
export class TradeManager {
  private invites = new Map<string, Invite>();
  private sessions = new Map<string, Session>();
  private byAccount = new Map<string, Session>();
  private lastEnd = new Map<string, TradeEnd>();

  constructor(
    private db: Database.Database,
    private data: LoadedGameData,
    private reg: TradeReg,
    private presence: TradePresence,
    private now: () => number,
    private others: TradeOthers,
  ) {}

  private send(id: string, msg: TradeWsMessage) {
    this.reg.sendToAccount(id, msg);
  }

  /** 수락해서 진행 중인 교환이 있으면 true(포켓몬 상태·명단을 바꾸는 요청을 막을 때 쓴다). 대기 중인 신청은 해당하지 않는다. */
  active(id: string): boolean {
    return this.byAccount.has(id);
  }
  /** 신청을 주고받는 중이거나 교환 중이면 true(야생 전투·대전 신청을 막을 때 쓴다). */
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
  private row(id: string): CreatureRowLite | undefined {
    return this.db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as CreatureRowLite | undefined;
  }
  private info(creatureId: string): TradeMonInfo {
    const c = toCreature(this.data, this.row(creatureId) as never);
    return { speciesId: c.speciesId, nameKo: c.nameKo, level: c.level, nature: c.nature.nameKo, ability: c.ability.nameKo, types: c.types };
  }
  /** 내놓을 수 있는 포켓몬이 하나라도 있는지(대표를 뺀 파티가 있어야 한다). */
  /** 내놓을 수 있는 포켓몬이 있는가: 박스에 한 마리라도 있어야 한다(교환은 박스 포켓몬끼리). */
  private hasTradable(id: string): boolean {
    const r = this.db.prepare(`SELECT COUNT(*) AS n FROM creatures WHERE account_id = ? AND party_slot IS NULL AND box_no IS NOT NULL`).get(id) as { n: number };
    return r.n >= 1;
  }

  // ---------- 신청 ----------
  invite(from: string, targetId: unknown): { inviteId: string; expiresInMs: number } {
    this.tick();
    if (typeof targetId !== "string" || targetId === "") throw new TradeError(400, "invalid_request");
    if (targetId === from) throw new TradeError(400, "self_trade");
    const t = this.db.prepare(`SELECT 1 FROM accounts WHERE id = ? AND role = 'player'`).get(targetId);
    if (!t) throw new TradeError(404, "target_not_found");
    if (this.byAccount.has(from) || this.byAccount.has(targetId)) throw new TradeError(409, "already_in_trade");
    if (this.others.duelBusy(from) || this.others.duelBusy(targetId)) throw new TradeError(409, "already_in_duel");
    if (this.inviteOf(from) || this.inviteOf(targetId)) throw new TradeError(409, "invite_pending");
    if (this.inWild(from) || this.inWild(targetId)) throw new TradeError(409, "in_wild_battle");
    if (!this.reg.isConnected(targetId)) throw new TradeError(409, "target_offline");
    const a = this.presence.positionOf(from);
    const b = this.presence.positionOf(targetId);
    if (!a || !b) throw new TradeError(409, "not_in_field");
    if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) throw new TradeError(409, "not_adjacent");
    if (!this.hasTradable(from)) throw new TradeError(409, "no_tradable");
    const inv: Invite = { id: randomUUID(), from, to: targetId, at: this.now() };
    this.invites.set(inv.id, inv);
    this.send(targetId, { type: "trade_invite", inviteId: inv.id, fromId: from, fromName: this.nameOf(from), expiresInMs: TRADE_INVITE_TIMEOUT_MS });
    return { inviteId: inv.id, expiresInMs: TRADE_INVITE_TIMEOUT_MS };
  }

  private dropInvite(inv: Invite, reason: TradeCancelReason) {
    this.invites.delete(inv.id);
    this.send(inv.from, { type: "trade_cancelled", inviteId: inv.id, reason });
    this.send(inv.to, { type: "trade_cancelled", inviteId: inv.id, reason });
  }

  decline(id: string, inviteId: unknown) {
    this.tick();
    const inv = this.invites.get(String(inviteId));
    if (!inv || inv.to !== id) throw new TradeError(404, "no_invite");
    this.dropInvite(inv, "declined");
  }

  accept(id: string, inviteId: unknown): TradeView {
    this.tick();
    const inv = this.invites.get(String(inviteId));
    if (!inv || inv.to !== id) throw new TradeError(404, "no_invite");
    if (this.others.duelBusy(id)) throw new TradeError(409, "already_in_duel");
    if (this.inWild(id)) throw new TradeError(409, "in_wild_battle");
    if (!this.hasTradable(id)) throw new TradeError(409, "no_tradable");
    try {
      if (this.inWild(inv.from) || this.others.duelBusy(inv.from)) throw new TradeError(409, "in_wild_battle");
      if (!this.reg.isConnected(inv.from)) throw new TradeError(409, "target_offline");
      if (!this.hasTradable(inv.from)) throw new TradeError(409, "no_tradable");
    } catch {
      this.dropInvite(inv, "not_ready");
      throw new TradeError(409, "foe_not_ready");
    }
    this.invites.delete(inv.id);
    const s: Session = {
      id: randomUUID(),
      startedAt: this.now(),
      p: [
        { id: inv.from, offer: null, confirmed: false },
        { id: id, offer: null, confirmed: false },
      ],
    };
    this.sessions.set(s.id, s);
    this.byAccount.set(inv.from, s);
    this.byAccount.set(id, s);
    this.lastEnd.delete(inv.from);
    this.lastEnd.delete(id);
    this.send(inv.from, { type: "trade_start", view: this.view(s, 0) });
    return this.view(s, 1);
  }

  /** 신청자의 취소(수락 전) 또는 진행 중인 교환의 취소("아니요"). 이미 끝난 교환은 그 결과를 돌려준다. */
  cancel(id: string, raw: unknown): TradeActionResponse {
    this.tick();
    const b = (raw ?? {}) as { tradeId?: unknown; inviteId?: unknown };
    if (typeof b.inviteId === "string") {
      const inv = this.invites.get(b.inviteId);
      if (!inv || inv.from !== id) throw new TradeError(404, "no_invite");
      this.dropInvite(inv, "cancelled");
      return { view: null, end: null };
    }
    if (typeof b.tradeId !== "string") throw new TradeError(400, "invalid_request");
    const s = this.sessions.get(b.tradeId);
    if (!s || !this.sideOf(s, id)) {
      const le = this.lastEnd.get(id);
      if (le && le.tradeId === b.tradeId) return { view: null, end: le };
      throw new TradeError(404, "no_trade");
    }
    const end = this.finishCancelled(s, s.p[0].offer && s.p[1].offer ? "declined" : "cancelled");
    return { view: null, end: end[this.sideOf(s, id)!] };
  }

  private sideOf(s: Session, id: string): 0 | 1 | null {
    return s.p[0].id === id ? 0 : s.p[1].id === id ? 1 : null;
  }

  // ---------- 조회 ----------
  getState(id: string): TradeStateResponse {
    this.tick();
    const s = this.byAccount.get(id);
    const inv = this.inviteOf(id);
    const now = this.now();
    return {
      trade: s ? this.view(s, this.sideOf(s, id)!) : null,
      pendingInvite: inv
        ? {
            inviteId: inv.id,
            direction: inv.from === id ? "out" : "in",
            otherId: inv.from === id ? inv.to : inv.from,
            otherName: this.nameOf(inv.from === id ? inv.to : inv.from),
            expiresInMs: Math.max(0, TRADE_INVITE_TIMEOUT_MS - (now - inv.at)),
          }
        : null,
      lastEnd: this.lastEnd.get(id) ?? null,
    };
  }

  private view(s: Session, v: 0 | 1): TradeView {
    const me = s.p[v];
    const foe = s.p[v === 0 ? 1 : 0];
    const both = me.offer !== null && foe.offer !== null;
    return {
      tradeId: s.id,
      phase: both ? "confirm" : "choose",
      partner: { id: foe.id, name: this.nameOf(foe.id) },
      myOfferId: me.offer,
      foeChosen: foe.offer !== null,
      foeMon: both ? this.info(foe.offer!) : null,
      myMon: me.offer ? this.info(me.offer) : null,
      myConfirmed: me.confirmed,
      foeConfirmed: foe.confirmed,
      leftMs: Math.max(0, TRADE_TOTAL_MS - (this.now() - s.startedAt)),
    };
  }

  private push(s: Session, except: 0 | 1 | null) {
    for (const v of [0, 1] as const) if (v !== except) this.send(s.p[v].id, { type: "trade_update", view: this.view(s, v) });
  }

  private session(id: string, tradeId: unknown): { s: Session; v: 0 | 1 } {
    const s = typeof tradeId === "string" ? this.sessions.get(tradeId) : undefined;
    const v = s ? this.sideOf(s, id) : null;
    if (!s || v === null) throw new TradeError(404, "no_trade");
    return { s, v };
  }

  // ---------- 선택·확인 ----------
  /** 내놓을 박스 포켓몬 고르기. 같은 것을 다시 보내면 아무 일도 없고, 다른 것으로 바꾸면 양쪽의 확인이 풀린다. */
  offer(id: string, raw: unknown): TradeActionResponse {
    this.tick();
    const b = (raw ?? {}) as { tradeId?: unknown; creatureId?: unknown };
    if (typeof b.creatureId !== "string" || b.creatureId === "" || b.creatureId.length > 64) throw new TradeError(400, "invalid_request");
    const done = this.finished(id, b.tradeId);
    if (done) return done;
    const { s, v } = this.session(id, b.tradeId);
    this.checkOfferable(id, b.creatureId);
    const me = s.p[v];
    if (me.offer !== b.creatureId) {
      me.offer = b.creatureId;
      s.p[0].confirmed = false;
      s.p[1].confirmed = false;
      this.push(s, v);
    }
    return { view: this.view(s, v), end: null };
  }

  private checkOfferable(id: string, creatureId: string) {
    const r = this.row(creatureId);
    if (!r || r.account_id !== id) throw new TradeError(404, "creature_not_found");
    // 교환은 박스에 있는 포켓몬끼리만(파티·대표는 내놓을 수 없다).
    if (r.party_slot !== null || r.box_no === null || r.box_no === undefined) throw new TradeError(409, "not_in_box");
  }

  private finished(id: string, tradeId: unknown): TradeActionResponse | null {
    if (typeof tradeId !== "string" || this.sessions.has(tradeId)) return null;
    const le = this.lastEnd.get(id);
    return le && le.tradeId === tradeId ? { view: null, end: le } : null;
  }

  /** "예". 양쪽이 모두 확인하면 서버가 맞바꾼다. 이미 끝난 교환의 재전송은 그 결과를 돌려준다. */
  confirm(id: string, raw: unknown): TradeActionResponse {
    this.tick();
    const b = (raw ?? {}) as { tradeId?: unknown };
    const done = this.finished(id, b.tradeId);
    if (done) return done;
    const { s, v } = this.session(id, b.tradeId);
    if (s.p[0].offer === null || s.p[1].offer === null) throw new TradeError(409, "not_chosen");
    s.p[v].confirmed = true;
    if (s.p[0].confirmed && s.p[1].confirmed) {
      const ends = this.commit(s);
      return { view: null, end: ends[v] };
    }
    this.push(s, v);
    return { view: this.view(s, v), end: null };
  }

  // ---------- 커밋 ----------
  private commit(s: Session): [TradeEnd, TradeEnd] {
    const [a, b] = s.p;
    try {
      if (this.others.duelBusy(a.id) || this.others.duelBusy(b.id) || this.inWild(a.id) || this.inWild(b.id)) throw new TradeError(409, "busy");
      const infoA = this.info(a.offer!);
      const infoB = this.info(b.offer!);
      const nameA = this.nameOf(a.id);
      const nameB = this.nameOf(b.id);
      this.db.transaction(() => {
        // 커밋 직전 다시 검증: 각자 박스에 있다(교환 중 막은 API 가 뚫려도 한쪽만 바뀌지 않게).
        this.checkOfferable(a.id, a.offer!);
        this.checkOfferable(b.id, b.offer!);
        const rowA = this.row(a.offer!)!;
        const rowB = this.row(b.offer!)!;
        const clear = this.db.prepare(`UPDATE creatures SET box_no = NULL, box_slot = NULL WHERE id = ? AND account_id = ?`);
        const give = this.db.prepare(
          `UPDATE creatures SET account_id = ?, party_slot = NULL, box_no = ?, box_slot = ?, traded = 1,
             original_trainer_name = COALESCE(original_trainer_name, ?) WHERE id = ? AND account_id = ?`,
        );
        if (clear.run(a.offer!, a.id).changes !== 1 || clear.run(b.offer!, b.id).changes !== 1) throw new TradeError(409, "stale_offer");
        // A 의 포켓몬은 B 의 박스에서 B 가 내놓은 칸으로, B 의 포켓몬은 A 의 칸으로(서로 자리를 맞바꾼다).
        if (give.run(b.id, rowB.box_no, rowB.box_slot, nameA, a.offer!, a.id).changes !== 1 || give.run(a.id, rowA.box_no, rowA.box_slot, nameB, b.offer!, b.id).changes !== 1)
          throw new TradeError(409, "stale_offer");
        // 도감: 교환으로 받은 종은 잡은 것으로 기록한다(같은 트랜잭션).
        const now = this.now();
        const isShiny = (id: string) => (this.db.prepare(`SELECT shiny FROM creatures WHERE id = ?`).get(id) as { shiny: number } | undefined)?.shiny === 1;
        markCaught(this.db, b.id, infoA.speciesId, now, isShiny(a.offer!));
        markCaught(this.db, a.id, infoB.speciesId, now, isShiny(b.offer!));
      })();
      this.drop(s);
      const mk = (give: TradeMonInfo & { id: string }, got: TradeMonInfo & { id: string }): TradeEnd => ({ tradeId: s.id, result: "done", gave: give, got });
      const ends: [TradeEnd, TradeEnd] = [mk({ ...infoA, id: a.offer! }, { ...infoB, id: b.offer! }), mk({ ...infoB, id: b.offer! }, { ...infoA, id: a.offer! })];
      for (const v of [0, 1] as const) {
        this.lastEnd.set(s.p[v].id, ends[v]);
        this.send(s.p[v].id, { type: "trade_end", end: ends[v] });
      }
      return ends;
    } catch {
      // 트랜잭션은 롤백됐다. 아무것도 바뀌지 않았다.
      return this.finishCancelled(s, "failed");
    }
  }

  private drop(s: Session) {
    this.sessions.delete(s.id);
    for (const p of s.p) if (this.byAccount.get(p.id) === s) this.byAccount.delete(p.id);
  }

  private finishCancelled(s: Session, reason: TradeCancelReason): [TradeEnd, TradeEnd] {
    this.drop(s);
    const end: TradeEnd = { tradeId: s.id, result: "cancelled", reason };
    for (const p of s.p) {
      this.lastEnd.set(p.id, end);
      this.send(p.id, { type: "trade_end", end });
    }
    return [end, end];
  }

  // ---------- 시간·연결 ----------
  tick() {
    const now = this.now();
    for (const inv of [...this.invites.values()]) if (now - inv.at >= TRADE_INVITE_TIMEOUT_MS) this.dropInvite(inv, "timeout");
    for (const s of [...this.sessions.values()]) if (now - s.startedAt >= TRADE_TOTAL_MS) this.finishCancelled(s, "timeout");
  }

  /** 연결이 끊기면 즉시 취소한다(아무것도 바뀌지 않는다). */
  onDisconnect(id: string) {
    const inv = this.inviteOf(id);
    if (inv) this.dropInvite(inv, "offline");
    const s = this.byAccount.get(id);
    if (s) this.finishCancelled(s, "offline");
  }
}
