/** world.json 의 지도 영역으로 위치 → 구간 이름을 구하는 순수 함수들(타운맵 위치 점·지역 이름판). */
export type AreaMap = { id: string; name?: string; region?: string; section: string; x: number; y: number; w: number; h: number };
/** 지역별 축소 지도(world-mini-<key>.png): 크기(칸)와 그 안에 놓인 지도들(월드 칸 (x,y,w,h) 의 지도가 축소 지도의 (dx,dy) 칸에 있다). */
export type MiniLayout = { w: number; h: number; maps: { id: string; x: number; y: number; w: number; h: number; dx: number; dy: number }[] };

/** 칸이 속한 지도(없으면 null). */
export function areaMapAt(maps: AreaMap[], x: number, y: number): AreaMap | null {
  return maps.find((m) => x >= m.x && x < m.x + m.w && y >= m.y && y < m.y + m.h) ?? null;
}

/** 표시 이름. 연결 구간용 조각(`-link` 가 든 id)은 이웃 본 지도의 이름을 쓴다. 지도 밖이면 null. */
export function areaNameAt(maps: AreaMap[], x: number, y: number): string | null {
  const m = areaMapAt(maps, x, y);
  if (!m) return null;
  if (m.id.includes("-link")) {
    const base = maps.find((b) => b.id === m.id.replace(/-link.*$/, ""));
    if (base?.name) return base.name;
  }
  return m.name || null;
}

/**
 * 이름판: 마지막으로 보인 이름(last)과 지금 이름(area)을 비교한다. 새 이름이면 show 에 그 이름을 돌려준다.
 * 지도 밖(null)이면 아무것도 바꾸지 않는다(둘레 숲을 지나도 같은 곳으로 본다).
 */
export function bannerFor(last: string | null, area: string | null): { show: string | null; last: string | null } {
  if (!area || area === last) return { show: null, last };
  return { show: area, last: area };
}

/** 월드 칸(칸 가운데) → 축소 지도 위의 백분율 위치. */
export function miniPos(x: number, y: number, w: number, h: number): { left: number; top: number } {
  return { left: ((x + 0.5) / w) * 100, top: ((y + 0.5) / h) * 100 };
}

/** 축소 지도 위에 이름을 적을 주요 지명(광장·마을)과 중심 위치. */
export function landmarks(maps: AreaMap[], w: number, h: number): { name: string; left: number; top: number }[] {
  return maps
    .filter((m) => (m.section === "none" || m.section === "town") && m.name)
    .map((m) => ({ name: m.name!, ...miniPos(m.x + (m.w - 1) / 2, m.y + (m.h - 1) / 2, w, h) }));
}

/** 칸이 속한 지도의 `region:` 값(광장은 plaza, 태초 tc, 연두 yd). 지도 밖이거나 옛 서버 파일(region 없음)이면 null. */
export function regionAt(maps: AreaMap[], x: number, y: number): string | null {
  return areaMapAt(maps, x, y)?.region ?? null;
}

/** 월드 칸(칸 가운데) → 지역 축소 지도 위의 백분율 위치. 그 지역 지도 밖의 칸이면 null. */
export function miniPosIn(x: number, y: number, r: MiniLayout): { left: number; top: number } | null {
  const m = r.maps.find((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
  if (!m) return null;
  return { left: ((m.dx + x - m.x + 0.5) / r.w) * 100, top: ((m.dy + y - m.y + 0.5) / r.h) * 100 };
}

/** 지역 축소 지도 위에 이름을 적을 그 지역의 지명(광장·마을). */
export function landmarksIn(maps: AreaMap[], r: MiniLayout): { name: string; left: number; top: number }[] {
  const out: { name: string; left: number; top: number }[] = [];
  for (const q of r.maps) {
    const m = maps.find((a) => a.id === q.id);
    if (!m?.name || (m.section !== "none" && m.section !== "town")) continue;
    out.push({ name: m.name, left: ((q.dx + q.w / 2) / r.w) * 100, top: ((q.dy + q.h / 2) / r.h) * 100 });
  }
  return out;
}

/** 충돌 표시(F2) 머리줄 글자: 지도 id 와 그 지도 안의 칸 좌표, 월드 좌표, 높이. 문제 위치를 알려 줄 때 쓴다. */
export function cellDebugText(maps: AreaMap[], x: number, y: number, height: number): string {
  const m = areaMapAt(maps, x, y);
  const local = m ? `${m.id} (${x - m.x},${y - m.y})` : "지도 밖";
  return `${local} · 월드 (${x},${y}) · 높이 ${height}`;
}
