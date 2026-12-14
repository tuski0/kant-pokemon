import type { BattleEvent } from "@kant/battle";
import { withObjectParticle, withSubjectParticle, withTopicParticle } from "./josa";

export interface TextCtx {
  /** 지금 앞에 나와 있는 이름: 0 = 내 포켓몬, 1 = 상대 */
  nameOf(side: 0 | 1): string;
  /** 파티 안의 이름(교체 때) */
  partyName(index: number): string;
  moveName(id: number): string;
}

const STATUS_TEXT: Record<string, string> = {
  par: "마비되어 기술이 나오기 어려워졌다!",
  slp: "잠들어 버렸다!",
  frz: "얼어붙었다!",
  brn: "화상을 입었다!",
  psn: "독에 걸렸다!",
  tox: "맹독에 걸렸다!",
};
export const BALL_NAME: Record<string, string> = { "poke-ball": "몬스터볼", "great-ball": "슈퍼볼", "ultra-ball": "하이퍼볼", "master-ball": "마스터볼" };
const STAT_NAME: Record<string, string> = { atk: "공격", def: "방어", spa: "특수공격", spd: "특수방어", spe: "스피드", acc: "명중률", eva: "회피율" };

/** 사건 하나를 화면에 보일 문장들로 바꾼다(문장은 새로 썼다). */
export function eventTexts(ev: BattleEvent, ctx: TextCtx): string[] {
  switch (ev.type) {
    case "turn":
      return [];
    case "switch":
      return [ev.side === 0 ? `${withSubjectParticle(ctx.partyName(ev.to))} 나왔다!` : `${withSubjectParticle(ctx.partyName(ev.to))} 나타났다!`];
    case "move":
      return [`${ctx.nameOf(ev.side)}의 ${ctx.moveName(ev.moveId)}!`];
    case "miss":
      return [`${withTopicParticle(ctx.nameOf(ev.side))} 공격이 빗나갔다!`];
    case "damage": {
      const out: string[] = [];
      if (ev.crit) out.push("급소에 맞았다!");
      if (ev.effectiveness > 1) out.push("효과가 굉장했다!");
      else if (ev.effectiveness > 0 && ev.effectiveness < 1) out.push("효과가 별로인 듯하다...");
      return out;
    }
    case "heal":
      return [`${withSubjectParticle(ctx.nameOf(ev.side))} 체력을 회복했다!`];
    case "status":
      return [`${withTopicParticle(ctx.nameOf(ev.side))} ${STATUS_TEXT[ev.status] ?? "상태가 나빠졌다!"}`];
    case "stage": {
      const n = STAT_NAME[ev.stat] ?? ev.stat;
      const a = Math.abs(ev.change);
      const how = ev.change > 0 ? (a >= 2 ? "크게 올랐다!" : "올랐다!") : a >= 2 ? "크게 떨어졌다!" : "떨어졌다!";
      return [`${withTopicParticle(ctx.nameOf(ev.side))} ${withSubjectParticle(n)} ${how}`];
    }
    case "cant":
      if (ev.reason === "slp") return [`${withTopicParticle(ctx.nameOf(ev.side))} 쿨쿨 자고 있다.`];
      if (ev.reason === "frz") return [`${withTopicParticle(ctx.nameOf(ev.side))} 얼어서 움직일 수 없다!`];
      if (ev.reason === "par") return [`${withTopicParticle(ctx.nameOf(ev.side))} 몸이 저려서 움직일 수 없다!`];
      if (ev.reason === "flinch") return [`${withTopicParticle(ctx.nameOf(ev.side))} 겁을 먹어서 움직일 수 없다!`];
      return [`${withTopicParticle(ctx.nameOf(ev.side))} 쓸 수 있는 기술이 없다!`];
    case "wake":
      return [`${withTopicParticle(ctx.nameOf(ev.side))} 눈을 떴다!`];
    case "thaw":
      return [`${withSubjectParticle(ctx.nameOf(ev.side))} 얼음에서 풀려났다!`];
    case "residual":
      return [ev.status === "brn" ? `${withTopicParticle(ctx.nameOf(ev.side))} 화상 때문에 피해를 입었다!` : `${withTopicParticle(ctx.nameOf(ev.side))} 독 때문에 피해를 입었다!`];
    case "noeffect":
      return [`${ctx.nameOf(ev.side)}에게는 효과가 없는 것 같다...`];
    case "fail":
      return ["하지만 아무 일도 일어나지 않았다!"];
    case "disobey": {
      const n = ctx.nameOf(ev.side);
      if (ev.kind === "nap") return [`${withTopicParticle(n)} 낮잠을 자기 시작했다!`];
      if (ev.kind === "loaf") return [`${withTopicParticle(n)} 게으름을 피우고 있다!`];
      if (ev.kind === "ignore") return [`${withTopicParticle(n)} 말을 듣지 않는다!`];
      return [`${withTopicParticle(n)} 영문도 모르고 스스로를 공격했다!`];
    }
    case "faint":
      return [`${withSubjectParticle(ctx.nameOf(ev.side))} 쓰러졌다!`];
    case "end":
      return [];
    case "run":
      return [ev.ok ? "무사히 도망쳤다!" : "도망칠 수 없었다!"];
    case "exp":
      return [`${withSubjectParticle(ev.nameKo)} 경험치 ${ev.amount}${[0, 1, 3, 6, 7, 8].includes(ev.amount % 10) ? "을" : "를"} 얻었다!`];
    case "levelup":
      return [`${withSubjectParticle(ev.nameKo)} 레벨 ${ev.level}${[0, 3, 6].includes(ev.level % 10) ? "으로" : "로"} 올랐다!`];
    case "learnable":
      return [`${withTopicParticle(ev.nameKo)} 새로 떠올릴 수 있는 기술이 생겼다! (포켓몬 → 기술 관리)`];
    case "wiped":
      return ["눈앞이 캄캄해졌다..."];
    case "item": {
      const out: string[] = [];
      if (ev.revived) out.push(`${withSubjectParticle(ev.nameKo)} 되살아났다!`);
      else if (ev.healed > 0) out.push(`${withSubjectParticle(ev.nameKo)} 체력을 ${ev.healed} 회복했다!`);
      if (ev.cured) out.push(`${withTopicParticle(ev.nameKo)} 상태이상이 나았다!`);
      return out;
    }
    case "ball":
      return [`${withObjectParticle(BALL_NAME[ev.item] ?? "볼")} 던졌다!`];
    case "shake":
      return [];
    case "broke":
      return ["앗! 포켓몬이 볼에서 튀어나왔다!"];
    case "caught":
      return [`신난다! 야생의 ${withObjectParticle(ev.nameKo)} 잡았다!`, ...(ev.toBox ? [`${withTopicParticle(ev.nameKo)} 박스로 보내졌다.`] : [])];
  }
}
