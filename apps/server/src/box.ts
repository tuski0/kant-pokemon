import type Database from "better-sqlite3";
import type { WebSocket } from "@fastify/websocket";
import { DEFAULT_BOX_INTERVAL_MS, type BoxState, type WsServerMessage } from "@kant/shared";

/** 시간 원천과 타이머. 운영에서는 실제 시계, 테스트에서는 가짜 시계를 주입한다. */
export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (h) => clearInterval(h as NodeJS.Timeout),
};

/** 활성 계정의 진행분을 DB 에 저장하는 간격. */
export const BOX_CHECKPOINT_MS = 60_000;

interface PlayerBoxRow {
  progress_ms: number;
  has_box: number;
}

interface Session {
  ws: WebSocket;
  paused: boolean;
  /** 시간이 흐르기 시작한 시각. 멈춰 있으면 null. */
  since: number | null;
  /** since 시점(또는 멈춘 시점)까지 쌓인 시간. */
  progress: number;
  hasBox: boolean;
  starter: boolean;
  timer: unknown;
  /** 시간 경험치용: 켜 둔 시간을 마지막으로 정산한 시각. 멈춰 있거나 스타팅이 없으면 null. */
  expSince: number | null;
}

/**
 * 유효 실행 시간을 서버가 잰다. 인증된 WebSocket 이 연결되어 있고, 일시정지가 아니고,
 * 상자가 없고, 스타팅을 가진 동안만 흐른다. DB 쓰기는 pause·연결 종료·상자 지급·체크포인트·종료 때뿐이다.
 */
export class BoxTimer {
  private sessions = new Map<string, Session>();
  private checkpoint: unknown = null;

  constructor(
    private db: Database.Database,
    private send: (ws: WebSocket, msg: WsServerMessage) => void,
    private clock: Clock = realClock,
    readonly intervalMs: number = DEFAULT_BOX_INTERVAL_MS,
    /** 켜 둔 시간(ms)을 정산할 때마다 부른다(체크포인트·일시정지·연결 종료). 상자 보유와 무관하게 흐른다. */
    private onActive: ((accountId: string, ms: number) => void) | null = null,
  ) {}

  /** 켜 둔 시간을 정산해 onActive 로 넘긴다. */
  private flushActive(accountId: string, s: Session) {
    if (s.expSince === null) return;
    const now = this.clock.now();
    const ms = now - s.expSince;
    s.expSince = this.isActive(s) ? now : null;
    if (ms > 0) this.onActive?.(accountId, ms);
  }

  private isActive(s: Session): boolean {
    return !s.paused && s.starter;
  }

  private hasStarter(accountId: string): boolean {
    return (
      this.db.prepare(`SELECT 1 FROM starter_offers WHERE account_id = ? AND chosen_creature_id IS NOT NULL`).get(accountId) !== undefined
    );
  }

  private readRow(accountId: string): PlayerBoxRow {
    return (
      (this.db.prepare(`SELECT progress_ms, has_box FROM players WHERE id = ?`).get(accountId) as PlayerBoxRow | undefined) ?? {
        progress_ms: 0,
        has_box: 0,
      }
    );
  }

  private current(s: Session): number {
    return s.progress + (s.since !== null ? this.clock.now() - s.since : 0);
  }

  private isRunning(s: Session): boolean {
    return !s.paused && !s.hasBox && s.starter;
  }

  private view(s: Session): BoxState {
    return {
      hasBox: s.hasBox,
      progressMs: s.hasBox ? 0 : Math.min(Math.floor(this.current(s)), this.intervalMs),
      intervalMs: this.intervalMs,
      running: this.isRunning(s),
    };
  }

  private persist(accountId: string, s: Session) {
    // 스타팅을 고르기 전에는 players 행이 없을 수 있고, 그때는 쌓인 시간도 없다.
    this.db
      .prepare(`UPDATE players SET progress_ms = ?, has_box = ? WHERE id = ?`)
      .run(s.hasBox ? 0 : Math.floor(this.current(s)), s.hasBox ? 1 : 0, accountId);
  }

  /** 흐르는 시간을 progress 에 합산한다(DB 쓰기 없음). */
  private settle(s: Session) {
    if (s.since !== null) {
      s.progress += this.clock.now() - s.since;
      s.since = this.isRunning(s) ? this.clock.now() : null;
    }
  }

  /** 상태에 맞게 시작/정지하고 지급 타이머를 다시 건다. 이미 간격에 도달했으면 바로 지급한다. */
  private reschedule(accountId: string, s: Session) {
    if (s.timer !== null) this.clock.clearTimeout(s.timer);
    s.timer = null;
    if (!this.isRunning(s)) {
      this.settle(s);
      s.since = null;
      return;
    }
    if (s.since === null) s.since = this.clock.now();
    const remaining = this.intervalMs - this.current(s);
    if (remaining <= 0) {
      this.grant(accountId, s);
      return;
    }
    s.timer = this.clock.setTimeout(() => {
      s.timer = null;
      if (this.sessions.get(accountId) === s && this.isRunning(s)) this.grant(accountId, s);
    }, remaining);
  }

  private grant(accountId: string, s: Session) {
    s.hasBox = true;
    s.progress = 0; // 넘친 시간은 버린다.
    s.since = null;
    if (s.timer !== null) this.clock.clearTimeout(s.timer);
    s.timer = null;
    this.persist(accountId, s);
    this.send(s.ws, { type: "box", ...this.view(s) });
  }

  private notify(s: Session) {
    this.send(s.ws, { type: "box", ...this.view(s) });
  }

  /** 인증된 연결을 등록한다. 같은 계정의 이전 연결은 정산·저장 후 대체한다(이중 누적 없음). */
  attach(accountId: string, ws: WebSocket) {
    this.detachSession(accountId);
    const row = this.readRow(accountId);
    const s: Session = {
      ws,
      paused: false,
      since: null,
      progress: row.progress_ms,
      hasBox: row.has_box === 1,
      starter: this.hasStarter(accountId),
      timer: null,
      expSince: null,
    };
    s.expSince = this.isActive(s) ? this.clock.now() : null;
    this.sessions.set(accountId, s);
    this.reschedule(accountId, s);
    this.startCheckpoint();
    this.notify(s);
  }

  /** 연결이 닫혔다. 이미 교체된 연결이면 무시한다. */
  detach(accountId: string, ws: WebSocket) {
    if (this.sessions.get(accountId)?.ws !== ws) return;
    this.detachSession(accountId);
  }

  private detachSession(accountId: string) {
    const s = this.sessions.get(accountId);
    if (!s) return;
    if (s.timer !== null) this.clock.clearTimeout(s.timer);
    s.timer = null;
    this.flushActive(accountId, s);
    s.expSince = null;
    this.settle(s);
    s.since = null;
    if (s.progress >= this.intervalMs && !s.hasBox) {
      s.hasBox = true;
      s.progress = 0;
    }
    this.persist(accountId, s);
    this.sessions.delete(accountId);
    if (this.sessions.size === 0) this.stopCheckpoint();
  }

  setPaused(accountId: string, ws: WebSocket, paused: boolean) {
    const s = this.sessions.get(accountId);
    if (!s || s.ws !== ws || s.paused === paused) return;
    this.flushActive(accountId, s);
    this.settle(s);
    s.paused = paused;
    s.expSince = this.isActive(s) ? this.clock.now() : null;
    this.reschedule(accountId, s);
    if (this.sessions.get(accountId) === s) {
      if (paused) this.persist(accountId, s);
      this.notify(s);
    }
  }

  /** DB 가 바뀌었을 때(스타팅 선택, 이후 상자 개봉 등) 다시 읽어 상태를 갱신하고 box 메시지를 보낸다. */
  refresh(accountId: string) {
    const s = this.sessions.get(accountId);
    if (!s) return;
    const row = this.readRow(accountId);
    s.progress = row.progress_ms;
    s.hasBox = row.has_box === 1;
    s.since = null;
    s.starter = this.hasStarter(accountId);
    if (s.expSince === null && this.isActive(s)) s.expSince = this.clock.now();
    this.reschedule(accountId, s);
    if (this.sessions.get(accountId) === s) this.notify(s);
  }

  /** 연결 여부와 무관한 현재 상태(HTTP GET /box). 연결이 없으면 시간은 흐르지 않는다. */
  state(accountId: string): BoxState {
    const s = this.sessions.get(accountId);
    if (s) return this.view(s);
    const row = this.readRow(accountId);
    return { hasBox: row.has_box === 1, progressMs: row.has_box === 1 ? 0 : row.progress_ms, intervalMs: this.intervalMs, running: false };
  }

  private startCheckpoint() {
    if (this.checkpoint !== null) return;
    this.checkpoint = this.clock.setInterval(() => {
      for (const [id, s] of this.sessions) {
        this.flushActive(id, s);
        if (this.isRunning(s)) {
          this.settle(s);
          this.persist(id, s);
        }
      }
    }, BOX_CHECKPOINT_MS);
  }

  private stopCheckpoint() {
    if (this.checkpoint !== null) this.clock.clearInterval(this.checkpoint);
    this.checkpoint = null;
  }

  /** 서버 종료: 모든 연결의 진행분을 저장하고 타이머를 정리한다. */
  shutdown() {
    for (const id of [...this.sessions.keys()]) this.detachSession(id);
    this.stopCheckpoint();
  }
}
