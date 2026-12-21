import { SHOP_ITEMS } from "@kant/shared";

/**
 * 가방 개수. 서버가 `bag`(가방 전체)을 주면 그것을 쓴다 — 상점 목록(`items`)에는 이상한사탕·열매·마스터볼처럼
 * 팔지 않는 물건이 없어서 `items` 로만 세면 필드 가방에 안 보인다. 옛 서버는 `bag` 이 없으므로 `items` 로 센다.
 */
export function bagCountsFromShop(s: { items: { id: string; stack: boolean; count: number }[]; bag?: Record<string, number> }): Record<string, number> {
  if (s.bag) return { ...s.bag };
  return Object.fromEntries(s.items.filter((i) => i.stack).map((i) => [i.id, i.count]));
}

export interface StackPocketEntry {
  id: string;
  nameKo: string;
  sprite: string;
  desc: string;
  count: number;
}

/** 쌓이는 물건 주머니(볼·회복·상태·진화·도구)의 목록: 가진 개수가 1 이상인 것만, 주머니는 SHOP_ITEMS 의 cat 으로 가른다. */
export function stackPocketEntries(pocket: string, counts: Record<string, number>): StackPocketEntry[] {
  return SHOP_ITEMS.filter((i) => i.cat === pocket && i.stack && (counts[i.id] ?? 0) > 0).map((i) => ({
    id: i.id,
    nameKo: i.nameKo,
    sprite: i.id,
    desc: i.hint,
    count: counts[i.id]!,
  }));
}
