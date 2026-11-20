// 자기 창(게임 창·대표 창)에서 누른 키를 센다. Windows 에서는 포커스가 이 앱 창에 있을 때
// 전역 훅에 키가 오지 않아서 화면이 대신 센다. 키 내용(key·code)은 읽지 않고 횟수만 센다.
// 입력마다 IPC 를 하지 않도록 최대 50ms 마다 한 번 묶어서 보낸다.
import { invoke } from "@tauri-apps/api/core";

export const BATCH_INTERVAL_MS = 50;
export const MAX_PER_CALL = 50;

export interface Batcher {
  /** 키 한 번. */
  add(): void;
}

/** 순수 묶음기: 첫 입력 뒤 intervalMs 가 지나면 모인 횟수를 maxPerCall 씩 잘라 send 로 보낸다. */
export function createBatcher(
  send: (n: number) => void,
  schedule: (fn: () => void, ms: number) => void = (fn, ms) => void setTimeout(fn, ms),
  intervalMs = BATCH_INTERVAL_MS,
  maxPerCall = MAX_PER_CALL,
): Batcher {
  let pending = 0;
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    while (pending > 0) {
      const n = Math.min(pending, maxPerCall);
      pending -= n;
      send(n);
    }
  };
  return {
    add() {
      pending += 1;
      if (!scheduled) {
        scheduled = true;
        schedule(flush, intervalMs);
      }
    },
  };
}

/** 이 창의 keydown 을 센다(캡처 단계, 반복 입력 제외). 한 창에서 한 번만 호출한다. */
export function installKeyCounter() {
  // 방치형 게임이라 게임 창을 보고 있는 동안의 입력은 세지 않는다(서버·Rust 가 게임 창 포커스 중에는 버린다). 화면에서 따로 세지 않는다.
  if (true as boolean) return;
  // Windows 저수준 훅은 자기 창이 앞에 있을 때 키를 받지 못해 화면에서 센다. macOS 탭은 자기 앱 키도 받으므로 켜지 않는다(중복 방지).
  if (!navigator.userAgent.includes("Windows")) return;
  const batcher = createBatcher((n) => {
    invoke("count_own_keys", { n }).catch(() => {});
  });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat) return;
      batcher.add();
    },
    true,
  );
}
