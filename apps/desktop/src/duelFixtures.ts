// 대전 화면 시험용 상태 만들기(이름은 모두 가짜).
import type { DuelEnd, DuelMoveInfo, DuelView, WildMonView } from "@kant/shared";

export const move = (moveId: number, nameKo: string, pp = 10) => ({ moveId, identifier: `mv-${moveId}`, cls: "physical" as const, nameKo, typeId: 1, pp, maxPp: 10, power: 40, accuracy: 100 });
export const mon = (speciesId: number, nameKo: string, hp: number, maxHp = 100, moves?: WildMonView["moves"]): WildMonView => ({ speciesId, nameKo, level: 50, hp, maxHp, status: null, creatureId: `c${speciesId}`, moves });

export function mkView(o: Partial<DuelView> = {}): DuelView {
  return {
    duelId: "d1",
    turn: 0,
    phase: "choose",
    me: { name: "나", party: [mon(1, "알파", 100, 100, [move(10, "몸통"), move(11, "휘감기")]), mon(2, "베타", 80, 100, [move(10, "몸통")]), mon(3, "감마", 50, 100, [move(10, "몸통")])], active: 0 },
    foe: { id: "f", name: "민지", active: { speciesId: 4, nameKo: "델타", level: 50, hp: 100, maxHp: 100, status: null }, partyTotal: 2, partyAlive: 2 },
    waitingReady: false,
    needAction: true,
    submitted: false,
    turnLeftMs: 45_000,
    myBankLeftMs: 420_000,
    foeBankLeftMs: 420_000,
    totalLeftMs: 1_200_000,
    ...o,
  };
}

export const moveInfo: Record<number, DuelMoveInfo> = { 10: { identifier: "mv-10", cls: "physical", nameKo: "몸통", typeId: 1 }, 20: { identifier: "mv-20", cls: "special", nameKo: "불꽃", typeId: 10 } };
export const endOf = (result: DuelEnd["result"], reason: DuelEnd["reason"], extra: Partial<DuelEnd> = {}): DuelEnd => ({ duelId: "d1", result, reason, winnerId: result === "win" ? "me" : result === "lose" ? "f" : null, ...extra });
