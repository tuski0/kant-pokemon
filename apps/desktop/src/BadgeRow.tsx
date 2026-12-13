import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/** 뱃지 id → 화면 이름. 지금 구현된 뱃지만 있다. */
export const BADGE_NAMES: Record<string, string> = { boulder: "회색배지", zephyr: "제퍼배지", plain: "플레인배지" };
/** 1~5세대 전체 뱃지 칸 수(앞으로 늘어날 자리 포함) */
export const BADGE_SLOTS = 5;

export const badgeName = (id: string): string => BADGE_NAMES[id] ?? id;

/** 예: "뱃지: 회색배지 (1/5)", 없으면 "뱃지: 없음 (0/5)" */
export function badgeLine(ids: string[]): string {
  return `뱃지: ${ids.length === 0 ? "없음" : ids.map(badgeName).join(", ")} (${ids.length}/${BADGE_SLOTS})`;
}

/** 설정 화면의 안내 글. 열릴 때 서버에서 읽는다. */
export function BadgeRow() {
  const [badges, setBadges] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    invoke<{ badges: string[] }>("trainers_get")
      .then((r) => live && setBadges(r.badges ?? []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return <span>{badges ? badgeLine(badges) : "뱃지: 확인 중..."}</span>;
}
