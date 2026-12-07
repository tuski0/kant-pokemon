// 낚시 흐름(순수 로직): 던짐(자동) → 기다림(1~3초) → 입질(약 2.2초 안에 끌어올리기 키).
// 던짐 문구는 키 없이 넘어가고, 끌어올리기 키는 keymap 의 isReelKey(방향키 방식 A 키, WASD 방식 낚시 키 한 번 더).
// 입질 전에 끌어올리면 "너무 빨랐다"로 끝난다. 타이머는 주입할 수 있어 테스트에서 시간을 직접 돌린다.
export const FISH_CAST_MS = 1200;
export const FISH_WAIT_MIN_MS = 1000;
export const FISH_WAIT_RANGE_MS = 2000;
export const FISH_BITE_WINDOW_MS = 2200;

export type FishPhase = "cast" | "wait" | "bite";
export type FishEnd = "early" | "missed" | "hit";

export type FishHooks = {
  onPhase: (p: FishPhase) => void;
  onEnd: (r: FishEnd) => void;
  random?: () => number;
  setT?: (f: () => void, ms: number) => unknown;
  clearT?: (t: unknown) => void;
};

export type FishingRun = {
  /** 끌어올리기 키. 던지는 중에는 무시, 기다리는 중이면 너무 빠름, 입질 중이면 성공. */
  reel: () => void;
  cancel: () => void;
  phase: () => FishPhase | "done";
};

export function startFishing(h: FishHooks): FishingRun {
  const setT = h.setT ?? ((f, ms) => window.setTimeout(f, ms));
  const clearT = h.clearT ?? ((t) => window.clearTimeout(t as number));
  const random = h.random ?? Math.random;
  let phase: FishPhase | "done" = "cast";
  let timer: unknown = null;
  const end = (r: FishEnd) => {
    if (phase === "done") return;
    phase = "done";
    if (timer !== null) clearT(timer);
    timer = null;
    h.onEnd(r);
  };
  h.onPhase("cast");
  timer = setT(() => {
    phase = "wait";
    h.onPhase("wait");
    timer = setT(() => {
      phase = "bite";
      h.onPhase("bite");
      timer = setT(() => end("missed"), FISH_BITE_WINDOW_MS);
    }, FISH_WAIT_MIN_MS + random() * FISH_WAIT_RANGE_MS);
  }, FISH_CAST_MS);
  return {
    reel: () => {
      if (phase === "wait") end("early");
      else if (phase === "bite") end("hit");
    },
    cancel: () => {
      if (phase === "done") return;
      phase = "done";
      if (timer !== null) clearT(timer);
      timer = null;
    },
    phase: () => phase,
  };
}
