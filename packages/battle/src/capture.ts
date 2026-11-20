// 포획 판정(원작 3~4세대 공식). 볼 배율, 잡기 쉬운 정도(captureRate), 체력, 상태이상으로 흔들림 횟수와 성공 여부를 정한다.
import type { Rng, Status } from "./engine.js";

export const BALL_MULTIPLIER: Record<string, number> = { "poke-ball": 1, "great-ball": 1.5, "ultra-ball": 2, "master-ball": 255 };

export function statusMultiplier(status: Status | null): number {
  if (status === "slp" || status === "frz") return 2;
  if (status === "par" || status === "psn" || status === "tox" || status === "brn") return 1.5;
  return 1;
}

/** 포획 값 a: 255 이상이면 반드시 잡힌다. */
export function catchValue(maxHp: number, hp: number, captureRate: number, ball: number, status: Status | null): number {
  const base = Math.floor(((3 * maxHp - 2 * hp) * captureRate * ball) / (3 * maxHp));
  return Math.max(1, Math.floor(base * statusMultiplier(status)));
}

/** 볼이 흔들리는 횟수(0~3)와 성공 여부. a >= 255 이면 흔들림 없이 잡힌다는 식이 아니라 세 번 흔들리고 성공으로 보인다. */
export function throwBall(a: number, rng: Rng): { shakes: number; caught: boolean } {
  if (a >= 255) return { shakes: 3, caught: true };
  const b = Math.floor(1048560 / Math.floor(Math.sqrt(Math.floor(Math.sqrt(16711680 / a)))));
  let shakes = 0;
  for (let i = 0; i < 4; i++) {
    if (rng.int(65536) >= b) return { shakes, caught: false };
    shakes++;
  }
  return { shakes: 3, caught: true };
}
