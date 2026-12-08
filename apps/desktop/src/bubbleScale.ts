// 말풍선 크기 배율(설정 "말풍선 크기"). 값은 Rust 가 저장하고(bubble-scale.json), 바뀌면 이벤트로 알린다.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** 50~150%, 10% 단위. */
export const BUBBLE_LEVELS = [50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150] as const;

/** 말풍선 안 글자·여백·테두리를 같은 비율로 키우거나 줄인다. */
export function watchBubbleScale(target: HTMLElement): void {
  const apply = (percent: number) => target.style.setProperty("zoom", String(percent / 100));
  invoke<number>("get_bubble_scale").then(apply).catch(() => {});
  listen<number>("bubble-scale-changed", (e) => apply(e.payload)).catch(() => {});
}
