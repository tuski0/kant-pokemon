// 플레이어 대전 전투 화면의 순수한 부분: 서버 상태 → 야생 전투 화면용 상태 변환, 시간 표시, 결과 문장, 안내 문장.
import type { DuelEnd, DuelView, WildBattleView } from "@kant/shared";
import { withSubjectParticle, withTopicParticle } from "./josa";
import type { BattleSession } from "./ui";

/** 대전 상태를 야생 전투 화면(BattleTop)이 그릴 수 있는 모양으로 바꾼다. 상대는 기술·PP 가 없다. 가방 물건은 없다. */
export function duelToWild(v: DuelView): WildBattleView {
  return {
    turn: v.turn,
    section: 0,
    player: v.me.party,
    active: v.me.active,
    enemy: { ...v.foe.active },
    pending: v.phase === "force_switch" && v.needAction,
    balls: [],
    healItems: [],
    result: null,
  };
}

/** 화면에 표시할 값을 서버 상태에서 처음 만든다. */
export function startDuelSession(view: DuelView, message: string = introText(view)): BattleSession {
  const w = duelToWild(view);
  return {
    view: w,
    disp: {
      active: w.active,
      hp: w.player.map((m) => m.hp),
      status: w.player.map((m) => m.status),
      enemyHp: w.enemy.hp,
      enemyStatus: w.enemy.status,
      fx: { me: "fx-enter", enemy: "fx-enter-enemy", mk: 0, ek: 0 },
      effect: null,
      message,
    },
  };
}

export const introText = (v: DuelView): string => `${withSubjectParticle(v.foe.name)} 승부를 걸어왔다!`;

/** 아래 화면이 상대를 기다리는 중이면 위 화면에 보일 문장. 아니면 null. */
export function waitText(v: DuelView): string | null {
  if (v.phase === "force_switch" && !v.needAction) return "상대가 다음 포켓몬을 고르는 중…";
  if (v.submitted) return "상대가 고르는 중…";
  return null;
}

/** 내 차례일 때 위 화면 문장. */
export function promptText(v: DuelView): string {
  const me = v.me.party[v.me.active];
  if (v.phase === "force_switch" && v.needAction) return "다음에 내보낼 포켓몬을 고르자!";
  return me ? `${withTopicParticle(me.nameKo)} 무엇을 할까?` : "무엇을 할까?";
}

export function mmss(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * 시간 표시. 서버가 view 를 만든 시각(syncedAt) 이후 지난 시간만 로컬에서 뺀다(판정은 서버가 한다).
 * 연출 대기 중(waitingReady)에는 선택 시간이 흐르지 않고, 내 시간은 내가 고를 차례이면서 아직 안 골랐을 때만 흐른다.
 */
export function clockOf(v: DuelView, syncedAt: number, now: number): { turnSec: number; bank: string } {
  const el = Math.max(0, now - syncedAt);
  const running = !v.waitingReady;
  const turnMs = Math.max(0, v.turnLeftMs - (running ? el : 0));
  const bankRuns = running && v.needAction && !v.submitted;
  const bankMs = Math.max(0, v.myBankLeftMs - (bankRuns ? el : 0));
  return { turnSec: Math.ceil(turnMs / 1000), bank: mmss(bankMs) };
}
export const clockText = (c: { turnSec: number; bank: string }): string => `턴 ${c.turnSec}초 · 내 시간 ${c.bank}`;

/** 결과 문장(내 시점). 경험치·보상은 아직 없으므로 암시하지 않는다. */
export function resultText(e: DuelEnd): string {
  const { result, reason } = e;
  if (reason === "forfeit") return result === "win" ? "상대가 도망쳤다! 대전에서 이겼다!" : result === "lose" ? "도망쳤다… 대전에서 졌다…" : "대전이 무승부로 끝났다.";
  if (reason === "disconnect") return result === "win" ? "상대의 연결이 끊겨 대전에서 이겼다!" : result === "lose" ? "연결이 끊겨 대전에서 졌다…" : "대전이 무승부로 끝났다.";
  if (reason === "bank_time") {
    return result === "win" ? "상대의 시간이 모두 떨어졌다! 대전에서 이겼다!" : result === "lose" ? "내 시간이 모두 떨어졌다… 대전에서 졌다…" : "시간이 모두 떨어져 대전이 무승부로 끝났다.";
  }
  if (reason === "total_time") {
    const d = e.detail;
    const basis = d && d.myAlive !== d.foeAlive ? "남은 포켓몬 수" : "남은 체력";
    if (result === "win") return `대전 시간이 끝났다! ${basis}에서 앞서 대전에서 이겼다!`;
    if (result === "lose") return `대전 시간이 끝났다… ${basis}에서 뒤져 대전에서 졌다…`;
    return "대전 시간이 끝나 무승부로 끝났다.";
  }
  // faint
  return result === "win" ? "상대의 포켓몬이 모두 쓰러졌다! 대전에서 이겼다!" : result === "lose" ? "내 포켓몬이 모두 쓰러졌다… 대전에서 졌다…" : "서로 모두 쓰러져 대전이 무승부로 끝났다.";
}
