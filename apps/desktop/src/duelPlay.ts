// 대전에서 받은 사건(내 시점 BattleEvent)을 위 화면에 차례로 보여 준다. 야생 전투 화면(BattleScreen.play)과 같은 연출·문장을 쓰되,
// 대전에는 볼·경험치·도망 사건이 없고 상대 파티를 모르므로(상대 기술·이름은 서버가 주는 값만) 필요한 만큼만 옮겼다.
import type { BattleEvent } from "@kant/battle";
import type { DuelMoveInfo, DuelView } from "@kant/shared";
import { eventTexts, type TextCtx } from "./battleText";
import { duelToWild } from "./duelBattle";
import { QUAKE, fxKindFor, type FxCall } from "./fxKinds";
import { playCry, sfx } from "./sound";
import type { BattleSession } from "./ui";

export const STEP_MS = 900;
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

export interface PlayEnv {
  url: string;
  session(): BattleSession;
  update(fn: (s: BattleSession) => BattleSession): void;
  wait(ms: number): Promise<void>;
}

/**
 * events 를 하나씩 보여 주고, 끝나면 화면 값을 next(턴이 처리된 뒤의 서버 상태)에 맞춘다. next 가 null 이면(대전 끝) 사건이 만든 값 그대로 둔다.
 * 상대가 교체한 사건에서는 next 의 앞에 나온 상대 포켓몬(그 턴이 끝난 뒤 모습)으로 바꿔 그린다.
 */
export async function playDuelEvents(env: PlayEnv, events: BattleEvent[], moveInfo: Record<number, DuelMoveInfo>, next: DuelView | null): Promise<void> {
  const nextWild = next ? duelToWild(next) : null;
  let effectK = 0;
  const setDisp = (fn: (d: BattleSession["disp"]) => BattleSession["disp"]) => env.update((s) => ({ ...s, disp: fn(s.disp) }));
  const effect = (e: DistributiveOmit<FxCall, "k">) => setDisp((d) => ({ ...d, effect: { ...e, k: ++effectK + Date.now() } as FxCall }));
  const fx = (side: 0 | 1, cls: string) => setDisp((d) => ({ ...d, fx: side === 0 ? { ...d.fx, me: cls, mk: d.fx.mk + 1 } : { ...d.fx, enemy: cls, ek: d.fx.ek + 1 } }));
  const myMoveName = (id: number) => env.session().view.player.flatMap((p) => p.moves ?? []).find((m) => m.moveId === id)?.nameKo;

  for (const ev of events) {
    if (ev.type === "switch" && ev.side === 1 && nextWild) {
      // 상대가 바꿔 낸 포켓몬: 이름·레벨·그림을 새 것으로(체력은 이번 턴이 끝난 값에서 시작해 이후 피해 사건이 맞춘다)
      env.update((s) => ({
        view: { ...s.view, enemy: nextWild.enemy },
        moveHint: s.moveHint,
        disp: { ...s.disp, enemyHp: nextWild.enemy.hp, enemyStatus: nextWild.enemy.status, fx: { ...s.disp.fx, enemy: "fx-enter-enemy", ek: s.disp.fx.ek + 1 } },
      }));
      playCry(env.url, nextWild.enemy.speciesId);
    }
    if (ev.type === "move") {
      const mv = moveInfo[ev.moveId];
      const style = mv ? fxKindFor(mv) : "contact";
      if (style === "contact") fx(ev.side, ev.side === 0 ? "fx-attack-me" : "fx-attack-enemy");
      effect({ kind: "attack", from: ev.side, typeId: mv?.typeId ?? 1, style, quake: mv ? QUAKE.has(mv.identifier) : false });
    } else if (ev.type === "stage") {
      effect({ kind: "stage", on: ev.side, up: ev.change > 0 });
      sfx(ev.change > 0 ? "statUp" : "statDown");
    } else if (ev.type === "status") {
      effect({ kind: "ailment", on: ev.side, status: ev.status });
      sfx("status");
    } else if (ev.type === "heal") {
      effect({ kind: "heal", on: ev.side });
      sfx("heal");
    } else if (ev.type === "damage") {
      fx(ev.side, "fx-hit");
      if (ev.crit || ev.effectiveness > 1) effect({ kind: "shake" });
      sfx(ev.crit ? "crit" : ev.effectiveness > 1 ? "super" : ev.effectiveness < 1 ? "weak" : "hit");
    } else if (ev.type === "exp") sfx("exp");
    else if (ev.type === "levelup") sfx("levelUp");
    else if (ev.type === "miss") sfx("miss");
    else if (ev.type === "faint") {
      fx(ev.side, "fx-faint");
      sfx("faint");
    } else if (ev.type === "switch" && ev.side === 0) {
      fx(0, "fx-enter");
      playCry(env.url, env.session().view.player[ev.to]?.speciesId ?? 0);
    }

    if (ev.type === "damage" || ev.type === "heal" || ev.type === "residual") {
      setDisp((d) => (ev.side === 0 ? { ...d, hp: d.hp.map((h, i) => (i === d.active ? ev.hp : h)) } : { ...d, enemyHp: ev.hp }));
    } else if (ev.type === "switch" && ev.side === 0) {
      setDisp((d) => ({ ...d, active: ev.to }));
    } else if (ev.type === "status") {
      setDisp((d) => (ev.side === 0 ? { ...d, status: d.status.map((s, i) => (i === d.active ? ev.status : s)) } : { ...d, enemyStatus: ev.status }));
    } else if (ev.type === "wake" || ev.type === "thaw") {
      setDisp((d) => (ev.side === 0 ? { ...d, status: d.status.map((s, i) => (i === d.active ? null : s)) } : { ...d, enemyStatus: null }));
    }

    const cur = env.session();
    const ctx: TextCtx = {
      nameOf: (side) => (side === 0 ? (cur.view.player[cur.disp.active]?.nameKo ?? "?") : cur.view.enemy.nameKo),
      // 내 교체는 내 파티의 이름, 상대 교체는 이번 턴 뒤에 앞에 나와 있는 상대 포켓몬 이름(상대 파티는 모른다)
      partyName: (i) => (ev.type === "switch" && ev.side === 1 ? cur.view.enemy.nameKo : (cur.view.player[i]?.nameKo ?? "?")),
      moveName: (id) => moveInfo[id]?.nameKo ?? myMoveName(id) ?? "기술",
    };
    for (const text of eventTexts(ev, ctx)) {
      setDisp((d) => ({ ...d, message: text }));
      await env.wait(STEP_MS);
    }
  }

  if (nextWild) {
    env.update((s) => ({
      ...s,
      view: nextWild,
      disp: { ...s.disp, active: nextWild.active, hp: nextWild.player.map((m) => m.hp), status: nextWild.player.map((m) => m.status), enemyHp: nextWild.enemy.hp, enemyStatus: nextWild.enemy.status },
    }));
  }
}
