import { useMemo, useState } from "react";
import { type Pick, type WorldMap, MAP_H, MAP_W, REGIONS, buildWorldMap, cellLit, pickAtCell, plazaCell, roadLines, townCell } from "@kant/shared";
import { useUi } from "./ui";
import { useServerUrl } from "./hooks";
import { useFieldLoc } from "./fieldLoc";
import { areaMapAt, areaNameAt, landmarks, landmarksIn, miniPos, miniPosIn, regionAt } from "./worldAreas";
import { type TownMapData, nodeCenter, nodeForArea, townMapOf } from "./townmap";

export const CELL = 6;

/** 위 화면 세계 지도에서 강조할 것. */
export type WorldFocus = {
  /** 지금 있는 칸(트레이너 점). null 이면 표시 안 함. */
  position: { x: number; y: number } | null;
  /** 고른 것(광장 또는 지역). 그 칸만 밝게, 나머지는 어둡게. null 이면 어둡게 하지 않음. */
  pick: Pick | null;
  /** 지도를 눌렀을 때 그 칸이 속한 고르기. */
  onPick?: (pick: Pick) => void;
  /** 고르기 이름(마우스를 올렸을 때 머리띠에 보인다). */
  nameOf?: (pick: Pick) => string;
  /** 고른 지역이 아직 열리지 않았으면 true(축소 지도를 보여 주지 않는다). */
  locked?: boolean;
  /** 도식 타운맵(원작 포켓기어 지도 스타일)에서 커서가 놓인 장소 id. 도식 지도가 없는 지역이면 null. */
  node?: string | null;
  /** 도식 지도의 장소를 눌렀을 때. */
  onNode?: (id: string) => void;
};

/** 차분한 지형색. 길·마을·광장 칸은 바탕 땅 색으로 두고 선과 네모를 위에 그린다. */
const GROUND = "#88c868";
const COLORS: Record<string, string> = {
  "~": "#5088d0", ".": GROUND, q: "#c8d888", f: "#5aa65a", "*": "#eef3f8", s: "#f0e0a0", "=": GROUND,
  g: "#74b862", D: "#4f9a58", r: "#5aa8e8", B: "#5aa8e8", F: "#d8f0ff", "^": "#b89860", C: "#8a7a68",
  T: GROUND, Y: GROUND, P: GROUND, K: GROUND, w: "#5088d0", i: GROUND,
  N: "#5aa65a", J: "#4f9a58", R: "#c0b8a8", V: "#c8683a", A: "#a0a0a4", U: "#e6cc80", S: "#dde9f0",
  E: "#a8e0f0", M: "#b8b8c4", L: "#6ab0e8", Q: "#e8d060",
};

type Rect = { x: number; y: number; w: number; h: number; f: string };

/** 칸 문자 배열을 그릴 사각형 목록으로 바꾼다(잔무늬 없음). 순수 함수. */
export function mapRects(map: WorldMap, px = CELL): Rect[] {
  const out: Rect[] = [];
  map.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      out.push({ x: x * px, y: y * px, w: px, h: px, f: COLORS[row[x]!] ?? COLORS["~"]! });
    }
  });
  return out;
}

/**
 * 필드(걷는 세계)의 축소 지도. 고른 곳(광장 또는 지역) 한 장만 보이고, 내 위치 점은 내가 그 지역 안에 있을 때만 겹쳐 그린다.
 * 서버 파일에 지역별 지도(minis)가 없으면(옛 서버) 월드 전체 한 장을 그린다.
 */
function FieldMini({ pick, locked }: { pick: Pick | null; locked: boolean }) {
  const url = useServerUrl();
  const loc = useFieldLoc();
  if (!loc) return <div className="wm-mini-empty">필드 지도를 불러오는 중…</div>;
  const layout = pick && loc.minis ? loc.minis[pick] : undefined;
  if (pick && loc.minis && (locked || !layout)) return <div className="wm-mini-empty">아직 열리지 않았습니다.</div>;
  // 옛 서버(지역 지도 없음)면 전체 한 장을 그린다.
  const src = layout && pick ? `${url}/field/world-mini-${pick}.png` : `${url}/field/world-mini.png`;
  const dot = layout ? miniPosIn(loc.x, loc.y, layout) : miniPos(loc.x, loc.y, loc.w, loc.h);
  const labels = layout ? landmarksIn(loc.maps, layout) : landmarks(loc.maps, loc.w, loc.h);
  return (
    <div className="wm-mini">
      <div className="wm-mini-box" style={{ aspectRatio: `${layout?.w ?? loc.w} / ${layout?.h ?? loc.h}` }}>
        <img src={src} alt="필드 지도" draggable={false} />
        {labels.map((l) => (
          <span key={l.name} className="wm-mini-label" style={{ left: `${l.left}%`, top: `${l.top}%` }}>{l.name}</span>
        ))}
        {dot && <i className="wm-mini-dot" style={{ left: `${dot.left}%`, top: `${dot.top}%` }} />}
      </div>
    </div>
  );
}


/** 원작 포켓기어 지도 스타일의 도식 지도: 도트 그림 위에 선택 커서(깜박임)와 내 위치(머리 아이콘)를 겹친다. 이름은 글자로 적지 않고 위 띠에 보인다. */
function TownSchematic({ data, selected, onSelect }: { data: TownMapData; selected: string | null; onSelect?: (id: string) => void }) {
  const loc = useFieldLoc();
  const here = loc ? nodeForArea(data, areaMapAt(loc.maps, loc.x, loc.y)?.id) : null;
  const sel = data.nodes.find((n) => n.id === selected) ?? null;
  const hc = here ? nodeCenter(here) : null;
  return (
    <div className="wm-mini">
      <div className="wm-mini-box wm-sch" style={{ aspectRatio: `${data.w} / ${data.h}` }}>
        <img src={data.png} alt="도식 지도" draggable={false} />
        <svg className="wm-sch-svg" viewBox={`0 0 ${data.w} ${data.h}`} shapeRendering="crispEdges" role="img" aria-label="타운맵">
          {data.nodes.map((n) => (
            <rect key={n.id} x={n.x - 2} y={n.y - 2} width={n.w + 4} height={n.h + 4} fill="transparent" style={{ cursor: "pointer" }} onClick={() => onSelect?.(n.id)} />
          ))}
          {sel && (
            <g className="wm-here" pointerEvents="none">
              <rect x={sel.x - 4} y={sel.y - 4} width={sel.w + 8} height={sel.h + 8} fill="none" stroke="#ffffff" strokeWidth="1" />
              <rect x={sel.x - 3} y={sel.y - 3} width={sel.w + 6} height={sel.h + 6} fill="none" stroke="#ec4040" strokeWidth="2" />
            </g>
          )}
          {hc && (
            <g className="wm-here" transform={`translate(${Math.round(hc.x) - 5} ${Math.round(hc.y) - 5})`} pointerEvents="none">
              <rect width="11" height="11" fill="#ffffff" />
              <rect x="1" y="1" width="9" height="9" fill="#484850" />
              <rect x="2" y="2" width="7" height="7" fill="#f8c8a0" />
              <rect x="2" y="2" width="7" height="3" fill="#dc3c3c" />
              <rect x="1" y="4" width="9" height="1" fill="#303030" />
              <rect x="3" y="6" width="1" height="1" fill="#303030" />
              <rect x="7" y="6" width="1" height="1" fill="#303030" />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}

/** 위 화면: 기본은 필드 축소 지도와 깜빡이는 내 위치. 밴드의 버튼으로 지역 지도(얇은 길, 마을 네모, 고른 지역만 밝게)로 바꾼다. */
export function WorldMapView({ focus }: { focus: WorldFocus }) {
  const [view, setView] = useState<"field" | "region">("field");
  const loc = useFieldLoc();
  const area = loc ? areaNameAt(loc.maps, loc.x, loc.y) : null;
  const mineRegion = loc ? regionAt(loc.maps, loc.x, loc.y) : null;
  // 내가 보고 있는 지역 지도 안에 있을 때만 "지금 여기"를 적는다(옛 서버 파일은 지역을 몰라 항상 적는다).
  const here = !focus.pick || !loc?.minis || mineRegion === focus.pick;
  const title = !here && focus.pick && focus.nameOf ? focus.nameOf(focus.pick) : null;
  const schem = focus.pick && !focus.locked ? townMapOf(focus.pick) : null;
  if (view === "field" && schem) {
    const node = schem.nodes.find((n) => n.id === focus.node) ?? null;
    const hereNode = loc ? nodeForArea(schem, areaMapAt(loc.maps, loc.x, loc.y)?.id) : null;
    return (
      <div className="worldmap">
        <div className="wm-band">
          <span>타운맵</span>
          <span className="wm-now">
            {node?.name ?? ""}
            {node && hereNode?.id === node.id && (
              <>
                {" "}
                <i className="wm-dot" /> 지금 여기
              </>
            )}
            <button className="wm-toggle" onClick={() => setView("region")}>지역</button>
          </span>
        </div>
        <TownSchematic data={schem} selected={focus.node ?? null} onSelect={focus.onNode} />
      </div>
    );
  }
  if (view === "field")
    return (
      <div className="worldmap">
        <div className="wm-band">
          <span>타운맵</span>
          <span className="wm-now">
            {title ?? (
              <>
                <i className="wm-dot" /> 지금 여기{area ? ` · ${area}` : ""}
              </>
            )}
            <button className="wm-toggle" onClick={() => setView("region")}>지역</button>
          </span>
        </div>
        <FieldMini pick={focus.pick} locked={!!focus.locked} />
      </div>
    );
  return <RegionMapView focus={focus} onField={() => setView("field")} />;
}

function RegionMapView({ focus, onField }: { focus: WorldFocus; onField: () => void }) {
  const { townName } = useUi();
  const map = useMemo(() => buildWorldMap(), []);
  const rects = useMemo(() => mapRects(map), [map]);
  const roads = useMemo(() => roadLines(), []);
  const towns = useMemo(() => REGIONS.map((r) => townCell(r.id)), []);
  const plaza = useMemo(() => plazaCell(), []);
  const pos = focus.position;
  const [hover, setHover] = useState<Pick | null>(null);
  const pick = focus.pick;
  const dims = useMemo(() => {
    if (!pick) return [];
    // 어두운 칸을 행마다 이어 붙여 사각형 수를 줄인다.
    const out: { x: number; y: number; w: number }[] = [];
    for (let y = 0; y < MAP_H; y++) {
      let x = 0;
      while (x < MAP_W) {
        if (cellLit(map, pick, x, y)) { x++; continue; }
        const x0 = x;
        while (x < MAP_W && !cellLit(map, pick, x, y)) x++;
        out.push({ x: x0, y, w: x - x0 });
      }
    }
    return out;
  }, [map, pick]);
  const c = (v: number) => v * CELL + CELL / 2;
  // 화면 좌표 → 칸. preserveAspectRatio 여백과 무관하게 getScreenCTM 으로 변환한다.
  const cellAt = (e: React.MouseEvent<SVGSVGElement>): { x: number; y: number } | null => {
    const svg = e.currentTarget;
    const m = svg.getScreenCTM();
    if (!m) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const q = pt.matrixTransform(m.inverse());
    const x = Math.floor(q.x / CELL);
    const y = Math.floor(q.y / CELL);
    return x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? null : { x, y };
  };
  return (
    <div className="worldmap">
      <div className="wm-band">
        <span>타운맵</span>
        <span className="wm-now">
          {hover && focus.nameOf ? (
            focus.nameOf(hover)
          ) : (
            <>
              <i className="wm-dot" /> 지금 여기{townName ? ` · ${townName}` : ""}
            </>
          )}
          <button className="wm-toggle" onClick={onField}>필드</button>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${MAP_W * CELL} ${MAP_H * CELL}`}
        shapeRendering="crispEdges"
        role="img"
        aria-label="세계 지도"
        onClick={(e) => {
          const cell = cellAt(e);
          const hit = cell ? pickAtCell(map, cell.x, cell.y) : null;
          if (hit) focus.onPick?.(hit);
        }}
        onMouseMove={(e) => {
          const cell = cellAt(e);
          setHover(cell ? pickAtCell(map, cell.x, cell.y) : null);
        }}
        onMouseLeave={() => setHover(null)}
      >
        {rects.map((r, i) => (
          <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.f} />
        ))}
        {roads.map((l) => (
          <line key={l.region} x1={c(l.from.x)} y1={c(l.from.y)} x2={c(l.to.x)} y2={c(l.to.y)} stroke="#f8f0d0" strokeWidth={CELL} />
        ))}
        {towns.map((t, i) => (
          <rect key={i} x={t.x * CELL - 1} y={t.y * CELL - 1} width={CELL + 2} height={CELL + 2} fill="#e04838" stroke="#26324a" strokeWidth="1" />
        ))}
        <rect x={plaza.x * CELL - 3} y={plaza.y * CELL - 3} width={CELL + 6} height={CELL + 6} fill="#ffd040" stroke="#26324a" strokeWidth="1" />
        <rect x={(plaza.x - 2) * CELL} y={plaza.y * CELL} width={CELL - 1} height={CELL - 1} fill="#9a6ad8" stroke="#26324a" strokeWidth="1" />
        {dims.map((d, i) => (
          <rect key={i} x={d.x * CELL} y={d.y * CELL} width={d.w * CELL} height={CELL} fill="#0c1424" opacity="0.62" pointerEvents="none" />
        ))}
        {pos && <circle className="wm-here" cx={c(pos.x)} cy={c(pos.y)} r="3" fill="#ffe800" stroke="#26324a" strokeWidth="1" />}
      </svg>
    </div>
  );
}
