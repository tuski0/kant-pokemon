// 이스터에그 ② 은빛산 정상의 레드(2026-12-14): 포켓몬리그 우승 계정에게만 서는 말 없는 트레이너.
// 서는지는 서버(GET /trainers 의 redOpen)가 판정한다. 시야 전투가 아니라 바라보고 A 로 시작하고, 이긴 기록으로 막히지 않는다(몇 번이든 도전).
import { RED_SPOT, RED_TRAINER_ID } from "@kant/shared";
import type { FieldTrainer } from "./fieldTrainers";

export const isRed = (t: Pick<FieldTrainer, "id">): boolean => t.id === RED_TRAINER_ID;

/** 레드(열려 있고 은빛산 정상 지도 위치를 알 때만). map = world.json maps 의 jh-5-top 왼쪽 위 월드 칸. */
export function redNpcFor(open: boolean, map: { x: number; y: number } | null): FieldTrainer | null {
  if (!open || !map) return null;
  return { id: RED_TRAINER_ID, x: map.x + RED_SPOT.x, y: map.y + RED_SPOT.y, dir: "down", sheet: "red", nameKo: "레드", line: "……", afterLine: "……" };
}
