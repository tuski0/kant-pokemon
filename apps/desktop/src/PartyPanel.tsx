import { PartyIcon } from "./hooks";
import { ShinyMark } from "./shiny";

/** 파티 패널 하나(파티 화면·전투 교체 화면이 같이 쓴다). */
export type PanelMon = { speciesId: number; nameKo: string; level: number; shiny?: boolean; form?: string; hp?: number; maxHp?: number; /** 다음 레벨까지 진행(0~100). 없으면 막대를 그리지 않는다 */ expPct?: number };

export function PartyPanel({ c, lead, url, state, showHp = true, canEvolve, onClick, disabled }: {
  c: PanelMon | null;
  /** 이름 앞에 ★(대표·지금 나와 있는 포켓몬)을 붙이고 모양을 다르게 한다 */
  lead?: boolean;
  url: string;
  state: "" | "sel" | "moving";
  showHp?: boolean;
  canEvolve?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const cls = ["panel", lead ? "lead" : "", c ? "" : "empty", c && c.hp === 0 ? "faint" : "", state === "sel" ? "sel" : "", state === "moving" ? "moving" : ""].filter(Boolean).join(" ");
  if (!c) return <button className={cls} onClick={onClick} aria-label="빈 칸" />;
  const hp = c.maxHp;
  const cur = c.hp ?? hp;
  return (
    <button className={cls} onClick={onClick} disabled={disabled}>
      <span className="p-sprite"><PartyIcon url={url} speciesId={c.speciesId} box={58} form={c.form} shiny={c.shiny} /></span>
      <span className="p-name">{lead ? "★ " : ""}{c.nameKo}<ShinyMark shiny={c.shiny} /></span>
      <span className="p-lv">Lv.{c.level}{canEvolve ? <b className="p-evo" title="진화할 수 있다"> ✦진화</b> : null}</span>
      <span className="p-hp">
        <span className="p-hp-bar"><i style={{ width: `${hp ? Math.max(0, Math.min(100, ((cur ?? hp) / hp) * 100)) : 100}%`, background: hp && (cur ?? hp) / hp <= 0.2 ? "#e04040" : hp && (cur ?? hp) / hp <= 0.5 ? "#e8c020" : undefined }} /></span>
        {showHp && hp !== undefined ? `${cur}/${hp}` : ""}
      </span>
      {c.expPct !== undefined && <span className="p-exp"><i style={{ width: `${c.expPct}%` }} /></span>}
    </button>
  );
}
