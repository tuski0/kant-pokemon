import { TYPE_COLOR } from "./BattleScreen";
import { useServerUrl } from "./hooks";
import type { DexView } from "./ui";

const pad = (n: number) => String(n).padStart(3, "0");
/** 키(0.1m 단위)·몸무게(0.1kg 단위)를 "0.7m"·"6.9kg" 로. */
export const fmtHeight = (dm: number) => `${(dm / 10).toFixed(1)}m`;
export const fmtWeight = (hg: number) => `${(hg / 10).toFixed(1)}kg`;

/**
 * 위 화면의 도감: 고른 포켓몬의 상세.
 * 원작처럼 못 본 종은 "???", 본 종은 그림·번호·이름·타입, 잡은 종은 분류·키·몸무게와 설명 문장까지 보인다.
 * 설명 문장은 고른 종마다 항상 보인다.
 */
export function DexTop({ view }: { view: DexView }) {
  const url = useServerUrl();
  const e = view.entry;
  const caught = e?.status === "caught";
  const seen = e?.status === "seen" || caught;
  return (
    <div className="dex-top">
      <div className="dex-count">
        <span>도감</span>
        <span>본 {view.seen} / 잡은 {view.caught}{view.shinyCaught ? ` / ★ ${view.shinyCaught}` : ""}</span>
      </div>
      {e && (
        <div className="dex-card">
          <div className="dex-art">
            {seen && url ? <img src={`${url}/sprites/${e.id}.png`} width={96} height={96} alt="" /> : <span className="dex-unknown">?</span>}
          </div>
          <dl className="dex-info">
            <dt>No.{pad(e.id)}</dt>
            <dd className="dex-name">
              {seen ? e.nameKo : "???"}
              {caught && <i className="dex-ball" title="잡았다" />}
              {e.shinyCaught && <b className="shiny-star" title="이로치로 잡았다">★</b>}
            </dd>
            <dd className="dex-types">
              {seen ? e.types?.map((t) => <span key={t.id} className="dex-type" style={{ background: TYPE_COLOR[t.id] ?? "#999" }}>{t.nameKo}</span>) : <span className="dex-q">타입 ???</span>}
            </dd>
            <dd>분류 {caught ? e.genus || "-" : "???"}</dd>
            <dd>키 {caught ? (e.heightDm ? fmtHeight(e.heightDm) : "-") : "???"} · 몸무게 {caught ? (e.weightHg ? fmtWeight(e.weightHg) : "-") : "???"}</dd>
          </dl>
        </div>
      )}
      {e && (
        <p className="dex-flavor">
          {caught ? (e.flavor || "설명이 없다.") : seen ? "아직 잡지 못해 자세한 건 모른다." : "아직 만나 본 적 없다."}
        </p>
      )}
    </div>
  );
}
