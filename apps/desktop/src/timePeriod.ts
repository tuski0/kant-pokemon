import { useEffect, useState } from "react";
import { TIME_PATH, type TimePeriod, type TimeResponse } from "@kant/shared";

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

/** 서버 시간대를 받아 둔다(시작할 때와 15초마다). 못 받거나 옛 서버(/time 없음)면 낮으로 둔다. */
export function useTimePeriod(url: string): TimePeriod {
  const [period, setPeriod] = useState<TimePeriod>("day");
  useEffect(() => {
    if (!url) return;
    let alive = true;
    const load = () => {
      fetch(`${url}${TIME_PATH}`)
        .then((r) => (r.ok ? (r.json() as Promise<TimeResponse>) : null))
        .then((b) => {
          if (alive && b && (b.period === "morning" || b.period === "day" || b.period === "night")) setPeriod(b.period);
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
  return period;
}
