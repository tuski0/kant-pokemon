import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BUBBLE_LEVELS } from "./bubbleScale";

/** 설정 화면: 말풍선 크기 고르기(50~150%, 10% 단위). 이 기기에만 저장된다. */
export function useBubbleScale() {
  const [percent, setPercent] = useState<number>(100);
  useEffect(() => {
    invoke<number>("get_bubble_scale").then(setPercent).catch(() => {});
  }, []);
  const choose = (p: number) => {
    setPercent(p);
    invoke("set_bubble_scale", { percent: p }).catch(() => {});
  };
  /** ◀▶ 는 끝에서 멈추고, z·클릭(wrap)은 끝에서 처음으로 돌아간다. */
  const step = (dir: -1 | 1, wrap: boolean) => {
    const n = BUBBLE_LEVELS.length;
    const i = BUBBLE_LEVELS.indexOf(percent as (typeof BUBBLE_LEVELS)[number]);
    const from = i < 0 ? BUBBLE_LEVELS.indexOf(100) : i;
    const next = wrap ? (from + dir + n) % n : Math.min(n - 1, Math.max(0, from + dir));
    if (next !== i) choose(BUBBLE_LEVELS[next]!);
  };
  return { percent, choose, step };
}
