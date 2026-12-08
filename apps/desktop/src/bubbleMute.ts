// 설정 "말풍선 1시간 끄기": 끄기 상태의 문구와 남은 시간. 끝나는 시각(epoch ms)은 Rust(bubbles.rs)가 저장·판정한다.
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";

/** 끝나는 시각까지 남은 분(올림). 꺼져 있지 않으면(until 0 이하·지남) 0. */
export const remainingMinutes = (until: number, now: number): number => (until > now ? Math.ceil((until - now) / 60000) : 0);

/** 설정 줄 문구. 꺼져 있으면 "다시 켜기" 와 남은 분. */
export function muteRow(until: number, now: number): { label: string; note?: string } {
  const m = remainingMinutes(until, now);
  return m > 0 ? { label: "말풍선 다시 켜기", note: `남은 ${m}분` } : { label: "말풍선 1시간 끄기" };
}

/** 설정 화면: 끝나는 시각을 읽고, 바뀌면(트레이 메뉴·시간 끝) 따라간다. 켜져 있는 동안 남은 분은 30초마다 갱신. */
export function useBubbleMute() {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    invoke<number>("get_bubble_mute").then(setUntil).catch(() => {});
    const un = listen<number>("bubble-mute-changed", (e) => {
      setNow(Date.now());
      setUntil(e.payload);
    });
    return () => void un.then((f) => f());
  }, []);
  useEffect(() => {
    if (until <= 0) return;
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [until]);
  const toggle = () => {
    invoke<number>("toggle_bubble_mute")
      .then((u) => {
        setNow(Date.now());
        setUntil(u);
      })
      .catch(() => {});
  };
  return { ...muteRow(until, now), toggle };
}
