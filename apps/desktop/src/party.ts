/** 파티 화면의 순수 로직: 패널 이동, 메뉴 항목, 오류 문구. */

export const PARTY_COLS = 2;
export const PARTY_SLOTS = 6;
export const SUMMARY_PAGES = 3;

export type Dir = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

/** 2열×3줄 패널에서 방향키로 옮긴 번호. 가장자리에서는 멈춘다. */
export function movePanel(index: number, dir: Dir): number {
  const col = index % PARTY_COLS;
  const row = Math.floor(index / PARTY_COLS);
  const rows = PARTY_SLOTS / PARTY_COLS;
  switch (dir) {
    case "ArrowLeft":
      return row * PARTY_COLS + Math.max(0, col - 1);
    case "ArrowRight":
      return row * PARTY_COLS + Math.min(PARTY_COLS - 1, col + 1);
    case "ArrowUp":
      return Math.max(0, row - 1) * PARTY_COLS + col;
    case "ArrowDown":
      return Math.min(rows - 1, row + 1) * PARTY_COLS + col;
  }
}

export type PanelAction = "summary" | "moves" | "evolve" | "swap" | "leader" | "close";

/** 패널 메뉴 항목. 1번(대표)이면 "대표로"를 숨긴다. */
export function menuItems(index: number, canEvolve = false): { action: PanelAction; label: string }[] {
  return [
    { action: "summary", label: "강점 보기" },
    { action: "moves", label: "기술 관리" },
    ...(canEvolve ? [{ action: "evolve" as const, label: "진화" }] : []),
    { action: "swap", label: "순서 바꾸기" },
    ...(index > 0 ? [{ action: "leader" as const, label: "대표로" }] : []),
    { action: "close", label: "그만두기" },
  ];
}

export type PartyMode = "panels" | "menu" | "swap" | "summary" | "moves" | "evopick" | "evolve";

/** x/Esc/Backspace 한 번의 결과. 강점 보기는 닫기만 하고, 패널 상태에서 한 번 더 누르면 홈. */
export function backStep(mode: PartyMode): { mode: PartyMode; closeSummary: boolean; goHome: boolean } {
  if (mode === "panels") return { mode, closeSummary: false, goHome: true };
  return { mode: "panels", closeSummary: mode === "summary", goHome: false };
}

export function wrapPage(page: number, delta: number): number {
  return (page + delta + SUMMARY_PAGES) % SUMMARY_PAGES;
}

const ERROR_TEXT: Record<string, string> = {
  party_min: "파티에 한 마리는 남아야 합니다",
  storage_full: "박스가 가득 찼습니다",
  creature_not_found: "포켓몬을 찾을 수 없습니다",
  invalid_slot: "그 자리로는 옮길 수 없습니다",
  invalid_request: "그 자리로는 옮길 수 없습니다",
  network: "서버에 연결할 수 없습니다",
  not_ready: "아직 진화할 수 없습니다",
  trade_active: "교환 중에는 옮길 수 없습니다",
  duel_active: "대전 중에는 옮길 수 없습니다",
};

export function partyErrorText(code: unknown): string {
  return ERROR_TEXT[String(code)] ?? "처리하지 못했습니다";
}
