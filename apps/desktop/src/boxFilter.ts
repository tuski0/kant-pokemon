import { BOX_SIZE } from "@kant/shared";
import { cycleTab, genOf } from "./dexGen";

/** 박스 거르기 탭: 0 = 전체, 1~5 = N세대(이로치 제외), 6 = 이로치. 보기만 거르고 실제 칸 배치는 바뀌지 않는다. */
export const BOX_TAB_ALL = 0;
export const BOX_TAB_SHINY = 6;
export const BOX_TABS = [0, 1, 2, 3, 4, 5, 6];

/** 머리줄 탭 버튼용 짧은 이름: 전체 1 2 3 4 5 ★. */
export const boxTabShort = (tab: number) => (tab === BOX_TAB_ALL ? "전체" : tab === BOX_TAB_SHINY ? "★" : String(tab));

export const boxTabLabel = (tab: number) => (tab === BOX_TAB_ALL ? "전체" : tab === BOX_TAB_SHINY ? "★이로치" : `${tab}세대`);

export const cycleBoxTab = (tab: number, dir: 1 | -1) => cycleTab(tab, BOX_TABS.length, dir);

type Slotted = { id: string; speciesId: number; shiny?: boolean };

/** 탭(1~6)에 맞는 포켓몬을 박스 번호·칸 순서대로 모은다. 이로치는 이로치 탭에만 나오고 세대 탭에서는 빠진다. */
export function filterBoxCreatures<C extends Slotted>(boxes: { box: number; slots: (string | null)[] }[], byId: (id: string) => C | undefined, tab: number): C[] {
  const out: C[] = [];
  for (const b of [...boxes].sort((x, y) => x.box - y.box)) {
    for (const id of b.slots) {
      const c = id ? byId(id) : undefined;
      if (!c) continue;
      if (tab === BOX_TAB_SHINY ? !!c.shiny : !c.shiny && genOf(c.speciesId) === tab) out.push(c);
    }
  }
  return out;
}

/** 쪽 수(빈 목록도 1쪽). */
export const pageCount = (n: number) => Math.max(1, Math.ceil(n / BOX_SIZE));

/** 쪽 i(0부터)에 보일 30칸(모자라면 null 로 채운다). */
export function pageSlots<C>(list: C[], page: number): (C | null)[] {
  const start = page * BOX_SIZE;
  return Array.from({ length: BOX_SIZE }, (_, i) => list[start + i] ?? null);
}

export const wrapIndex = (i: number, count: number, delta: number) => (i + delta + count) % count;

/** 머리글: "N세대 M마리 i/n쪽". */
export const filterTitle = (tab: number, count: number, page: number, pages: number) => `${boxTabLabel(tab)} ${count}마리 ${page + 1}/${pages}쪽`;
