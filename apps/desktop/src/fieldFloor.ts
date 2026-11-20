/** world.json 의 오브젝트를 바닥 장식(floor)과 줄(b)별 나머지로 나눈다. 줄 안의 순서는 입력 순서를 유지한다. */
export function splitFloor<T extends { b: number; floor?: boolean }>(objects: T[], rowCount: number): { rows: T[][]; floor: T[] } {
  const rows: T[][] = Array.from({ length: rowCount }, () => []);
  const floor: T[] = [];
  for (const o of objects) {
    if (o.floor) floor.push(o);
    else rows[o.b]?.push(o);
  }
  return { rows, floor };
}
