import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FLOAT_LEVELS } from "./floatScale";

/** 설정 화면: 플로팅 포켓몬(내 대표·친구) 크기 고르기. 이 기기에만 저장된다. */
export function FloatScaleRow() {
  const [percent, setPercent] = useState<number>(100);
  useEffect(() => {
    invoke<number>("get_float_scale").then(setPercent).catch(() => {});
  }, []);
  const choose = (p: number) => {
    setPercent(p);
    invoke("set_float_scale", { percent: p }).catch(() => {});
  };
  return (
    <p className="row">
      플로팅 크기:{" "}
      {FLOAT_LEVELS.map((p) => (
        <span key={p}>
          <button className={percent === p ? "btn small on" : "btn small"} onClick={() => choose(p)} aria-pressed={percent === p}>
            {p}%
          </button>{" "}
        </span>
      ))}
    </p>
  );
}
