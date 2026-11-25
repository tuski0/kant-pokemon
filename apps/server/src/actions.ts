import type Database from "better-sqlite3";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import type { ActionResponse, ActionSeqGapResponse, BoxReward } from "@kant/shared";
import { applyInputBatch, NEW_PLAYER_GRACE_MS } from "./inputs.js";
import { BoxOpenError, openBox, openBoxFor } from "./box-open.js";
import type { RandomInt } from "./starter.js";

/** 409 로 돌려줄 오류(seq_gap, seq_conflict). */
export class ActionError extends Error {
  constructor(public readonly body: ActionSeqGapResponse | { error: "seq_conflict" }) {
    super(body.error);
  }
}

interface ActionCtx {
  db: Database.Database;
  data: LoadedGameData;
  rng: RandomInt;
  accountId: string;
  seq: number;
  nowMs: number;
  moves?: LoadedMoveData | null;
  payload: Record<string, unknown>;
}
/** 커밋 뒤에 라우트가 처리할 부수 효과: 다른 계정의 상자 타이머 새로 읽기, 친구에게 "상자를 열어 줬다" 알림. */
export interface ActionAfter {
  refreshAccounts?: string[];
  gift?: { to: string; byName: string; reward: BoxReward };
}
type HandlerOutcome =
  | ({ ok: true; result: unknown; refreshBox?: boolean } & ActionAfter)
  | { ok: false; error: string; detail?: Record<string, unknown> };

interface ActionHandler {
  /** 형식 검사. 틀리면 번호를 소비하지 않고 400 invalid_request. */
  validate(payload: Record<string, unknown>): boolean;
  /** 이미 열린 트랜잭션 안에서 실행된다. 비즈니스 실패는 throw 대신 { ok:false } 로 돌려준다(번호를 소비). */
  handle(ctx: ActionCtx): HandlerOutcome;
}

/** 7단계에서 "creature.evolve" 등은 여기에 처리기 하나를 추가하면 된다. */
const handlers = new Map<string, ActionHandler>([
  [
    "input.sync",
    {
      validate: (p) => typeof p.delta === "number" && Number.isInteger(p.delta) && p.delta >= 0 && p.delta <= 10_000_000,
      handle: (c) => ({ ok: true, result: applyInputBatch(c.db, c.accountId, `act-${c.seq}`, c.payload.delta as number, c.nowMs) }),
    },
  ],
  [
    "box.open",
    {
      validate: () => true,
      handle: (c) => {
        try {
          return { ok: true, result: openBox(c.db, c.data, c.accountId, `act-${c.seq}`, c.rng, c.nowMs, c.moves ?? undefined), refreshBox: true };
        } catch (e) {
          if (e instanceof BoxOpenError)
            return e.inputBalance === undefined
              ? { ok: false, error: e.code }
              : { ok: false, error: e.code, detail: { inputBalance: e.inputBalance } };
          throw e;
        }
      },
    },
  ],
  [
    // 친구의 상자를 대신 열어 준다(입력은 연 사람이 낸다, 보상은 주인이 받는다).
    "box.gift",
    {
      validate: (p) => typeof p.targetId === "string" && p.targetId.length >= 1 && p.targetId.length <= 64,
      handle: (c) => {
        const targetId = c.payload.targetId as string;
        try {
          const result = openBoxFor(c.db, c.data, c.accountId, targetId, c.rng, c.nowMs, c.moves ?? undefined);
          const me = c.db
            .prepare(`SELECT COALESCE(p.trainer_name, a.login_id) AS name FROM accounts a LEFT JOIN players p ON p.id = a.id WHERE a.id = ?`)
            .get(c.accountId) as { name: string } | undefined;
          return {
            ok: true,
            result,
            refreshAccounts: [targetId],
            gift: { to: targetId, byName: me?.name ?? "?", reward: result.reward },
          };
        } catch (e) {
          if (e instanceof BoxOpenError)
            return e.inputBalance === undefined
              ? { ok: false, error: e.code }
              : { ok: false, error: e.code, detail: { inputBalance: e.inputBalance } };
          throw e;
        }
      },
    },
  ],
]);

export function isActionKind(kind: string): boolean {
  return handlers.has(kind);
}
export function validateActionPayload(kind: string, payload: Record<string, unknown>): boolean {
  return handlers.get(kind)?.validate(payload) ?? false;
}

export function getLastSeq(db: Database.Database, accountId: string): number {
  const r = db.prepare(`SELECT action_seq FROM players WHERE id = ?`).get(accountId) as { action_seq: number } | undefined;
  return r?.action_seq ?? 0;
}

/**
 * 한 트랜잭션: seq 확인 -> 처리기 실행(차감·지급 포함) -> 응답 저장 -> action_seq 증가.
 * 처리 중 예외면 전부 롤백되고 예외가 그대로 올라간다(번호 소비 안 함).
 */
export function processAction(
  db: Database.Database,
  data: LoadedGameData,
  rng: RandomInt,
  accountId: string,
  seq: number,
  kind: string,
  payload: Record<string, unknown>,
  nowMs: number = Date.now(),
  moves?: LoadedMoveData | null,
): { response: ActionResponse; refreshBox: boolean; after?: ActionAfter } {
  const handler = handlers.get(kind);
  if (!handler) throw new Error(`unknown kind ${kind}`);
  return db.transaction((): { response: ActionResponse; refreshBox: boolean; after?: ActionAfter } => {
    db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(
      accountId,
      nowMs - NEW_PLAYER_GRACE_MS,
    );
    const last = getLastSeq(db, accountId);
    if (seq <= last) {
      const saved = db.prepare(`SELECT kind, response_json FROM actions WHERE account_id = ? AND seq = ?`).get(accountId, seq) as
        | { kind: string; response_json: string }
        | undefined;
      if (!saved || saved.kind !== kind) throw new ActionError({ error: "seq_conflict" });
      return { response: JSON.parse(saved.response_json) as ActionResponse, refreshBox: false };
    }
    if (seq > last + 1) throw new ActionError({ error: "seq_gap", expected: last + 1 });

    const out = handler.handle({ db, data, rng, accountId, seq, nowMs, moves, payload });
    const response: ActionResponse = out.ok
      ? { seq, ok: true, result: out.result }
      : out.detail === undefined
        ? { seq, ok: false, error: out.error }
        : { seq, ok: false, error: out.error, detail: out.detail };
    db.prepare(`INSERT INTO actions (account_id, seq, kind, response_json, created_at_ms) VALUES (?, ?, ?, ?, ?)`).run(
      accountId,
      seq,
      kind,
      JSON.stringify(response),
      nowMs,
    );
    db.prepare(`UPDATE players SET action_seq = ? WHERE id = ?`).run(seq, accountId);
    const after: ActionAfter | undefined = out.ok && (out.refreshAccounts || out.gift) ? { refreshAccounts: out.refreshAccounts, gift: out.gift } : undefined;
    return { response, refreshBox: out.ok && out.refreshBox === true, after };
  })();
}
