import { type CSSProperties, useState } from "react";
import { useServerUrl } from "./hooks";
import { aLabel, useControls } from "./keymap";
import { type Side, type ViewBuilding, type ViewExit, exitLabel, faceDeg, tagAnchor } from "./townView";

/** 위 화면 타운맵에서 보여 줄 것: 구간 한 장 그림, 내 위치 점, 이웃 구간으로 가는 출구 이름표. */
export type WorldFocus = {
  /** 보고 있는 구간(지도 파일 id). 그림은 서버의 map-<id>.png */
  mapId: string;
  /** 위 띠에 적는 구간 이름 */
  title: string;
  /** 구간 크기(칸) */
  w: number;
  h: number;
  /** 내 위치 점(구간 안 칸 좌표). 넘겨 보는 중이거나 지도 밖이면 null */
  dot: { x: number; y: number } | null;
  /** 위 띠에 덧붙일 말(예: "지금 여기", "지금 여기 · 동굴 안"). 점이 없으면 null */
  here: string | null;
  /** 내가 바라보는 방향(점이 있을 때만 그린다) */
  facing?: Side | null;
  /** 건물 이름표(센터·상점·체육관 등) */
  buildings?: ViewBuilding[];
  /** 지역 전체 보기(있으면 구간 한 장 대신 이것을 그린다). 좌표는 월드 칸. */
  region?: {
    /** 배경 그림(서버 region-<region>.png)과 그 크기(px) */
    region: string;
    w: number;
    h: number;
    /** 그림 위에 놓인 구간(그림 픽셀 좌표) */
    maps: { id: string; name: string; x: number; y: number; w: number; h: number }[];
    /** 그림에 못 놓은 구간(가장자리 목록) */
    unplaced: { id: string; name: string }[];
    /** 고른 구간 id */
    selected: string;
    /** 내 위치 점(그림 픽셀 좌표). 지금 구간이 그림 위에 있을 때만 */
    dot: { x: number; y: number } | null;
    onSelect?: (id: string) => void;
  };
  exits: ViewExit[];
  /** 고른 출구(깜박이며 강조). 출구가 아닌 것(지금 위치로·공중날기)을 골랐으면 null */
  selected: number | null;
  /** 이름표·표시를 눌렀을 때 */
  onSelect?: (i: number) => void;
};

const pct = (v: number, total: number) => `${(v / total) * 100}%`;

/** 지역 전체: 원작 지역 지도 그림 배경 + 구간 사각형(고른 것만 이름 크게, 나머지는 마우스를 올리면) + 내 위치 점. 그림을 못 받으면 한 줄 안내. */
function RegionView({ rg, url }: { rg: NonNullable<WorldFocus["region"]>; url: string | null }) {
  const src = url ? `${url}/field/region-${rg.region}.png` : null;
  const [failed, setFailed] = useState<string | null>(null);
  if (src && failed === src) return <div className="wm-mini-empty">지역 지도를 불러오지 못했습니다. 서버 갱신 전일 수 있습니다.</div>;
  return (
    <div className="wm-rg-wrap">
      <div className="wm-mini-box wm-art" style={{ "--r": rg.w / rg.h } as CSSProperties}>
        {src && <img src={src} alt="" draggable={false} onError={() => setFailed(src)} />}
        {rg.maps.map((m) => (
          <div
            key={m.id}
            className={m.id === rg.selected ? "wm-rg sel" : "wm-rg"}
            style={{ left: pct(m.x, rg.w), top: pct(m.y, rg.h), width: pct(m.w, rg.w), height: pct(m.h, rg.h) }}
            onClick={() => rg.onSelect?.(m.id)}
          >
            <span className="wm-rg-name">{m.name}</span>
          </div>
        ))}
        {rg.dot && <i className="wm-mini-dot" style={{ left: pct(rg.dot.x, rg.w), top: pct(rg.dot.y, rg.h) }} />}
      </div>
      {rg.unplaced.length > 0 && (
        <div className="wm-rg-list">
          {rg.unplaced.map((u) => (
            <span key={u.id} className={u.id === rg.selected ? "wm-rg-chip sel" : "wm-rg-chip"} onClick={() => rg.onSelect?.(u.id)}>
              {u.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
const TX = { start: "0%", center: "-50%", end: "-100%" } as const;

/** 위 화면: 지금 보는 구간의 실제 필드 그림(서버가 구워 둔 map-<id>.png)을 화면에 맞게 줄여 보이고, 출구마다 방향 이름표를 단다. */
export function WorldMapView({ focus }: { focus: WorldFocus }) {
  useControls();
  const url = useServerUrl();
  // 서버 주소는 처음 그릴 때 아직 비어 있다(앱에 묻는 중). 그때 그림을 그리면 앱 안의 없는 주소를 불러 실패하고,
  // 그 실패가 이 구간에 남아 다른 구간에 갔다 와야 보이던 문제가 있었다 — 주소를 받은 뒤에만 그리고, 실패는 그림 주소별로 기억한다.
  const src = url ? `${url}/field/map-${focus.mapId}.png` : null;
  const [failed, setFailed] = useState<string | null>(null);
  const { w, h } = focus;
  const rg = focus.region;
  return (
    <div className="worldmap">
      <div className="wm-band">
        <span>타운맵</span>
        <span className="wm-now">
          {focus.title}
          {focus.here && (
            <>
              {" "}
              <i className="wm-dot" /> {focus.here}
            </>
          )}
        </span>
      </div>
      <div className="wm-mini">
        {rg ? (
          <RegionView rg={rg} url={url} />
        ) : (
          <>
        {src && failed === src ? (
          <div className="wm-mini-empty">지도 그림을 불러오지 못했습니다. 서버 갱신 전일 수 있습니다.</div>
        ) : (
          <div className="wm-mini-box" style={{ "--r": w / h } as CSSProperties}>
            {src && <img src={src} alt={focus.title} draggable={false} onError={() => setFailed(src)} />}
            {focus.exits.map((e, i) =>
              e.spots.map((s, k) => (
                <i
                  key={`${i}-${k}`}
                  className={i === focus.selected ? "wm-spot sel" : "wm-spot"}
                  style={{ left: pct(s.x, w), top: pct(s.y, h), width: pct(s.w, w), height: pct(s.h, h) }}
                  onClick={() => focus.onSelect?.(i)}
                />
              )),
            )}
            {focus.exits.map((e, i) => {
              const lp = ((e.anchor.x + e.anchor.w / 2) / w) * 100;
              const tp = ((e.anchor.y + e.anchor.h / 2) / h) * 100;
              const a = tagAnchor(e.side, lp, tp);
              // 가장자리 쪽 이름표는 그림 안쪽으로 붙이고, 가장자리를 따르는 방향은 자리에 맞춰 놓는다.
              const left = e.side === "left" ? "0%" : e.side === "right" ? "100%" : `${lp}%`;
              const top = e.side === "up" ? "0%" : e.side === "down" ? "100%" : `${tp}%`;
              return (
                <span
                  key={`t${i}`}
                  className={i === focus.selected ? "wm-tag sel" : e.cross ? "wm-tag far" : "wm-tag"}
                  style={{ left, top, transform: `translate(${TX[a.x]}, ${TX[a.y]})` }}
                  onClick={() => !e.cross && focus.onSelect?.(i)}
                >
                  {exitLabel(e)}
                  {i === focus.selected && !e.cross && <b className="wm-go"> {aLabel().toUpperCase()} ▶</b>}
                </span>
              );
            })}
            {(focus.buildings ?? []).map((b, i) => {
              const lp = ((b.x + 0.5) / w) * 100;
              const a = tagAnchor(null, lp, 50);
              return (
                <span key={`b${i}`} className="wm-bld" style={{ left: `${lp}%`, top: pct(b.y, h), transform: `translate(${TX[a.x]}, -100%)` }}>
                  {b.name}
                </span>
              );
            })}
            {focus.dot && (
              <i className="wm-mini-dot" style={{ left: pct(focus.dot.x + 0.5, w), top: pct(focus.dot.y + 0.5, h) }}>
                {focus.facing && <b className="wm-face" style={{ transform: `rotate(${faceDeg(focus.facing)}deg) translate(-4px, -14px)` }} />}
              </i>
            )}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}
