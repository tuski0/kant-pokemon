import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { CreatureMovesResponse, MoveSlotView } from "@kant/shared";
import { TYPE_COLOR, TYPE_KO } from "./BattleScreen";
import { type Creature, type StatValues, CropSprite, useServerUrl } from "./hooks";
import { ShinyMark } from "./shiny";
import { useUi } from "./ui";
import { wrapPage } from "./party";

const TABS = ["포켓몬 정보", "능력치", "기술"];
const STAT_ROWS: { key: keyof StatValues; label: string }[] = [
  { key: "hp", label: "HP" },
  { key: "atk", label: "공격" },
  { key: "def", label: "방어" },
  { key: "spa", label: "특공" },
  { key: "spd", label: "특방" },
  { key: "spe", label: "스피드" },
];

function InfoPage({ c, url }: { c: Creature; url: string }) {
  return (
    <div className="sum-info">
      <div className="sum-art"><CropSprite url={url} speciesId={c.speciesId} size={192} box={148} shiny={c.shiny} form={c.form} /></div>
      <dl className="sum-list">
        <dt>이름</dt><dd>{c.nameKo}<ShinyMark shiny={c.shiny} /> <span className="sum-lv">Lv.{c.level}</span></dd>
        <dt>타입</dt><dd>{c.types.map((t) => t.nameKo).join(" / ") || "-"}</dd>
        <dt>성격</dt><dd>{c.nature.nameKo}</dd>
        <dt>특성</dt><dd>{c.ability.nameKo}{c.ability.hidden ? " (숨겨진 특성)" : ""}</dd>
        <dt>얻은 곳</dt><dd>{c.traded ? (c.originalTrainerName ? `교환(원래 주인: ${c.originalTrainerName})` : "교환") : c.acquiredVia === "starter" ? "스타팅" : c.acquiredVia === "box" ? "상자" : c.acquiredVia === "wild" ? "야생" : c.acquiredVia === "egg" ? "알" : "-"}</dd>
        <dt>경험치</dt><dd>{c.exp === undefined ? "-" : c.exp.toLocaleString()}</dd>
        <dt>다음 레벨</dt>
        <dd>
          {c.expToNext === null || c.expToNext === undefined ? "최대 레벨" : `${Math.max(0, c.expToNext - (c.exp ?? 0)).toLocaleString()} 남음`}
          <span className="sum-exp"><i style={{ width: `${c.expToNext == null || c.levelBaseExp == null || c.exp == null ? 100 : Math.min(100, Math.max(0, ((c.exp - c.levelBaseExp) / Math.max(1, c.expToNext - c.levelBaseExp)) * 100))}%` }} /></span>
        </dd>
      </dl>
    </div>
  );
}

function StatsPage({ c }: { c: Creature }) {
  const vals = c.stats;
  const max = Math.max(60, ...(vals ? Object.values(vals) : [0]).map((v) => v * 1.15));
  return (
    <div className="sum-stats">
      <div className="sum-stat-head"><span /><span /><span /><span>개체 / 노력</span></div>
      {STAT_ROWS.map((r) => {
        const v = vals?.[r.key];
        return (
          <div className="sum-stat" key={r.key}>
            <span className="sum-stat-name">{r.label}</span>
            <strong>{v ?? "-"}</strong>
            <span className="sum-bar"><i style={{ width: v === undefined ? 0 : `${Math.min(100, (v / max) * 100)}%` }} /></span>
            <small>{c.ivs ? c.ivs[r.key] : "-"} / {c.evs ? c.evs[r.key] : "-"}</small>
          </div>
        );
      })}
    </div>
  );
}

const CLS_KO = { physical: "물리", special: "특수", status: "변화" } as const;

/** 지금 아는 기술 4칸(서버의 기술 관리 조회를 그대로 쓴다). 파티·박스 모두. */
function MovesPage({ c }: { c: Creature }) {
  const [moves, setMoves] = useState<MoveSlotView[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setMoves(null);
    setFailed(false);
    invoke<CreatureMovesResponse>("get_moves", { creatureId: c.id })
      .then((r) => alive && setMoves(r.current))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [c.id, c.level]);
  return (
    <div className="sum-moves">
      {[0, 1, 2, 3].map((i) => {
        const m = moves?.[i];
        if (!m) return <div className="sum-move" key={i}>{i === 0 && !moves ? (failed ? "기술을 불러오지 못했다" : "불러오는 중...") : "-"}</div>;
        return (
          <div className="sum-move" key={i}>
            <span className="bs-type" style={{ background: TYPE_COLOR[m.typeId] ?? "#999" }}>{TYPE_KO[m.typeId] ?? "?"}</span>
            <span className="sum-move-name">{m.nameKo}</span>
            <span className="sum-move-pp">PP {m.curPp}/{m.pp}</span>
            <small className="sum-move-info">{CLS_KO[m.cls]} · 위력 {m.power ?? "-"} · 명중 {m.accuracy ?? "-"}</small>
          </div>
        );
      })}
    </div>
  );
}

/** 위 화면: 원작 요약 화면처럼 3쪽(정보·능력치·기술). */
export function SummaryView({ creature, page, onPage }: { creature: Creature; page: number; onPage: (p: number) => void }) {
  const url = useServerUrl();
  const { setSummary, setSummaryPage } = useUi();
  return (
    <div className="summary">
      <div className="sum-band">
        <button aria-label="이전 쪽" onClick={() => onPage(wrapPage(page, -1))}>◀</button>
        <span className="sum-title">{TABS[page]}</span>
        <button aria-label="다음 쪽" onClick={() => onPage(wrapPage(page, 1))}>▶</button>
        <button className="sum-close" aria-label="강점 보기 닫기" onClick={() => { setSummary(null); setSummaryPage(0); }}>닫기 ✕</button>
      </div>
      <div className="sum-tabs">
        {TABS.map((t, i) => (
          <button key={t} className={i === page ? "on" : ""} onClick={() => onPage(i)}>{t}</button>
        ))}
      </div>
      <div className="sum-body">
        {page === 0 && <InfoPage c={creature} url={url} />}
        {page === 1 && <StatsPage c={creature} />}
        {page === 2 && <MovesPage c={creature} />}
      </div>
    </div>
  );
}
