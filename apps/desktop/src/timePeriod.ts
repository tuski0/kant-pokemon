import { useEffect, useState } from "react";
import { GAME_DAY_MS, TIME_PATH, timePeriodAt, type TimePeriod, type TimeResponse } from "@kant/shared";

/** 시간대 표시(홈 위쪽 줄)용 이름. */
export const PERIOD_LABEL: Record<TimePeriod, { icon: string; name: string }> = {
  morning: { icon: "☀", name: "아침" },
  day: { icon: "☀", name: "낮" },
  night: { icon: "☾", name: "밤" },
};

/** 서버에 시간대를 다시 묻는 간격(ms). 입력·걸음마다가 아니라 15초에 한 번이다(하루가 24분이라 시간대가 몇 분마다 바뀐다). */
export const TIME_POLL_MS = 15_000;

/**
 * 필드 색 덧씌움: 아침 주황빛 약 18%, 낮은 없음, 밤 푸른 어둠 약 45%. 건물 안은 FieldView 에 안 뜨고,
 * 동굴·지하층 같은 안쪽 지도(indoor)는 색이 없다.
 */
export function tintFor(period: TimePeriod, indoor: boolean): { color: string; opacity: number } {
  if (indoor || period === "day") return { color: "transparent", opacity: 0 };
  return period === "morning" ? { color: "#ff9a3c", opacity: 0.18 } : { color: "#0a1450", opacity: 0.45 };
}

/** 게임 시각 "HH:MM"(게임 1분 = 실제 1초, 하루 24분). */
export function formatGameClock(ms: number): string {
  const min = Math.floor((((ms % GAME_DAY_MS) + GAME_DAY_MS) % GAME_DAY_MS) / 1000);
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/**
 * 서버 시간대와 게임 시계. 서버에서 받은 시각(serverMs)으로 내 시계와의 차이만 기억해 두고, 그 뒤로는 앱이 1초마다 게임 시각을 계산한다
 * (서버에는 15초마다 한 번만 묻는다). 서버가 알려 준 시간대와 계산이 안 맞으면(옛 서버) 시계는 숨기고 서버 값만 쓴다. 못 받으면 낮.
 */
export function useGameClock(url: string): { period: TimePeriod; clock: string | null } {
  const [st, setSt] = useState<{ offset: number | null; period: TimePeriod }>({ offset: null, period: "day" });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!url) return;
    let alive = true;
    const load = () => {
      fetch(`${url}${TIME_PATH}`)
        .then((r) => (r.ok ? (r.json() as Promise<TimeResponse>) : null))
        .then((b) => {
          if (!alive || !b || (b.period !== "morning" && b.period !== "day" && b.period !== "night")) return;
          const ok = typeof b.serverMs === "number" && timePeriodAt(b.serverMs) === b.period;
          setSt({ offset: ok ? b.serverMs - Date.now() : null, period: b.period });
        })
        .catch(() => {});
    };
    load();
    const t = setInterval(load, TIME_POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [url]);
  const has = st.offset !== null;
  useEffect(() => {
    if (!has) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [has]);
  if (st.offset === null) return { period: st.period, clock: null };
  const ms = now + st.offset;
  return { period: timePeriodAt(ms), clock: formatGameClock(ms) };
}
