import { useMemo, useState } from "react";
import { type Pick, type WorldMap, MAP_H, MAP_W, REGIONS, buildWorldMap, cellLit, pickAtCell, plazaCell, roadLines, townCell } from "@kant/shared";
import { useUi } from "./ui";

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

/** 위 화면: 세계 지도(얇은 길, 마을 네모) + 고른 지역만 밝게 + 현재 위치 점. */
export function WorldMapView({ focus }: { focus: WorldFocus }) {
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
