import { advance, type Dir, type WalkState } from "@kant/field";

/** 한 프레임에 도착한 칸부터 처리한다. 남은 시간은 다음 프레임에 넘겨 계단·매트·시야를 건너뛰지 않는다. */
export function advanceInterior(st: WalkState, collision: string[], dir: Dir | null, last: number, now: number) {
  const elapsed = Math.max(0, Math.min(now - last, 100));
  const dt = st.move ? Math.min(elapsed, st.move.duration - st.move.elapsed) : elapsed;
  const next = advance(st, { collision }, { dir, run: false, bike: false }, dt);
  return { next, last: now - (elapsed - dt) };
}
