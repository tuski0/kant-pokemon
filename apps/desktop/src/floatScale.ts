// 플로팅 창(내 대표·친구 포켓몬) 크기 배율. 값은 Rust 가 저장하고(float-scale.json), 바뀌면 이벤트로 알린다.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export const FLOAT_LEVELS = [50, 75, 100, 125, 150] as const;

/** 창 안 그림·글자·칸을 같은 비율로 키우거나 줄인다(창 크기는 Rust 가 맞춘다). */
export function watchFloatScale(targets: HTMLElement[]): void {
  const apply = (percent: number) => {
    for (const el of targets) el.style.setProperty("zoom", String(percent / 100));
  };
  invoke<number>("get_float_scale").then(apply).catch(() => {});
  listen<number>("float-scale-changed", (e) => apply(e.payload)).catch(() => {});
}
