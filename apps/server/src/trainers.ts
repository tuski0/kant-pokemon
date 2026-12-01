import { MAX_LEVEL } from "@kant/shared";

/**
 * 트레이너 전투 정의(이 게임에서 새로 정한 표). 팀은 "가진 뱃지 수"에 따라 달라진다:
 * teams[뱃지 수] 이고, 표보다 뱃지가 많으면 마지막 줄을 쓴다. 수정은 이 표만 고치면 된다.
 * 관장 보상 `tm-<기술번호>` 는 기술머신 CD(1회용, 가진 수에 더한다). 웅의 `tm-157` = 바위타입 기술 스톤샤워(Rock Slide, 1세대 기술머신 기술).
 * 종 번호: 27 모래두지, 28 고지, 51 닥트리오, 74 꼬마돌, 75 데구리, 76 딱구리, 95 롱스톤, 105 텅구리, 111 뿔카노, 112 코뿌리.
 */
export interface TrainerDef {
  id: string;
  nameKo: string;
  gymId: string;
  /** 도전하려면 먼저 이겨야 하는 바로 앞 단계 트레이너 id */
  requires?: string;
  /** 관장이면 이기면 뱃지·보상을 준다 */
  leader?: { badge: string; input: number; items: { item: string; qty: number }[] };
  /** teams[뱃지 수] = 내보내는 순서대로의 [종 번호, 레벨] */
  teams: [number, number][][];
  /** 관장 전용: 도전자가 표보다 훨씬 강할 때(LEADER_EXTRA_GAP 레벨 이상) 팀 끝에 더하는 같은 진화 계열 종(레벨은 팀 최고 레벨) */
  extra?: number;
}

/** 관장은 도전자 파티 최고 레벨과 같은 수준까지, 일반 트레이너는 2 낮은 수준까지 올린다(2026-11-24 완화안). */
export const LEADER_LEVEL_OFFSET = 0;
export const TRAINER_LEVEL_OFFSET = -2;
/** 도전자 최고 레벨이 표의 팀 최고 레벨보다 이만큼 높으면 관장이 한 마리 더 데려온다(팀은 3마리를 넘기지 않는다). */
export const LEADER_EXTRA_GAP = 15;
export const LEADER_MAX_TEAM = 3;

export const TRAINER_DEFS: TrainerDef[] = [
  {
    id: "tc-gym-1",
    nameKo: "스카우트",
    gymId: "tc",
    teams: [[[27, 10]], [[27, 14]], [[27, 18]], [[28, 22]], [[28, 26]]],
  },
  {
    id: "tc-gym-2",
    nameKo: "등산가",
    gymId: "tc",
    requires: "tc-gym-1",
    teams: [[[74, 11]], [[74, 15]], [[74, 19]], [[74, 23]], [[75, 27]]],
  },
  {
    id: "tc-gym-leader",
    nameKo: "웅",
    gymId: "tc",
    requires: "tc-gym-2",
    extra: 75, // 알통몬(꼬마돌 계열)
    leader: { badge: "boulder", input: 3000, items: [{ item: "hm-cut", qty: 1 }, { item: "hm-fly", qty: 1 }, { item: "hm-surf", qty: 1 }, { item: "tm-157", qty: 1 }] },
    teams: [
      [[74, 12], [95, 14]],
      [[74, 18], [95, 20]],
      [[75, 22], [111, 23], [95, 24]],
      [[75, 28], [111, 29], [105, 30], [95, 31]],
      [[76, 38], [105, 39], [51, 40], [112, 41], [95, 42]],
    ],
  },
  // 연두 도라지시티 체육관(2026-11-24, 비행 타입). 원작 HGSS: 사육사 2명 → 관장 팔콘(구구·피죤). 2번째 체육관이라 뱃지 1개 기준 표가 가운데다.
  {
    id: "jh-gym-1",
    nameKo: "새잡이 소년",
    gymId: "jh",
    teams: [[[16, 7], [16, 7]], [[16, 11], [16, 11]], [[16, 15], [17, 16]], [[16, 20], [21, 21], [17, 22]], [[17, 28], [21, 29], [17, 30]]],
  },
  {
    id: "jh-gym-2",
    nameKo: "새잡이 청년",
    gymId: "jh",
    requires: "jh-gym-1",
    teams: [[[21, 9]], [[21, 13]], [[21, 17], [16, 17]], [[22, 22], [17, 23]], [[22, 30], [17, 31], [21, 30]]],
  },
  {
    id: "jh-gym-leader",
    nameKo: "팔콘",
    gymId: "jh",
    requires: "jh-gym-2",
    extra: 18, // 피죤투(구구 계열)
    leader: { badge: "zephyr", input: 3000, items: [{ item: "hm-strength", qty: 1 }, { item: "hm-rock-smash", qty: 1 }, { item: "hm-waterfall", qty: 1 }, { item: "tm-189", qty: 1 }, { item: "tm-148", qty: 1 }] },
    teams: [
      // 원작 팔콘은 구구 + 피죤 두 마리뿐이라(GSC·HGSS Lv.7/9), 뱃지 수에 따라 레벨만 올린다.
      [[16, 7], [17, 9]],
      [[16, 13], [17, 15]],
      [[16, 19], [17, 21]],
      [[16, 25], [17, 27]],
      [[16, 36], [17, 38]],
    ],
  },
];

export const trainerDef = (id: unknown): TrainerDef | undefined => (typeof id === "string" ? TRAINER_DEFS.find((t) => t.id === id) : undefined);

/**
 * 뱃지 수에 맞는 팀. 도전자 파티 최고 레벨을 주면, 팀 최고 레벨이 (관장 +0 / 트레이너 −2) 값에 못 미칠 때
 * 팀 전체를 같은 만큼 올린다(팀 안의 레벨 차이 유지, 최대 99). 2026-11-23 결정, 2026-11-24 관장 완화안(+0, 마릿수 +1).
 * 관장은 도전자가 표보다 LEADER_EXTRA_GAP 레벨 이상 높고 팀이 LEADER_MAX_TEAM 마리 미만이면 extra 종 한 마리를 더 데려온다.
 */
export const teamFor = (def: TrainerDef, badgeCount: number, challengerTopLevel = 0): [number, number][] => {
  const base = def.teams[Math.min(Math.max(0, badgeCount), def.teams.length - 1)]!;
  const baseTop = Math.max(...base.map(([, lv]) => lv));
  const offset = def.leader ? LEADER_LEVEL_OFFSET : TRAINER_LEVEL_OFFSET;
  const shift = Math.max(0, challengerTopLevel + offset - baseTop);
  const team = base.map(([sp, lv]): [number, number] => [sp, Math.min(MAX_LEVEL, lv + shift)]);
  if (def.leader && def.extra !== undefined && base.length < LEADER_MAX_TEAM && challengerTopLevel - baseTop >= LEADER_EXTRA_GAP) {
    team.push([def.extra, Math.min(MAX_LEVEL, baseTop + shift)]);
  }
  return team;
};
