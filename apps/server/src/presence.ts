import type Database from "better-sqlite3";
import { PRESENCE_MAX_COORD, PRESENCE_RANGE, type PresencePos } from "@kant/shared";
import type { WsRegistry } from "./ws-registry.js";
import { arrivalLayer, type PresenceWorld, type Traversal } from "./fieldPosition.js";
import type { Layer } from "@kant/field";

const DIRS = new Set(["up", "down", "left", "right"]);
const MODES = new Set(["walk", "run", "bike", "surf"]);
/** 같은 계정의 이동 알림 최소 간격(ms). 서 있음(ms=0)은 항상 받는다. */
const MIN_GAP_MS = 30;

interface Entry extends PresencePos {
  name: string;
  trainer: string | null;
  at: number;
  layer: Layer;
  traversal?: Traversal;
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= PRESENCE_RANGE;

/** 필드에서 걷는 플레이어의 위치를 서버 메모리에 두고, 가까운 플레이어에게만 중계한다. 저장하지 않는다. */
export class Presence {
  private entries = new Map<string, Entry>();

  constructor(
    private db: Database.Database,
    private reg: WsRegistry,
    private now: () => number = Date.now,
    /** 칸 보고를 받을 때마다 부르는 곳(가 본 마을 기록). 메모리 확인만 하고 처음일 때만 DB 를 쓴다. */
    private onCell: ((id: string, x: number, y: number) => void) | null = null,
    private world: PresenceWorld | null = null,
    private surfing: (id: string) => boolean = () => false,
  ) {}

  static parse(v: unknown): PresencePos | null {
    const m = v as Partial<PresencePos> | null;
    if (!m || typeof m !== "object") return null;
    const ok = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= PRESENCE_MAX_COORD;
    if (!ok(m.x) || !ok(m.y) || !DIRS.has(m.dir as string) || !MODES.has(m.mode as string)) return null;
    if (typeof m.ms !== "number" || !Number.isFinite(m.ms) || m.ms < 0 || m.ms > 2000) return null;
    return { x: m.x as number, y: m.y as number, dir: m.dir!, mode: m.mode!, ms: Math.round(m.ms) };
  }

  private who(id: string): { name: string; trainer: string | null } {
    const r = this.db
      .prepare(
        `SELECT COALESCE(p.trainer_name, a.login_id) AS name, p.trainer AS trainer
         FROM accounts a LEFT JOIN players p ON p.id = a.id WHERE a.id = ?`,
      )
      .get(id) as { name: string; trainer: string | null } | undefined;
    return r ?? { name: "?", trainer: null };
  }

  private view(id: string, e: Entry) {
    return { type: "presence" as const, id, name: e.name, trainer: e.trainer, x: e.x, y: e.y, dir: e.dir, mode: e.mode, ms: e.ms };
  }

  /** 비전머신 조건을 통과한 현재 칸에서만 특수 이동을 허용한다. */
  allowTraversal(id: string, move: Traversal) {
    const from = this.entries.get(id);
    if (from) from.traversal = move;
  }

  update(id: string, raw: unknown) {
    const pos = Presence.parse(raw);
    if (!pos) return;
    const t = this.now();
    const prev = this.entries.get(id);
    const layer = this.world ? arrivalLayer(this.world, prev, pos, this.surfing(id)) : 0;
    if (layer === null) return;
    this.onCell?.(id, pos.x, pos.y);
    // 한 번에 여러 걸음이 와도 다음 걸음을 검사할 기준 칸은 놓치지 않는다.
    // 중계에만 간격을 적용하고, 범위를 벗어나는 경우에는 퇴장 알림을 보낸다.
    const quiet = prev && pos.ms > 0 && t - prev.at < MIN_GAP_MS;
    const who = prev ? { name: prev.name, trainer: prev.trainer } : this.who(id);
    const cur: Entry = { ...pos, ...who, at: quiet ? prev.at : t, layer };
    if (prev && prev.x === pos.x && prev.y === pos.y) cur.traversal = prev.traversal;
    this.entries.set(id, cur);
    for (const [other, o] of this.entries) {
      if (other === id) continue;
      const inNew = near(cur, o);
      const inOld = prev ? near(prev, o) : false;
      if (quiet && inOld === inNew) continue;
      if (inNew) {
        this.reg.sendToAccount(other, this.view(id, cur));
        if (!inOld) this.reg.sendToAccount(id, this.view(other, o));
      } else if (inOld) {
        this.reg.sendToAccount(other, { type: "presence_leave", id });
        this.reg.sendToAccount(id, { type: "presence_leave", id: other });
      }
    }
    return cur;
  }

  /** 중계 중인 마지막 위치(없으면 null). 파도타기·전설 포켓몬의 위치 확인에 쓴다. */
  positionOf(id: string): { x: number; y: number } | null {
    const e = this.entries.get(id);
    return e ? { x: e.x, y: e.y } : null;
  }

  /** 접속이 끊겼다. 가까이 있던 플레이어에게 사라졌다고 알린다. */
  leave(id: string) {
    const cur = this.entries.get(id);
    if (!cur) return;
    this.entries.delete(id);
    // 다음에 켜면 여기서 시작하도록 마지막 칸을 저장한다(접속을 끊을 때만 쓴다).
    this.db.prepare(`UPDATE players SET last_x = ?, last_y = ? WHERE id = ?`).run(cur.x, cur.y, id);
    for (const [other, o] of this.entries) if (near(cur, o)) this.reg.sendToAccount(other, { type: "presence_leave", id });
  }
}
