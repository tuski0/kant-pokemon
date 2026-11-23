// 친구 창 흔들기: 친구가 0.5초 동안 친 횟수를 받아, 그만큼(최대 MAX_SHAKES 번) 내 대표와 같은 반응을 나눠 재생한다.
// 한 묶음은 SHAKE_WINDOW_MS 안에 고르게 퍼뜨린다. 흔들림 사이가 항상 100ms 이상이라 화면 갱신은 초당 20번(50ms)을 넘지 않는다.

/** 한 묶음에서 재생하는 흔들림 최대 횟수(정신없지 않게). */
export const MAX_SHAKES = 5;
/** 한 묶음을 재생하는 시간(ms). 앱이 횟수를 보내는 간격(Rust `KEYS_INTERVAL`, 0.5초)과 같다. */
export const SHAKE_WINDOW_MS = 500;

/** 받은 횟수 n 으로 흔들림을 시작할 시각(ms, 묶음을 받은 때부터). 입력이 없으면 빈 목록. */
export function shakeDelays(n: number): number[] {
  const k = Math.min(MAX_SHAKES, Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)));
  const gap = Math.round(SHAKE_WINDOW_MS / Math.max(k, 1));
  return Array.from({ length: k }, (_, i) => i * gap);
}

/** 묶음 재생기. 새 묶음이 오면 남은 재생을 버리고 새로 시작한다(밀리지 않는다). */
export function createShaker(
  play: () => void,
  schedule: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
  cancel: (h: unknown) => void = (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
) {
  let handles: unknown[] = [];
  return (n: number) => {
    for (const h of handles) cancel(h);
    handles = [];
    for (const d of shakeDelays(n)) {
      if (d === 0) play();
      else handles.push(schedule(play, d));
    }
  };
}
