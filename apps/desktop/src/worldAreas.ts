/** world.json 의 지도 영역으로 위치 → 구간 이름을 구하는 순수 함수들(타운맵 위치 점·지역 이름판). indoor: 동굴·지하층 같은 안쪽 지도. */
export type AreaMap = { id: string; name?: string; region?: string; section: string; indoor?: boolean; weather?: "snow" | "rain-cycle" | "fog"; x: number; y: number; w: number; h: number };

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

/** 충돌 표시(F2) 머리줄 글자: 지도 id 와 그 지도 안의 칸 좌표, 월드 좌표, 높이. 문제 위치를 알려 줄 때 쓴다. */
export function cellDebugText(maps: AreaMap[], x: number, y: number, height: number): string {
  const m = areaMapAt(maps, x, y);
  const local = m ? `${m.id} (${x - m.x},${y - m.y})` : "지도 밖";
  return `${local} · 월드 (${x},${y}) · 높이 ${height}`;
}
