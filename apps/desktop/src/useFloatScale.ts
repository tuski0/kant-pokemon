import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FLOAT_LEVELS } from "./floatScale";

/** 설정 화면: 플로팅 포켓몬(내 대표·친구) 크기 고르기. 이 기기에만 저장된다. */
export function useFloatScale() {
  const [percent, setPercent] = useState<number>(100);
  useEffect(() => {
    invoke<number>("get_float_scale").then(setPercent).catch(() => {});
  }, []);
  const choose = (p: number) => {
    setPercent(p);
    invoke("set_float_scale", { percent: p }).catch(() => {});
  };
  /** ◀▶ 는 끝에서 멈추고, z·클릭(wrap)은 끝에서 처음으로 돌아간다. */
  const step = (dir: -1 | 1, wrap: boolean) => {
    const n = FLOAT_LEVELS.length;
    const i = FLOAT_LEVELS.indexOf(percent as (typeof FLOAT_LEVELS)[number]);
    const from = i < 0 ? FLOAT_LEVELS.indexOf(100) : i;
    const next = wrap ? (from + dir + n) % n : Math.min(n - 1, Math.max(0, from + dir));
    if (next !== i) choose(FLOAT_LEVELS[next]!);
  };
  return { percent, choose, step };
}
