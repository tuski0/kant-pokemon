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
  /** 뱃지 없는 보상(새싹탑 장로 등): 처음 이기면 입력 횟수와 물건을 준다. 일반 트레이너와 같은 팀 규칙을 쓴다. */
  bonus?: { input: number; items: { item: string; qty: number }[] };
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
  // 도라지시티 새싹탑(2026-12-07, 원작 HGSS: 수행자들 + 꼭대기 장로 리). 수준은 도라지 체육관 트레이너와 같은 표(뱃지 수 기준)이고, 종은 원작 새싹탑 출현(모다피 계열·부엉이·고오스 계열)에서 골랐다.
  // 종 번호: 69 모다피, 70 우츠동, 71 우츠보트, 163 부우부, 164 야부엉, 92 고오스, 93 고우스트, 19 꼬렛, 20 레트라. 장로 리는 원작에서 비전머신 플래시를 주지만, 이 게임은 플래시 CD 를 팔콘이 이미 주므로 다른 기술머신 CD(tm-92 맹독)와 입력 횟수를 준다.
  { id: "tower-1a", nameKo: "수행자", gymId: "jh-tower", teams: [[[69, 6], [69, 6]], [[69, 10], [69, 10]], [[69, 14], [70, 15]], [[69, 19], [70, 20], [70, 21]], [[70, 27], [70, 28], [71, 29]]] },
  { id: "tower-1b", nameKo: "수행자", gymId: "jh-tower", teams: [[[19, 6], [69, 7]], [[19, 10], [69, 11]], [[20, 14], [69, 15]], [[20, 19], [70, 20], [20, 21]], [[20, 27], [70, 28], [71, 29]]] },
  { id: "tower-2a", nameKo: "수행자", gymId: "jh-tower", teams: [[[69, 7], [163, 7]], [[69, 11], [163, 11]], [[70, 15], [163, 16]], [[70, 20], [164, 21], [70, 22]], [[71, 28], [164, 29], [70, 30]]] },
  { id: "tower-2b", nameKo: "수행자", gymId: "jh-tower", teams: [[[92, 7], [92, 7]], [[92, 11], [92, 11]], [[92, 15], [93, 16]], [[93, 20], [92, 21], [93, 22]], [[93, 28], [94, 29], [93, 30]]] },
  { id: "tower-3a", nameKo: "수행자", gymId: "jh-tower", teams: [[[69, 8]], [[69, 12]], [[70, 16], [69, 16]], [[70, 21], [70, 22], [69, 22]], [[71, 29], [70, 29], [70, 30]]] },
  { id: "tower-3b", nameKo: "수행자", gymId: "jh-tower", requires: "tower-3a", teams: [[[163, 8], [92, 8]], [[163, 12], [92, 12]], [[164, 16], [92, 16]], [[164, 21], [93, 22], [163, 22]], [[164, 29], [93, 30], [94, 30]]] },
  { id: "tower-3c", nameKo: "수행자", gymId: "jh-tower", requires: "tower-3b", teams: [[[69, 9], [92, 9]], [[69, 13], [92, 13]], [[70, 17], [93, 17]], [[71, 22], [93, 23], [70, 23]], [[71, 30], [94, 31], [71, 31]]] },
  {
    id: "tower-elder",
    nameKo: "장로 리",
    gymId: "jh-tower",
    requires: "tower-3c",
    bonus: { input: 2000, items: [{ item: "tm-92", qty: 1 }] },
    teams: [[[69, 10], [92, 10], [163, 11]], [[69, 14], [92, 14], [163, 15]], [[70, 18], [93, 18], [164, 19]], [[71, 24], [93, 24], [164, 25]], [[71, 32], [94, 33], [164, 33]]],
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
