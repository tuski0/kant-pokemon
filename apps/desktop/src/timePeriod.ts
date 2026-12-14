import { useEffect, useState } from "react";
import { GAME_DAY_MS, TIME_PATH, eventAt, timePeriodAt, type EventKind, type TimePeriod, type TimeResponse } from "@kant/shared";

/** 시간대 표시(홈 위쪽 줄)용 이름. */
export const PERIOD_LABEL: Record<TimePeriod, { icon: string; name: string }> = {
  morning: { icon: "☀", name: "아침" },
  day: { icon: "☀", name: "낮" },
  night: { icon: "☾", name: "밤" },
};

/**
 * 필드 색 덧씌움: 아침 주황빛 약 18%, 낮은 없음, 밤 푸른 어둠 약 45%. 건물 안은 FieldView 에 안 뜨고,
 * 동굴·지하층 같은 안쪽 지도(indoor)는 색이 없다.
 */
export function tintFor(period: TimePeriod, indoor: boolean): { color: string; opacity: number } {
  if (indoor || period === "day") return { color: "transparent", opacity: 0 };
  return period === "morning" ? { color: "#ff9a3c", opacity: 0.18 } : { color: "#0a1450", opacity: 0.45 };
}

/** 서버 시각과 내 컴퓨터 시계의 차이(ms). useGameClock 이 시작할 때 한 번 맞춘다. 날씨 주기(shared rainAmount)처럼 모두가 같아야 하는 곳이 쓴다. */
let serverOffsetMs = 0;
export const syncedNowMs = (): number => Date.now() + serverOffsetMs;

/**
 * 지금 열린 이벤트(크리스마스·새해, 2026-12-14). 서버 시각(KST)으로 직접 판정해 자정에 저절로 바뀌고,
 * 서버가 시험용으로 고정했을 때(eventForced)만 서버가 알려 준 값을 그대로 쓴다. 필드 그리기 루프에서 매 프레임 불러도 가볍다.
 */
let forcedEvent: { event: EventKind | null } | null = null;
export const eventNow = (): EventKind | null => (forcedEvent ? forcedEvent.event : eventAt(syncedNowMs()));

/** 게임 시각 "HH:MM"(게임 1분 = 실제 1초, 하루 24분). */
export function formatGameClock(ms: number): string {
  const min = Math.floor((((ms % GAME_DAY_MS) + GAME_DAY_MS) % GAME_DAY_MS) / 1000);
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/**
 * 게임 시계와 시간대. 하루 24분은 유닉스 시각으로만 정해져(shared `timePeriodAt`) 서버·앱이 같은 식으로 계산하므로, 앱은 서버에 계속 묻지 않고
 * 1초마다 자기 시계로 계산한다. 시작할 때 서버에 한 번만 시각을 물어 내 컴퓨터 시계와의 차이를 보정한다(못 받으면 보정 없이 내 시계).
 */
export function useGameClock(url: string): { period: TimePeriod; clock: string } {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!url) return;
    let alive = true;
    fetch(`${url}${TIME_PATH}`)
      .then((r) => (r.ok ? (r.json() as Promise<TimeResponse>) : null))
      .then((b) => {
        if (alive && b && typeof b.serverMs === "number" && Number.isFinite(b.serverMs)) {
          serverOffsetMs = b.serverMs - Date.now();
          setOffset(serverOffsetMs);
          forcedEvent = b.eventForced ? { event: b.event ?? null } : null;
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ms = now + offset;
  return { period: timePeriodAt(ms), clock: formatGameClock(ms) };
}
