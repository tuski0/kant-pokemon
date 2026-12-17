import { addCd } from "./cd.js";
import { markSeen } from "./dex.js";
import type Database from "better-sqlite3";
import { BALL_MULTIPLIER, catchValue, throwBall, type Action, type BattleEvent, type BattleState, type Mon, type Rng, makeMon, newBattle, runTurn, speedOf } from "@kant/battle";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import { MAX_LEVEL, PLAZA, cdMoveIdOf, SHOP_ITEMS, applyItem, disobeys, obedienceCap, pickDisobeyKind, type GymTrainersResponse, type StatValues, type TimePeriod, type TrainerRewardEvent, type WildBattleView, type WildMonView, type WildResponse } from "@kant/shared";
import { expForLevel } from "./experience.js";
import { getLayout } from "./party.js";
import { calcStats } from "./stats.js";
import { bagCounts, useBagItem } from "./shop.js";
import { teamFor, trainerDef } from "./trainers.js";
import { redUnlocked, redWin } from "./red.js";
import { LeagueError, leagueDefeatedIds, leagueEnter, leagueReset, leagueWin } from "./league.js";
import { leagueMoveset, smartAction } from "./leagueAi.js";
import { insertCreature, rollShiny, toCreature } from "./starter.js";

export class WildError extends Error {
  constructor(
    public status: number,
    public code: string,
    public extra?: Record<string, unknown>,
  ) {
    super(code);
  }
}

/**
 * 구간별 야생 출현(이 게임에서 새로 정한 표). 2026-12-07 5세대를 열며 모든 표(풀숲·바다·낚시)에 3~5세대 종을 환경(풀숲·동굴·물)·레벨대·진화 단계에 맞춰 섞었다:
 * 원작 출현 종과 레벨은 그대로 두고, 같은 환경의 3~5세대 종을 2~4종(드문 ★ 포함) 더했다. 전설·환상은 없고, 진화형은 진화 레벨 이상에서만 나온다(apps/server/test/wild-tables.test.ts 가 검사).
 * weight 는 상대 확률. 4구간(해안)은 풀숲이 없다(바다는 SEA_ENCOUNTERS). 5구간은 섬 풀숲.
 * 2026-12-10 초반 상향(사용자 결정): 지금 Lv.5~30 대였던 구간(1·2·3·7·8·9·10·11·13·14·19·20·21·22, 바다 4)을 구간마다 새 범위로 비례해 올렸다
 * (같은 구간의 바다·시간대·낚시 표도 같은 비율). 아래 구간 주석에 적힌 Lv 는 상향 전 값일 수 있다 — 실제 값은 각 줄의 min·max. 은빛산(12)·28번도로·⑤ 섬 이후는 그대로. */
export const ENCOUNTERS: Record<number, { id: number; weight: number; min: number; max: number }[]> = {
  // 구간마다 8~10종, ★ = 드문 출현(3~7%). 2026-11-23 출현표 다양화.
  1: [
    { id: 19, weight: 25, min: 10, max: 14 }, // 꼬렛
    { id: 16, weight: 25, min: 10, max: 14 }, // 구구
    { id: 10, weight: 10, min: 10, max: 13 }, // 캐터피
    { id: 13, weight: 10, min: 11, max: 14 }, // 뿔충이
    { id: 21, weight: 9, min: 10, max: 14 }, // 깨비참
    { id: 29, weight: 8, min: 10, max: 14 }, // 니드런♀
    { id: 32, weight: 8, min: 10, max: 14 }, // 니드런♂
    { id: 25, weight: 5, min: 11, max: 14 }, // ★피카츄
    { id: 263, weight: 8, min: 10, max: 14 }, // 지그제구리
    { id: 396, weight: 8, min: 10, max: 14 }, // 찌르꼬
    { id: 399, weight: 7, min: 10, max: 14 }, // 비버니
    { id: 504, weight: 6, min: 10, max: 14 }, // 보르쥐
  ],
  2: [
    { id: 16, weight: 20, min: 18, max: 22 }, // 구구
    { id: 10, weight: 14, min: 16, max: 20 }, // 캐터피
    { id: 13, weight: 14, min: 16, max: 20 }, // 뿔충이
    { id: 11, weight: 9, min: 17, max: 21 }, // 단데기
    { id: 14, weight: 9, min: 17, max: 21 }, // 딱충이
    { id: 43, weight: 8, min: 18, max: 22 }, // 뚜벅쵸
    { id: 69, weight: 8, min: 18, max: 22 }, // 모다피
    { id: 48, weight: 6, min: 18, max: 22 }, // 콘팡
    { id: 25, weight: 7, min: 18, max: 22 }, // ★피카츄
    { id: 15, weight: 5, min: 20, max: 22 }, // ★독침붕
    { id: 540, weight: 6, min: 16, max: 22 }, // 두르보
    { id: 543, weight: 6, min: 17, max: 22 }, // 마디네
  ],
  // ③ 산기슭·동굴(2026-11-23 상향 Lv.20~32). 진화 레벨을 넘는 쪽은 진화한 모습으로도 나온다.
  3: [
    { id: 41, weight: 17, min: 28, max: 31 }, // 주뱃
    { id: 42, weight: 10, min: 31, max: 36 }, // 골뱃
    { id: 74, weight: 15, min: 28, max: 31 }, // 꼬마돌
    { id: 75, weight: 10, min: 31, max: 36 }, // 데구리
    { id: 46, weight: 10, min: 28, max: 30 }, // 파라스
    { id: 47, weight: 5, min: 31, max: 35 }, // 파라섹트
    { id: 50, weight: 10, min: 28, max: 31 }, // 디그다
    { id: 51, weight: 5, min: 32, max: 36 }, // 닥트리오
    { id: 27, weight: 5, min: 28, max: 29 }, // 모래두지
    { id: 28, weight: 5, min: 29, max: 35 }, // 고지
    { id: 35, weight: 5, min: 29, max: 33 }, // 삐삐
    { id: 95, weight: 3, min: 31, max: 35 }, // ★롱스톤
    { id: 304, weight: 5, min: 28, max: 32 }, // 가보리
    { id: 524, weight: 6, min: 28, max: 31 }, // 단굴
    { id: 436, weight: 3, min: 29, max: 35 }, // ★동미러
  ],
  // ⑤ 먼 바다 섬 풀숲(원작에 없는 추가, Lv.35~45). 바다 표는 SEA_ENCOUNTERS[5].
  5: [
    { id: 111, weight: 18, min: 35, max: 41 }, // 뿔카노
    { id: 112, weight: 8, min: 42, max: 45 }, // 코뿌리
    { id: 105, weight: 14, min: 35, max: 45 }, // 텅구리
    { id: 99, weight: 10, min: 35, max: 42 }, // 킹크랩
    { id: 79, weight: 8, min: 35, max: 36 }, // 야돈
    { id: 80, weight: 10, min: 37, max: 45 }, // 야도란
    { id: 85, weight: 14, min: 35, max: 44 }, // 두트리오
    { id: 22, weight: 10, min: 35, max: 42 }, // 깨비드릴조
    { id: 115, weight: 5, min: 35, max: 42 }, // ★캥카
    { id: 279, weight: 8, min: 35, max: 42 }, // 패리퍼
    { id: 398, weight: 8, min: 35, max: 44 }, // 찌르호크
    { id: 357, weight: 4, min: 38, max: 45 }, // ★트로피우스
  ],
  // 6 = ⑤ 쌍둥이섬 동굴 안(지도 section "6", 2026-11-23). 동굴 바닥(야생 바닥 칸)에서 만나는 표, Lv.35~45. 물 칸은 SEA_ENCOUNTERS[6].
  6: [
    { id: 42, weight: 24, min: 36, max: 44 }, // 골뱃
    { id: 55, weight: 12, min: 35, max: 42 }, // 골덕
    { id: 87, weight: 12, min: 36, max: 44 }, // 쥬레곤
    { id: 80, weight: 12, min: 37, max: 45 }, // 야도란
    { id: 90, weight: 10, min: 35, max: 40 }, // 셀러
    { id: 124, weight: 10, min: 35, max: 42 }, // 루주라
    { id: 120, weight: 10, min: 35, max: 40 }, // 별가사리
    { id: 79, weight: 10, min: 35, max: 36 }, // 야돈
    { id: 361, weight: 8, min: 35, max: 41 }, // 눈꼬마
    { id: 364, weight: 6, min: 35, max: 42 }, // 씨레오
    { id: 302, weight: 5, min: 35, max: 42 }, // ★깜까미
  ],
  // 7 = 연두 ① 31번도로(지도 section "7", 2026-11-24). 입구 수준 Lv.3~7. 2세대 종이 섞여 나온다(2026-11-26 MAX_GENERATION=2 로 열려
  // 이 종들도 도감 번호 범위 안이다). 원작 HGSS 31번도로 출현 종 위주.
  7: [
    { id: 161, weight: 20, min: 10, max: 13 }, // 꼬리선
    { id: 163, weight: 14, min: 10, max: 13 }, // 부우부
    { id: 187, weight: 14, min: 11, max: 14 }, // 통통코
    { id: 165, weight: 10, min: 10, max: 13 }, // 레디바
    { id: 167, weight: 10, min: 10, max: 13 }, // 페이검
    { id: 16, weight: 10, min: 10, max: 13 }, // 구구
    { id: 19, weight: 8, min: 10, max: 12 }, // 꼬렛
    { id: 10, weight: 5, min: 10, max: 12 }, // 캐터피
    { id: 13, weight: 5, min: 10, max: 12 }, // 뿔충이
    { id: 69, weight: 4, min: 11, max: 14 }, // ★모다피
    { id: 263, weight: 8, min: 10, max: 14 }, // 지그제구리
    { id: 504, weight: 6, min: 10, max: 13 }, // 보르쥐
    { id: 399, weight: 6, min: 10, max: 13 }, // 비버니
  ],
  // 8 = 연두 ② 32번도로(지도 section "8", 2026-11-25). 원작 HGSS 32번도로 풀숲 종 그대로, 레벨만 Lv.8~14(원작은 Lv.4~6).
  // 원작에서 밤에만 나오는 우파는 이 게임에 낮밤이 없어 드문 출현으로 둔다.
  8: [
    { id: 69, weight: 24, min: 17, max: 22 }, // 모다피
    { id: 19, weight: 22, min: 16, max: 20 }, // 꼬렛
    { id: 179, weight: 16, min: 17, max: 22 }, // 메리프
    { id: 23, weight: 14, min: 16, max: 20 }, // 아보
    { id: 187, weight: 10, min: 17, max: 21 }, // 통통코
    { id: 41, weight: 7, min: 16, max: 20 }, // 주뱃
    { id: 194, weight: 4, min: 17, max: 21 }, // ★우파
    { id: 261, weight: 12, min: 16, max: 20 }, // 포챠나
    { id: 403, weight: 10, min: 16, max: 20 }, // 꼬링크
    { id: 506, weight: 10, min: 16, max: 20 }, // 요테리
    { id: 401, weight: 6, min: 16, max: 18 }, // 귀뚤뚜기
  ],
  // 9 = 연두 ③ 알프의 유적 바깥(지도 section "9", 2026-11-25). 원작 HGSS 풀숲은 네이티 Lv.18·20·22·24(90%)·스메그르 Lv.20·22(10%) 뿐이라
  // ② Lv.8~14 와 이어지게 레벨을 4 낮추고(Lv.14~20), 앞 구간처럼 8~10종·드문 출현으로 다양화했다. 바위깨기 바위의 꼬마돌도 풀숲에 섞는다.
  9: [
    { id: 177, weight: 34, min: 24, max: 28 }, // 네이티(원작 주력)
    { id: 187, weight: 12, min: 23, max: 26 }, // 통통코
    { id: 179, weight: 11, min: 23, max: 26 }, // 메리프
    { id: 23, weight: 10, min: 22, max: 25 }, // 아보
    { id: 74, weight: 10, min: 22, max: 25 }, // 꼬마돌
    { id: 41, weight: 9, min: 23, max: 26 }, // 주뱃
    { id: 194, weight: 8, min: 22, max: 25 }, // 우파
    { id: 235, weight: 7, min: 25, max: 26 }, // ★루브도(원작 10%)
    { id: 79, weight: 4, min: 24, max: 26 }, // ★야돈
    { id: 343, weight: 10, min: 22, max: 26 }, // 오뚝군
    { id: 307, weight: 8, min: 22, max: 26 }, // 요가랑
    { id: 436, weight: 5, min: 22, max: 28 }, // 동미러
  ],
  // 10 = 연두 ④ 42번도로(지도 section "10", 2026-11-26). 원작 HGSS 42번도로 풀숲 종(깨비참 Lv.14·16, 망키 Lv.15, 메리프 Lv.13·15, 보송송 Lv.15·17, 주뱃 Lv.14·16)을
  // ③ Lv.12~20 에 이어 Lv.16~22 로 올리고, 산길 포켓몬(꼬마돌·알통몬·꼬지모)을 드문 출현으로 더했다. 원작 밤에만 나오는 주뱃은 이 게임에 낮밤이 없어 같은 표에 섞는다.
  10: [
    { id: 21, weight: 24, min: 26, max: 31 }, // 깨비참
    { id: 56, weight: 14, min: 26, max: 30 }, // 망키
    { id: 179, weight: 20, min: 26, max: 31 }, // 메리프
    { id: 180, weight: 10, min: 28, max: 32 }, // 보송송
    { id: 41, weight: 14, min: 26, max: 30 }, // 주뱃
    { id: 74, weight: 8, min: 26, max: 29 }, // 꼬마돌
    { id: 66, weight: 6, min: 26, max: 29 }, // ★알통몬
    { id: 185, weight: 4, min: 27, max: 30 }, // ★꼬지모
    { id: 296, weight: 10, min: 26, max: 31 }, // 마크탕
    { id: 304, weight: 8, min: 26, max: 31 }, // 가보리
    { id: 532, weight: 8, min: 26, max: 31 }, // 으랏차
    { id: 524, weight: 6, min: 26, max: 31 }, // 단굴
  ],
  // 11 = 연두 ④ 몰타르산 입구 방(지도 section "11"). 원작 몰타르산 야생(주뱃·꼬마돌·알통몬·꼬렛 등)을 Lv.18~28 로 두고, 폭포 위(오르기로만 닿는 곳)와 같은 표를 쓴다.
  11: [
    { id: 41, weight: 26, min: 28, max: 32 }, // 주뱃
    { id: 74, weight: 20, min: 28, max: 32 }, // 꼬마돌
    { id: 66, weight: 14, min: 28, max: 32 }, // 알통몬
    { id: 19, weight: 12, min: 28, max: 30 }, // 꼬렛
    { id: 183, weight: 10, min: 28, max: 32 }, // 마릴
    { id: 42, weight: 8, min: 30, max: 33 }, // 골뱃
    { id: 20, weight: 6, min: 29, max: 32 }, // 레트라
    { id: 67, weight: 4, min: 34, max: 34 }, // ★근육몬(Lv.28 진화형)
    { id: 296, weight: 10, min: 28, max: 31 }, // 마크탕
    { id: 307, weight: 8, min: 28, max: 33 }, // 요가랑
    { id: 532, weight: 8, min: 28, max: 32 }, // 으랏차
    { id: 533, weight: 4, min: 32, max: 34 }, // ★토쇠골
  ],
  // 12 = 연두 ⑤ 은빛산(지도 section "12", 아래 산허리 풀숲과 위 산허리 눈 풀숲 모두). 원작 HGSS 은빛산 겉 풀숲 종(포니타·날쌩마·두두·두트리오·덩쿠리·포푸니·링곰·코리갑, Lv.41~44)을
  // 이 지역 "안쪽 Lv.35~" 범위에 맞춰 Lv.34~44 로 두었다. 포푸니·링곰·코리갑 같은 강한 종은 드문 출현이다.
  12: [
    { id: 77, weight: 22, min: 34, max: 40 }, // 포니타
    { id: 84, weight: 14, min: 34, max: 40 }, // 두두
    { id: 114, weight: 18, min: 34, max: 40 }, // 덩쿠리
    { id: 78, weight: 10, min: 40, max: 44 }, // 날쌩마
    { id: 85, weight: 5, min: 40, max: 44 }, // 두트리오
    { id: 215, weight: 8, min: 36, max: 42 }, // ★포푸니
    { id: 217, weight: 10, min: 36, max: 42 }, // 링곰
    { id: 232, weight: 8, min: 36, max: 42 }, // 코리갑
    { id: 66, weight: 5, min: 34, max: 40 }, // 알통몬
    { id: 305, weight: 8, min: 34, max: 40 }, // 갱도라
    { id: 459, weight: 8, min: 34, max: 40 }, // 눈쓰개
    { id: 624, weight: 6, min: 34, max: 44 }, // 자망칼
    { id: 359, weight: 3, min: 38, max: 44 }, // ★앱솔
  ],
  // 13 = 연두 유니온동굴 1층·지하 1층 3장(지도 section "13", 2026-12-01). 원작 HGSS 유니온동굴 종(모래두지·꼬마돌·주뱃·우파·깨비참·롱스톤)을
  // ② 32번도로 Lv.8~14 와 ③ 알프 Lv.12~20 사이 흐름에 맞춰 Lv.10~16 으로 두었다. 동굴 바닥 어디서나 만난다(풀숲 없음). 롱스톤은 드문 출현.
  13: [
    { id: 41, weight: 26, min: 18, max: 23 }, // 주뱃
    { id: 74, weight: 20, min: 18, max: 23 }, // 꼬마돌
    { id: 27, weight: 18, min: 18, max: 23 }, // 모래두지
    { id: 194, weight: 14, min: 18, max: 22 }, // 우파
    { id: 21, weight: 12, min: 18, max: 22 }, // 깨비참
    { id: 95, weight: 4, min: 20, max: 24 }, // ★롱스톤
    { id: 304, weight: 8, min: 18, max: 23 }, // 가보리
    { id: 524, weight: 8, min: 18, max: 24 }, // 단굴
    { id: 527, weight: 8, min: 18, max: 24 }, // 또르박쥐
    { id: 299, weight: 6, min: 18, max: 24 }, // 코코파스
  ],
  // 14 = 연두 유니온동굴 지하 2층(지도 section "14"). 1층보다 조금 높은 Lv.14~24. 원작 B2F 종(주뱃·꼬마돌·우파·모래두지·롱스톤, 드물게 골뱃)을 쓴다.
  // 골뱃(진화 레벨 22)은 진화한 모습이 나와도 어색하지 않은 Lv.22~24 로만 드물게 둔다.
  14: [
    { id: 41, weight: 26, min: 24, max: 28 }, // 주뱃
    { id: 74, weight: 22, min: 24, max: 28 }, // 꼬마돌
    { id: 194, weight: 18, min: 24, max: 28 }, // 우파
    { id: 27, weight: 14, min: 24, max: 28 }, // 모래두지
    { id: 95, weight: 6, min: 25, max: 29 }, // ★롱스톤
    { id: 42, weight: 4, min: 29, max: 30 }, // ★골뱃
    { id: 304, weight: 8, min: 24, max: 29 }, // 가보리
    { id: 529, weight: 8, min: 24, max: 30 }, // 두더류
    { id: 527, weight: 8, min: 24, max: 28 }, // 또르박쥐
    { id: 293, weight: 6, min: 24, max: 27 }, // 소곤룡
  ],
  // ---- 16~22 = 새 길과 던전(2026-12-07). 1~2세대 종·레벨은 세션 E 제안(docs/handoff/2026-12-07-new-sections-encounters.md), 3~5세대 종은 다른 표처럼 끝에 섞었다. ----
  // 16 = 연두 28번도로. 원작 HGSS 28번도로 종을 은빛산(12) 바로 앞 Lv.36~44 로.
  16: [
    { id: 77, weight: 20, min: 36, max: 42 }, // 포니타
    { id: 84, weight: 14, min: 36, max: 42 }, // 두두
    { id: 114, weight: 16, min: 36, max: 42 }, // 덩쿠리
    { id: 85, weight: 8, min: 40, max: 44 }, // 두트리오
    { id: 78, weight: 8, min: 40, max: 44 }, // 날쌩마
    { id: 217, weight: 12, min: 38, max: 44 }, // 링곰
    { id: 203, weight: 10, min: 38, max: 42 }, // 키링키
    { id: 232, weight: 8, min: 38, max: 44 }, // 코리갑
    { id: 215, weight: 4, min: 38, max: 42 }, // ★포푸니
    { id: 357, weight: 8, min: 36, max: 44 }, // 트로피우스
    { id: 335, weight: 6, min: 36, max: 42 }, // 쟝고
    { id: 336, weight: 6, min: 36, max: 42 }, // 세비퍼
    { id: 614, weight: 4, min: 40, max: 44 }, // ★툰베어
  ],
  // 17 = 연두 은빛산 동굴 1층·작은 방·불의 새 방, Lv.42~52.
  17: [
    { id: 42, weight: 22, min: 42, max: 50 }, // 골뱃
    { id: 217, weight: 14, min: 44, max: 52 }, // 링곰
    { id: 232, weight: 12, min: 44, max: 52 }, // 코리갑
    { id: 75, weight: 14, min: 42, max: 50 }, // 데구리
    { id: 95, weight: 12, min: 42, max: 50 }, // 롱스톤
    { id: 200, weight: 10, min: 44, max: 50 }, // 무우마
    { id: 246, weight: 8, min: 40, max: 46 }, // ★애버라스
    { id: 247, weight: 4, min: 46, max: 52 }, // ★데기라스
    { id: 215, weight: 4, min: 44, max: 50 }, // ★포푸니
    { id: 305, weight: 8, min: 42, max: 50 }, // 갱도라
    { id: 302, weight: 6, min: 42, max: 50 }, // 깜까미
    { id: 525, weight: 8, min: 42, max: 50 }, // 암트르
    { id: 528, weight: 6, min: 42, max: 50 }, // 맘박쥐
  ],
  // 18 = 연두 은빛산 동굴 2·3층, 17 보다 조금 강한 Lv.46~56.
  18: [
    { id: 42, weight: 18, min: 46, max: 54 }, // 골뱃
    { id: 217, weight: 16, min: 48, max: 56 }, // 링곰
    { id: 232, weight: 14, min: 48, max: 56 }, // 코리갑
    { id: 75, weight: 12, min: 46, max: 54 }, // 데구리
    { id: 95, weight: 10, min: 46, max: 54 }, // 롱스톤
    { id: 200, weight: 10, min: 48, max: 54 }, // 무우마
    { id: 247, weight: 10, min: 48, max: 56 }, // 데기라스
    { id: 246, weight: 6, min: 44, max: 50 }, // ★애버라스
    { id: 248, weight: 2, min: 55, max: 58 }, // ★마기라스
    { id: 306, weight: 6, min: 46, max: 56 }, // 보스로라
    { id: 526, weight: 6, min: 46, max: 56 }, // 기가이어스
    { id: 621, weight: 6, min: 46, max: 54 }, // 크리만
    { id: 443, weight: 2, min: 46, max: 50 }, // ★딥상어동
  ],
  // 19 = 연두 몰타르산 위층·아래층. 입구 방(11)과 같은 종에 Lv.20~30.
  19: [
    { id: 41, weight: 24, min: 30, max: 35 }, // 주뱃
    { id: 74, weight: 18, min: 30, max: 35 }, // 꼬마돌
    { id: 66, weight: 14, min: 30, max: 35 }, // 알통몬
    { id: 19, weight: 10, min: 30, max: 34 }, // 꼬렛
    { id: 183, weight: 8, min: 30, max: 34 }, // 마릴
    { id: 42, weight: 12, min: 32, max: 36 }, // 골뱃
    { id: 67, weight: 8, min: 35, max: 36 }, // 근육몬
    { id: 20, weight: 6, min: 31, max: 35 }, // 레트라
    { id: 296, weight: 10, min: 30, max: 35 }, // 마크탕
    { id: 307, weight: 8, min: 30, max: 35 }, // 요가랑
    { id: 532, weight: 8, min: 30, max: 34 }, // 으랏차
    { id: 525, weight: 4, min: 33, max: 36 }, // ★암트르
  ],
  // 20 = 연두 몰타르산 지하, Lv.22~32. 물가 종을 섞는다.
  20: [
    { id: 41, weight: 20, min: 32, max: 37 }, // 주뱃
    { id: 74, weight: 14, min: 32, max: 37 }, // 꼬마돌
    { id: 66, weight: 12, min: 32, max: 37 }, // 알통몬
    { id: 42, weight: 16, min: 34, max: 38 }, // 골뱃
    { id: 67, weight: 10, min: 36, max: 38 }, // 근육몬
    { id: 183, weight: 14, min: 32, max: 36 }, // 마릴
    { id: 95, weight: 8, min: 33, max: 37 }, // ★롱스톤
    { id: 75, weight: 6, min: 34, max: 38 }, // ★데구리
    { id: 299, weight: 8, min: 32, max: 37 }, // 코코파스
    { id: 529, weight: 8, min: 32, max: 37 }, // 두더류
    { id: 538, weight: 4, min: 34, max: 38 }, // ★던지미
    { id: 539, weight: 4, min: 34, max: 38 }, // ★타격귀
  ],
  // 21 = 연두 어둠의동굴 1·2층(31번도로 쪽에서만 들어간다). 31번도로(7) 바로 뒤라 약하다: Lv.6~14.
  21: [
    { id: 41, weight: 30, min: 14, max: 19 }, // 주뱃
    { id: 74, weight: 24, min: 14, max: 19 }, // 꼬마돌
    { id: 206, weight: 16, min: 14, max: 19 }, // 노고치
    { id: 27, weight: 12, min: 14, max: 18 }, // 모래두지
    { id: 194, weight: 10, min: 14, max: 18 }, // 우파
    { id: 202, weight: 3, min: 21, max: 22 }, // ★마자용(진화형이라 Lv.15 부터)
    { id: 95, weight: 4, min: 17, max: 20 }, // ★롱스톤
    { id: 524, weight: 8, min: 14, max: 19 }, // 단굴
    { id: 527, weight: 8, min: 14, max: 19 }, // 또르박쥐
    { id: 293, weight: 6, min: 14, max: 19 }, // 소곤룡
    { id: 303, weight: 4, min: 16, max: 20 }, // ★입치트
  ],
  // 22 = 연두 33번도로(유니온동굴 남쪽 출구), Lv.12~18.
  22: [
    { id: 19, weight: 24, min: 20, max: 25 }, // 꼬렛
    { id: 21, weight: 22, min: 20, max: 25 }, // 깨비참
    { id: 23, weight: 16, min: 20, max: 25 }, // 아보
    { id: 187, weight: 18, min: 20, max: 25 }, // 통통코
    { id: 74, weight: 12, min: 20, max: 24 }, // 꼬마돌
    { id: 41, weight: 6, min: 20, max: 24 }, // 주뱃
    { id: 56, weight: 2, min: 22, max: 26 }, // ★망키
    { id: 261, weight: 8, min: 20, max: 25 }, // 포챠나
    { id: 263, weight: 8, min: 20, max: 25 }, // 지그제구리
    { id: 396, weight: 8, min: 20, max: 25 }, // 찌르꼬
    { id: 504, weight: 6, min: 20, max: 25 }, // 보르쥐
    { id: 506, weight: 6, min: 20, max: 25 }, // 요테리
  ],
  // 27 = 바람못들길. 광장에서 처음 나오는 길이라 31번도로(7)와 같은 Lv.10~14. 꽃밭과 물가의 종 위주.
  27: [
    { id: 187, weight: 20, min: 10, max: 13 }, // 통통코
    { id: 191, weight: 18, min: 10, max: 13 }, // 해너츠
    { id: 194, weight: 14, min: 10, max: 13 }, // 우파
    { id: 270, weight: 12, min: 10, max: 13 }, // 연꽃몬
    { id: 406, weight: 12, min: 10, max: 14 }, // 꼬몽울
    { id: 546, weight: 10, min: 11, max: 14 }, // 소미안
    { id: 548, weight: 8, min: 11, max: 14 }, // 치릴리
    { id: 183, weight: 6, min: 12, max: 14 }, // 마릴
  ],
  // 23~25 = 챔피언로드 1·2·3층(지도 champion-road-1~3, 2026-12-14). 전 세대(1~5)가 섞인 동굴 바닥 표, Lv.70~90.
  // 원작 챔피언로드(골뱃·근육몬·데구리·롱스톤·코뿌리 따위) 계열을 뼈대로 하고 위층일수록 최종 진화형·강한 종이 는다.
  // 23 = 1층 Lv.70~78.
  23: [
    { id: 42, weight: 14, min: 70, max: 76 }, // 골뱃
    { id: 169, weight: 5, min: 74, max: 78 }, // ★크로뱃
    { id: 67, weight: 12, min: 70, max: 76 }, // 근육몬
    { id: 68, weight: 4, min: 74, max: 78 }, // ★괴력몬
    { id: 75, weight: 12, min: 70, max: 76 }, // 데구리
    { id: 76, weight: 4, min: 74, max: 78 }, // ★딱구리
    { id: 95, weight: 10, min: 70, max: 76 }, // 롱스톤
    { id: 208, weight: 3, min: 74, max: 78 }, // ★강철톤
    { id: 112, weight: 8, min: 72, max: 78 }, // 코뿌리
    { id: 232, weight: 8, min: 70, max: 76 }, // 코리갑
    { id: 217, weight: 8, min: 70, max: 76 }, // 링곰
    { id: 302, weight: 5, min: 70, max: 74 }, // 깜까미
    { id: 525, weight: 8, min: 70, max: 76 }, // 암트르
    { id: 533, weight: 8, min: 70, max: 76 }, // 토쇠골
  ],
  // 24 = 2층 Lv.74~84.
  24: [
    { id: 169, weight: 10, min: 76, max: 82 }, // 크로뱃
    { id: 68, weight: 10, min: 76, max: 82 }, // 괴력몬
    { id: 76, weight: 10, min: 76, max: 82 }, // 딱구리
    { id: 208, weight: 7, min: 76, max: 84 }, // 강철톤
    { id: 112, weight: 8, min: 74, max: 80 }, // 코뿌리
    { id: 464, weight: 3, min: 78, max: 84 }, // ★거대코뿌리
    { id: 232, weight: 8, min: 74, max: 80 }, // 코리갑
    { id: 217, weight: 8, min: 74, max: 80 }, // 링곰
    { id: 526, weight: 8, min: 76, max: 82 }, // 기가이어스
    { id: 534, weight: 8, min: 76, max: 82 }, // 노보청
    { id: 476, weight: 6, min: 74, max: 80 }, // 대코파스
    { id: 472, weight: 5, min: 76, max: 82 }, // 글라이온
    { id: 297, weight: 6, min: 74, max: 80 }, // 하리뭉
    { id: 359, weight: 3, min: 76, max: 82 }, // ★앱솔
    { id: 303, weight: 5, min: 74, max: 80 }, // 입치트
    { id: 248, weight: 2, min: 78, max: 84 }, // ★마기라스
  ],
  // 25 = 3층 Lv.80~90.
  25: [
    { id: 169, weight: 8, min: 82, max: 88 }, // 크로뱃
    { id: 68, weight: 9, min: 82, max: 88 }, // 괴력몬
    { id: 76, weight: 9, min: 82, max: 88 }, // 딱구리
    { id: 208, weight: 8, min: 82, max: 90 }, // 강철톤
    { id: 464, weight: 6, min: 84, max: 90 }, // 거대코뿌리
    { id: 232, weight: 7, min: 80, max: 86 }, // 코리갑
    { id: 217, weight: 7, min: 80, max: 86 }, // 링곰
    { id: 248, weight: 4, min: 84, max: 90 }, // 마기라스
    { id: 526, weight: 8, min: 82, max: 88 }, // 기가이어스
    { id: 530, weight: 6, min: 82, max: 88 }, // 몰드류
    { id: 534, weight: 8, min: 82, max: 88 }, // 노보청
    { id: 476, weight: 6, min: 80, max: 86 }, // 대코파스
    { id: 472, weight: 6, min: 82, max: 88 }, // 글라이온
    { id: 297, weight: 6, min: 80, max: 86 }, // 하리뭉
    { id: 359, weight: 4, min: 82, max: 88 }, // ★앱솔
    { id: 306, weight: 5, min: 84, max: 90 }, // 보스로라
    { id: 448, weight: 2, min: 84, max: 90 }, // ★루카리오
    { id: 445, weight: 1, min: 86, max: 90 }, // ★한카리아스
  ],
  // 26 = 금빛 북문 너머 35번도로. 동쪽 풀숲에서는 드물게 왕자리·메타몽이 나온다.
  26: [
    { id: 29, weight: 15, min: 20, max: 24 }, // 니드런♀
    { id: 32, weight: 15, min: 20, max: 24 }, // 니드런♂
    { id: 96, weight: 16, min: 20, max: 24 }, // 슬리프
    { id: 16, weight: 15, min: 20, max: 24 }, // 구구
    { id: 21, weight: 12, min: 20, max: 24 }, // 깨비참
    { id: 63, weight: 9, min: 21, max: 25 }, // 캐이시
    { id: 193, weight: 6, min: 22, max: 25 }, // 왕자리
    { id: 132, weight: 3, min: 23, max: 26 }, // 메타몽
    { id: 313, weight: 5, min: 21, max: 24 }, // 볼비트
    { id: 314, weight: 5, min: 21, max: 24 }, // 네오비트
    { id: 415, weight: 6, min: 20, max: 24 }, // 세꿀버리
  ],
};
/**
 * 파도타기 중 바다에서 만나는 야생(2026-11-23 결정). 키는 구간 번호(④·⑤). 풀숲 표와 따로 둔 이유: 바다는 물 타입 중심이고
 * ⑤ 섬 풀숲(위 ENCOUNTERS[5])은 땅·해안 포켓몬이라 같은 구간 안에서도 만나는 종이 달라야 한다. ④ 해변에는 풀숲이 없어 ④ 는 바다 표만 있다.
 * 진화 레벨을 넘는 쪽은 진화한 모습으로 나온다.
 */
export const SEA_ENCOUNTERS: Record<number, { id: number; weight: number; min: number; max: number }[]> = {
  // ④ 바다 Lv.28~38
  4: [
    { id: 72, weight: 20, min: 34, max: 38 }, // 왕눈해
    { id: 73, weight: 10, min: 37, max: 40 }, // 독파리
    { id: 54, weight: 10, min: 34, max: 37 }, // 고라파덕
    { id: 116, weight: 12, min: 34, max: 37 }, // 쏘드라
    { id: 117, weight: 6, min: 37, max: 40 }, // 시드라
    { id: 90, weight: 14, min: 34, max: 38 }, // 셀러
    { id: 98, weight: 12, min: 34, max: 36 }, // 크랩
    { id: 99, weight: 6, min: 36, max: 40 }, // 킹크랩
    { id: 120, weight: 10, min: 34, max: 38 }, // 별가사리
    { id: 279, weight: 8, min: 34, max: 39 }, // 패리퍼
    { id: 320, weight: 8, min: 34, max: 40 }, // 고래왕자
    { id: 419, weight: 8, min: 34, max: 39 }, // 플로젤
    { id: 592, weight: 6, min: 34, max: 40 }, // 탱그릴
  ],
  // ⑤ 바다 Lv.35~45
  5: [
    { id: 73, weight: 22, min: 35, max: 44 }, // 독파리
    { id: 117, weight: 16, min: 35, max: 45 }, // 시드라
    { id: 99, weight: 14, min: 35, max: 44 }, // 킹크랩
    { id: 55, weight: 10, min: 35, max: 42 }, // 골덕
    { id: 87, weight: 8, min: 36, max: 44 }, // 쥬레곤
    { id: 120, weight: 10, min: 35, max: 40 }, // 별가사리
    { id: 90, weight: 10, min: 35, max: 40 }, // 셀러
    { id: 119, weight: 5, min: 35, max: 42 }, // 왕콘치
    { id: 130, weight: 5, min: 38, max: 45 }, // 갸라도스
    { id: 320, weight: 8, min: 35, max: 45 }, // 고래왕자
    { id: 279, weight: 8, min: 35, max: 42 }, // 패리퍼
    { id: 457, weight: 6, min: 35, max: 42 }, // 네오라이트
    { id: 319, weight: 4, min: 36, max: 45 }, // ★샤크니아
  ],
  // 쌍둥이섬 동굴 안 물웅덩이(파도타기 중): ⑤ 바다와 비슷한 표
  6: [
    { id: 73, weight: 25, min: 35, max: 44 }, // 독파리
    { id: 117, weight: 15, min: 35, max: 45 }, // 시드라
    { id: 87, weight: 15, min: 36, max: 44 }, // 쥬레곤
    { id: 55, weight: 10, min: 35, max: 42 }, // 골덕
    { id: 120, weight: 10, min: 35, max: 40 }, // 별가사리
    { id: 90, weight: 10, min: 35, max: 40 }, // 셀러
    { id: 99, weight: 10, min: 35, max: 44 }, // 킹크랩
    { id: 119, weight: 5, min: 35, max: 42 }, // ★왕콘치
    { id: 340, weight: 10, min: 35, max: 44 }, // 메깅
    { id: 537, weight: 6, min: 36, max: 44 }, // 두빅굴
    { id: 457, weight: 5, min: 35, max: 42 }, // 네오라이트
  ],
  // 8 = 연두 ② 32번도로 바다(파도타기). 원작 HGSS 32번도로 파도타기 종(왕눈해 60%·누오 30%·독파리 10%), 레벨 Lv.12~24.
  8: [
    { id: 72, weight: 60, min: 20, max: 28 }, // 왕눈해
    { id: 195, weight: 30, min: 28, max: 30 }, // 누오(우파 진화 레벨 20 이상)
    { id: 73, weight: 10, min: 26, max: 32 }, // 독파리
    { id: 278, weight: 14, min: 20, max: 28 }, // 갈모매
    { id: 580, weight: 12, min: 20, max: 28 }, // 꼬지보리
    { id: 456, weight: 10, min: 20, max: 28 }, // 형광어
    { id: 418, weight: 10, min: 20, max: 28 }, // 브이젤
    { id: 535, weight: 8, min: 20, max: 28 }, // 동챙이
    { id: 339, weight: 8, min: 20, max: 28 }, // 미꾸리
    { id: 422, weight: 8, min: 20, max: 28 }, // 깝질무
  ],
  // 9 = 연두 ③ 알프의 유적 연못(파도타기). 원작 HGSS 우파 Lv.10~20(60%)·누오 Lv.10~25(40%)를 주력으로 두고 연못 종을 더했다(진화 레벨 20 을 넘는 쪽은 누오).
  9: [
    { id: 194, weight: 30, min: 22, max: 28 }, // 우파
    { id: 195, weight: 20, min: 28, max: 32 }, // 누오
    { id: 54, weight: 12, min: 24, max: 28 }, // 고라파덕
    { id: 60, weight: 10, min: 22, max: 26 }, // 발챙이
    { id: 61, weight: 8, min: 26, max: 31 }, // 슈륙챙이
    { id: 118, weight: 8, min: 24, max: 28 }, // 콘치
    { id: 72, weight: 7, min: 24, max: 28 }, // ★왕눈해
    { id: 116, weight: 5, min: 24, max: 28 }, // ★쏘드라
    { id: 339, weight: 8, min: 22, max: 28 }, // 미꾸리
    { id: 535, weight: 8, min: 22, max: 30 }, // 동챙이
    { id: 283, weight: 6, min: 22, max: 28 }, // 비구술
  ],
  // 10 = 연두 ④ 42번도로 호수(파도타기). 원작 HGSS 42번도로 파도타기 종(콘치 90%·왕콘치 10%), 레벨 Lv.15~25(원작 Lv.10~25).
  10: [
    { id: 118, weight: 60, min: 25, max: 31 }, // 콘치
    { id: 119, weight: 14, min: 29, max: 34 }, // 왕콘치
    { id: 183, weight: 14, min: 26, max: 31 }, // 마릴
    { id: 60, weight: 12, min: 25, max: 29 }, // 발챙이
    { id: 271, weight: 10, min: 25, max: 34 }, // 로토스
    { id: 283, weight: 8, min: 25, max: 30 }, // 비구술
    { id: 339, weight: 8, min: 25, max: 34 }, // 미꾸리
    { id: 535, weight: 8, min: 25, max: 33 }, // 동챙이
    { id: 422, weight: 8, min: 25, max: 34 }, // 깝질무
    { id: 580, weight: 6, min: 25, max: 34 }, // 꼬지보리
  ],
  // 11 = 연두 ④ 몰타르산 폭포 아래·위 물(파도타기). 폭포 위 물도 같은 표.
  11: [
    { id: 118, weight: 40, min: 28, max: 32 }, // 콘치
    { id: 183, weight: 22, min: 28, max: 32 }, // 마릴
    { id: 119, weight: 14, min: 30, max: 34 }, // 왕콘치
    { id: 60, weight: 14, min: 28, max: 32 }, // 발챙이
    { id: 54, weight: 10, min: 29, max: 33 }, // 고라파덕
    { id: 271, weight: 10, min: 28, max: 34 }, // 로토스
    { id: 339, weight: 10, min: 28, max: 34 }, // 미꾸리
    { id: 535, weight: 8, min: 28, max: 32 }, // 동챙이
    { id: 422, weight: 8, min: 28, max: 34 }, // 깝질무
  ],
  // 13 = 연두 유니온동굴 1층·지하 1층 물(파도타기). 원작 HGSS 유니온동굴 물 종(우파·왕눈해·셀러·잉어킹)을 Lv.10~16 으로.
  13: [
    { id: 194, weight: 38, min: 18, max: 24 }, // 우파
    { id: 72, weight: 30, min: 18, max: 24 }, // 왕눈해
    { id: 90, weight: 16, min: 18, max: 24 }, // 셀러
    { id: 129, weight: 16, min: 18, max: 22 }, // 잉어킹
    { id: 339, weight: 8, min: 18, max: 24 }, // 미꾸리
    { id: 535, weight: 8, min: 18, max: 24 }, // 동챙이
    { id: 422, weight: 6, min: 18, max: 24 }, // 깝질무
    { id: 283, weight: 6, min: 18, max: 24 }, // 비구술
    { id: 270, weight: 6, min: 18, max: 21 }, // 연꽃몬
  ],
  // 14 = 연두 유니온동굴 지하 2층 물(파도타기, 원작 B2F 는 물이 대부분). 우파·누오·왕눈해·셀러·잉어킹, Lv.14~24(누오는 우파 진화 레벨 20 이상).
  14: [
    { id: 194, weight: 26, min: 24, max: 27 }, // 우파
    { id: 195, weight: 18, min: 28, max: 30 }, // 누오
    { id: 72, weight: 24, min: 24, max: 29 }, // 왕눈해
    { id: 90, weight: 14, min: 24, max: 29 }, // 셀러
    { id: 129, weight: 14, min: 24, max: 28 }, // 잉어킹
    { id: 339, weight: 10, min: 24, max: 30 }, // 미꾸리
    { id: 535, weight: 8, min: 24, max: 30 }, // 동챙이
    { id: 422, weight: 8, min: 24, max: 30 }, // 깝질무
    { id: 271, weight: 8, min: 24, max: 30 }, // 로토스
  ],
  // 16 = 28번도로 작은 못(파도타기·낚시), 원작 28번도로 물 종(발챙이 계열·잉어킹)을 이웃 풀숲과 같은 Lv.36~44 로.
  16: [
    { id: 61, weight: 24, min: 36, max: 42 }, // 슈륙챙이
    { id: 62, weight: 8, min: 40, max: 44 }, // 강챙이
    { id: 129, weight: 20, min: 36, max: 40 }, // 잉어킹
    { id: 130, weight: 8, min: 38, max: 44 }, // 갸라도스
    { id: 119, weight: 10, min: 36, max: 44 }, // 왕콘치
    { id: 340, weight: 10, min: 36, max: 44 }, // 메깅
    { id: 536, weight: 10, min: 36, max: 42 }, // 두까비
    { id: 271, weight: 10, min: 36, max: 42 }, // 로토스
  ],
  // 17·18 = 은빛산 동굴 물(1층 못·폭포 아래·위), Lv.40~50. 18 은 아래에서 17 과 같은 표로 잇는다.
  17: [
    { id: 55, weight: 40, min: 40, max: 48 }, // 골덕
    { id: 42, weight: 30, min: 42, max: 50 }, // 골뱃
    { id: 118, weight: 20, min: 40, max: 46 }, // 콘치
    { id: 119, weight: 10, min: 44, max: 50 }, // ★왕콘치
    { id: 340, weight: 10, min: 40, max: 50 }, // 메깅
    { id: 550, weight: 10, min: 40, max: 50 }, // 배쓰나이
    { id: 349, weight: 2, min: 40, max: 46 }, // ★빈티나
    { id: 130, weight: 6, min: 40, max: 48 }, // 갸라도스
  ],
  // 19 = 몰타르산 위층 못, Lv.20~28.
  19: [
    { id: 54, weight: 40, min: 30, max: 34 }, // 고라파덕
    { id: 183, weight: 30, min: 30, max: 34 }, // 마릴
    { id: 41, weight: 20, min: 30, max: 32 }, // 주뱃
    { id: 118, weight: 10, min: 31, max: 35 }, // ★콘치
    { id: 339, weight: 10, min: 30, max: 34 }, // 미꾸리
    { id: 535, weight: 8, min: 30, max: 34 }, // 동챙이
    { id: 270, weight: 6, min: 30, max: 34 }, // 연꽃몬
    { id: 129, weight: 10, min: 30, max: 34 }, // 잉어킹
  ],
  // 20 = 몰타르산 지하 큰 못, Lv.22~32.
  20: [
    { id: 54, weight: 34, min: 32, max: 36 }, // 고라파덕
    { id: 183, weight: 26, min: 32, max: 36 }, // 마릴
    { id: 129, weight: 14, min: 32, max: 37 }, // 잉어킹
    { id: 60, weight: 16, min: 32, max: 36 }, // 발챙이
    { id: 61, weight: 10, min: 36, max: 38 }, // 슈륙챙이
    { id: 339, weight: 8, min: 32, max: 37 }, // 미꾸리
    { id: 536, weight: 6, min: 34, max: 38 }, // 두까비
    { id: 271, weight: 6, min: 32, max: 37 }, // 로토스
  ],
  // 21 = 어둠의동굴 1층 작은 못, Lv.6~12.
  21: [
    { id: 41, weight: 50, min: 14, max: 18 }, // 주뱃
    { id: 54, weight: 30, min: 14, max: 18 }, // 고라파덕
    { id: 183, weight: 20, min: 14, max: 18 }, // 마릴
    { id: 339, weight: 10, min: 14, max: 19 }, // 미꾸리
    { id: 535, weight: 10, min: 14, max: 19 }, // 동챙이
    { id: 129, weight: 14, min: 14, max: 19 }, // 잉어킹
    { id: 118, weight: 10, min: 14, max: 19 }, // 콘치
    { id: 72, weight: 8, min: 14, max: 19 }, // 왕눈해
  ],
  // 35번도로 서쪽 민물 연못. 낚시도 같은 표를 쓴다.
  26: [
    { id: 54, weight: 23, min: 20, max: 25 }, // 고라파덕
    { id: 60, weight: 21, min: 20, max: 24 }, // 발챙이
    { id: 129, weight: 16, min: 20, max: 24 }, // 잉어킹
    { id: 118, weight: 13, min: 20, max: 25 }, // 콘치
    { id: 194, weight: 8, min: 20, max: 24 }, // 우파
    { id: 339, weight: 9, min: 20, max: 24 }, // 미꾸리
    { id: 535, weight: 6, min: 20, max: 25 }, // 동챙이
    { id: 283, weight: 4, min: 20, max: 24 }, // 비구술
  ],
};
SEA_ENCOUNTERS[18] = SEA_ENCOUNTERS[17]!;
/** 같은 계정이 야생 전투를 연달아 시작하는 최소 간격(ms) */
type EncRow = { id: number; weight: number; min: number; max: number };
/**
 * 시간대 전용 출현(2026-12-09): 바깥 풀숲 표에 그 시간대에만 더해지는 종. 원작 HGSS 에서 시간대별로 나오는 종 기준 —
 * 밤(부우부·페이검·고오스·우파·뚜벅쵸·호호치쿠·아리아도스), 아침(레디바·꼬리선·메리프·레디안). 낮은 기본 표 그대로다.
 * 동굴·바다·낚시 표는 시간과 상관없다(원작과 같음). 3(산기슭·동굴)·4·6·11·13~15·17~20 도 동굴·바다 쪽이라 넣지 않았다.
 * 전설·환상 없음, 진화형은 진화 레벨 이상(apps/server/test/wild-tables.test.ts 가 기본 표와 합친 표를 검사한다).
 */
export const TIME_ENCOUNTERS: Record<number, { morning?: EncRow[]; night?: EncRow[] }> = {
  1: {
    morning: [
      { id: 165, weight: 10, min: 10, max: 14 }, // 레디바
      { id: 161, weight: 8, min: 10, max: 14 }, // 꼬리선
    ],
    night: [
      { id: 163, weight: 12, min: 10, max: 14 }, // 부우부
      { id: 167, weight: 10, min: 10, max: 14 }, // 페이검
    ],
  },
  2: {
    morning: [
      { id: 165, weight: 10, min: 16, max: 20 }, // 레디바
      { id: 161, weight: 8, min: 16, max: 20 }, // 꼬리선
    ],
    night: [
      { id: 163, weight: 12, min: 16, max: 20 }, // 부우부
      { id: 167, weight: 10, min: 16, max: 20 }, // 페이검
      { id: 92, weight: 8, min: 17, max: 21 }, // 고오스
    ],
  },
  5: {
    morning: [{ id: 166, weight: 10, min: 35, max: 41 }], // 레디안
    night: [
      { id: 164, weight: 12, min: 35, max: 42 }, // 노고치
      { id: 168, weight: 10, min: 35, max: 42 }, // 아리아도스
    ],
  },
  7: {
    morning: [{ id: 179, weight: 10, min: 11, max: 14 }], // 메리프
    night: [
      { id: 194, weight: 10, min: 11, max: 14 }, // 우파
      { id: 43, weight: 8, min: 11, max: 14 }, // 뚜벅쵸
    ],
  },
  8: {
    morning: [
      { id: 165, weight: 10, min: 16, max: 20 }, // 레디바
      { id: 161, weight: 8, min: 16, max: 20 }, // 꼬리선
    ],
    night: [
      { id: 163, weight: 12, min: 16, max: 20 }, // 부우부
      { id: 167, weight: 10, min: 16, max: 20 }, // 페이검
      { id: 92, weight: 8, min: 17, max: 21 }, // 고오스
      { id: 43, weight: 8, min: 16, max: 20 }, // 뚜벅쵸
    ],
  },
  9: {
    morning: [{ id: 165, weight: 10, min: 22, max: 26 }], // 레디바
    night: [
      { id: 163, weight: 12, min: 22, max: 26 }, // 부우부
      { id: 167, weight: 10, min: 22, max: 26 }, // 페이검
      { id: 92, weight: 8, min: 23, max: 26 }, // 고오스
    ],
  },
  10: {
    morning: [
      { id: 165, weight: 10, min: 26, max: 29 }, // 레디바
      { id: 166, weight: 8, min: 28, max: 31 }, // 레디안
    ],
    night: [
      { id: 164, weight: 12, min: 29, max: 31 }, // 노고치
      { id: 167, weight: 10, min: 26, max: 30 }, // 페이검
      { id: 92, weight: 8, min: 26, max: 30 }, // 고오스
    ],
  },
  27: {
    morning: [{ id: 415, weight: 20, min: 11, max: 14 }], // 세꿀버리
    night: [
      { id: 313, weight: 10, min: 11, max: 14 }, // 볼비트
      { id: 314, weight: 10, min: 11, max: 14 }, // 네오비트
    ],
  },
  12: {
    morning: [{ id: 166, weight: 10, min: 34, max: 40 }], // 레디안
    night: [
      { id: 164, weight: 12, min: 34, max: 40 }, // 노고치
      { id: 168, weight: 10, min: 34, max: 40 }, // 아리아도스
      { id: 93, weight: 8, min: 34, max: 40 }, // 고우스트
    ],
  },
  26: {
    morning: [{ id: 165, weight: 12, min: 20, max: 24 }], // 레디바
    night: [{ id: 163, weight: 12, min: 20, max: 24 }, { id: 167, weight: 10, min: 20, max: 24 }], // 부우부·페이검
  },
};

/**
 * 물 표(파도타기 바다·낚시) 전부의 시간대 전용 종(2026-12-09, 동굴 물 포함). 원작은 물 종에 시간 차이가 거의 없어 이 게임에서 정한 값이다:
 * 밤에는 불 밝히는 초라기(진화 Lv.27 부터는 랜턴파), 아침에는 총어(진화 Lv.25 부터는 대포무노). 레벨은 그 표의 레벨 범위를 따르고, 낮은 기본 표 그대로다.
 */
export function waterTimeExtra(base: EncRow[], period: TimePeriod): EncRow[] {
  if (period === "day" || base.length === 0) return [];
  const [basic, evolved, evoLevel] = period === "night" ? [170, 171, 27] : [223, 224, 25];
  const lo = Math.min(...base.map((e) => e.min));
  const hi = Math.max(...base.map((e) => e.max));
  const weight = Math.max(6, Math.round(base.reduce((t, e) => t + e.weight, 0) * 0.1));
  const out: EncRow[] = [];
  if (lo < evoLevel) out.push({ id: basic, weight, min: lo, max: Math.min(hi, evoLevel - 1) });
  if (hi >= evoLevel) out.push({ id: evolved, weight: Math.max(4, Math.round(weight * 0.7)), min: Math.max(lo, evoLevel), max: hi });
  return out;
}

const withWater = (base: EncRow[], period: TimePeriod): EncRow[] => {
  const extra = waterTimeExtra(base, period);
  return extra.length ? [...base, ...extra] : base;
};

/** 바다(파도타기) 표 + 그 시간대 전용 종. 표가 없으면 undefined. */
export function seaTable(section: number, period: TimePeriod): EncRow[] | undefined {
  const base = SEA_ENCOUNTERS[section];
  return base ? withWater(base, period) : undefined;
}

/** 풀숲 표 + 그 시간대 전용 종(낮은 기본 표 그대로). 표가 없는 구간이면 undefined. */
export function encounterTable(section: number, period: TimePeriod): EncRow[] | undefined {
  const base = ENCOUNTERS[section];
  if (!base) return undefined;
  const extra = period === "morning" ? TIME_ENCOUNTERS[section]?.morning : period === "night" ? TIME_ENCOUNTERS[section]?.night : undefined;
  return extra ? [...base, ...extra] : base;
}

export const MIN_ENCOUNTER_GAP_MS = 3000;
/** 야생·트레이너·관장 전투 경험치 배율. 원작 그대로 1배(2026-11-25: 3배가 시간 경험치(1/8 로 낮춤)·대전(1배)보다 너무 빨라 낮췄다). */
const EXP_MULT = 1;

export interface WildCtx {
  data: LoadedGameData;
  moves: LoadedMoveData;
  rng: Rng;
  now: () => number;
  /** 지금 시간대(서버 시계 기준, 하루 24분). 없으면 낮(시간대 전용 종 없음). */
  period?: () => TimePeriod;
}

interface Meta {
  section: number;
  creatureIds: string[];
  attempts: number;
  /** 트레이너 전투일 때만 */
  trainer?: { id: string; nameKo: string };
  /** 전설 포켓몬 전투일 때만(잡으면 그 계정에는 다시 나타나지 않는다) */
  legendary?: string;
}
interface Saved {
  state: BattleState;
  meta: Meta;
}
export interface Row {
  id: string;
  species_id: number;
  level: number;
  exp: number;
  cur_hp: number | null;
  moves_json: string | null;
  status: string | null;
}

const lastStart = new Map<string, number>();

/** 처음 아는 기술: 그 레벨까지 배우는 기술 중 가장 나중 4개. */
export function defaultMoves(moves: LoadedMoveData, speciesId: number, level: number): { moveId: number; pp: number; maxPp: number }[] {
  const learned: number[] = [];
  for (const [lv, id] of moves.learnsets[String(speciesId)] ?? []) {
    if (lv <= level && !learned.includes(id)) learned.push(id);
  }
  // 수록 범위 밖 종(이전에 얻은 개체)은 학습 목록이 없다: 몸통박치기만 쓰게 한다.
  if (learned.length === 0 && moves.moveById.has(33)) learned.push(33);
  return learned.slice(-4).map((id) => {
    const pp = moves.moveById.get(id)?.pp ?? 10;
    return { moveId: id, pp, maxPp: pp };
  });
}

export function playerMon(ctx: WildCtx, row: Row, creature: ReturnType<typeof toCreature>): Mon {
  const sp = ctx.data.speciesById.get(row.species_id)!;
  const own = row.moves_json ? (JSON.parse(row.moves_json) as { moveId: number; pp: number; maxPp: number }[]) : defaultMoves(ctx.moves, row.species_id, row.level);
  const stats = creature.stats;
  return makeMon({
    speciesId: row.species_id,
    nameKo: sp.nameKo,
    level: row.level,
    types: sp.types,
    stats,
    moves: own,
    hp: Math.min(stats.hp, row.cur_hp ?? stats.hp),
    status: (row.status as Mon["status"]) ?? null,
    shiny: creature.shiny === true,
    ...(creature.form ? { form: creature.form } : {}),
  });
}

/** wild 가 true 면 야생 상대로 1/100 로 이로치를 추첨한다(잡으면 그 값이 그대로 개체가 된다). 트레이너 팀은 이로치가 아니다. */
function enemyMon(ctx: WildCtx, speciesId: number, level: number, wild = false, form?: string): Mon {
  const sp = ctx.data.speciesById.get(speciesId)!;
  const iv = () => ctx.rng.int(32);
  const ivs: StatValues = { hp: iv(), atk: iv(), def: iv(), spa: iv(), spd: iv(), spe: iv() };
  const evs: StatValues = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
  return makeMon({
    speciesId,
    nameKo: sp.nameKo,
    level,
    types: sp.types,
    stats: calcStats(sp.baseStats, ivs, evs, level, undefined),
    moves: defaultMoves(ctx.moves, speciesId, level),
    shiny: wild && rollShiny((n) => ctx.rng.int(n)),
    ...(form ? { form } : {}),
  });
}

/** 포켓몬리그 포켓몬: 개체값 전부 31, 노력치 능력치마다 64, 강한 공격 기술로 짠 기술 4개. */
function leagueMon(ctx: WildCtx, speciesId: number, level: number): Mon {
  const sp = ctx.data.speciesById.get(speciesId)!;
  const ivs: StatValues = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
  const evs: StatValues = { hp: 64, atk: 64, def: 64, spa: 64, spd: 64, spe: 64 };
  return makeMon({ speciesId, nameKo: sp.nameKo, level, types: sp.types, stats: calcStats(sp.baseStats, ivs, evs, level, undefined), moves: leagueMoveset(ctx.moves, speciesId, level, sp.types) });
}

/** 상대 행동: 리그 전투면 예상 피해를 따져 고르고, 아니면 PP 남은 기술 중 무작위. */
function enemyAction(ctx: WildCtx, st: BattleState, data: Parameters<typeof runTurn>[2], smart: boolean, defender = st.sides[0].active): Action {
  const foe = st.sides[1];
  const eMon = foe.mons[foe.active]!;
  if (smart) return smartAction(eMon, st.sides[0].mons[defender]!, data, ctx.rng);
  const usable = eMon.moves.map((m, i) => (m.pp > 0 ? i : -1)).filter((i) => i >= 0);
  return { kind: "move", slot: usable.length > 0 ? usable[ctx.rng.int(usable.length)]! : 0 };
}
const isSmart = (s: Saved): boolean => !!s.meta.trainer && !!(trainerDef(s.meta.trainer.id)?.league || trainerDef(s.meta.trainer.id)?.fixed);

function pickEncounter(rng: Rng, section: number, sea = false, period: TimePeriod = "day") {
  const table = sea ? seaTable(section, period) : encounterTable(section, period);
  if (!table) throw new WildError(400, "invalid_section");
  return pickFrom(rng, table);
}

function pickFrom(rng: Rng, table: { id: number; weight: number; min: number; max: number }[]) {
  const total = table.reduce((s, e) => s + e.weight, 0);
  let r = rng.int(total);
  for (const e of table) {
    if (r < e.weight) return { id: e.id, level: e.min + rng.int(e.max - e.min + 1) };
    r -= e.weight;
  }
  return { id: table[0]!.id, level: table[0]!.min };
}

const load = (db: Database.Database, id: string): Saved | null => {
  const r = db.prepare(`SELECT state_json, meta_json FROM wild_battles WHERE account_id = ?`).get(id) as { state_json: string; meta_json: string } | undefined;
  return r ? { state: JSON.parse(r.state_json), meta: JSON.parse(r.meta_json) } : null;
};
const save = (db: Database.Database, id: string, s: Saved, now: number) => {
  // 도감: 지금 내보내진 상대 포켓몬을 "본 것"으로 기록한다(야생·트레이너·관장. 트레이너의 다음 마리는 저장될 때마다 이어서 기록된다).
  const foe = s.state.sides[1];
  const shown = foe.mons[foe.active];
  if (shown) markSeen(db, id, shown.speciesId, now);
  return db
    .prepare(
      `INSERT INTO wild_battles (account_id, state_json, meta_json, created_at_ms) VALUES (?, ?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET state_json = excluded.state_json, meta_json = excluded.meta_json`,
    )
    .run(id, JSON.stringify(s.state), JSON.stringify(s.meta), now);
};

export function monView(ctx: WildCtx, m: Mon, creatureId?: string): WildMonView {
  return {
    speciesId: m.speciesId,
    nameKo: m.nameKo,
    level: m.level,
    hp: m.hp,
    maxHp: m.stats.hp,
    status: m.status,
    ...(m.shiny ? { shiny: true } : {}),
    ...(m.form ? { form: m.form } : {}),
    ...(creatureId ? { creatureId } : {}),
    // 상대 기술 이름도 화면 문장("꼬렛의 몸통박치기!")에 필요해서 함께 보낸다.
    moves: m.moves.map((mv) => {
      const info = ctx.moves.moveById.get(mv.moveId);
      return { moveId: mv.moveId, identifier: info?.identifier ?? "struggle", cls: info?.damageClass ?? "physical", nameKo: info?.nameKo ?? "?", typeId: info?.typeId ?? 0, pp: mv.pp, maxPp: mv.maxPp, power: info?.power ?? null, accuracy: info?.accuracy ?? null };
    }),
  };
}

const BALLS = ["poke-ball", "great-ball", "ultra-ball", "master-ball"];
const HEAL_ITEMS: string[] = SHOP_ITEMS.filter((i) => (i.cat === "heal" || i.cat === "status") && !(i as { levelUp?: boolean }).levelUp).map((i) => i.id);

function view(db: Database.Database, accountId: string, ctx: WildCtx, s: Saved, result: WildBattleView["result"]): WildBattleView {
  const bag = bagCounts(db, accountId);
  const me = s.state.sides[0];
  const foe = s.state.sides[1];
  return {
    turn: s.state.turn,
    section: s.meta.section,
    player: me.mons.map((m, i) => monView(ctx, m, s.meta.creatureIds[i])),
    active: me.active,
    enemy: monView(ctx, foe.mons[foe.active]!),
    pending: s.state.pending.includes(0),
    ...(s.meta.trainer ? { trainer: { id: s.meta.trainer.id, nameKo: s.meta.trainer.nameKo, remaining: foe.mons.filter((m) => m.hp > 0).length, total: foe.mons.length } } : {}),
    balls: s.meta.trainer ? [] : BALLS.filter((b) => (bag[b] ?? 0) > 0).map((b) => ({ item: b, nameKo: SHOP_ITEMS.find((i) => i.id === b)?.nameKo ?? b, count: bag[b]! })),
    healItems: HEAL_ITEMS.filter((b) => (bag[b] ?? 0) > 0).map((b) => ({ item: b, nameKo: SHOP_ITEMS.find((i) => i.id === b)?.nameKo ?? b, count: bag[b]! })),
    result,
  };
}

export function getWild(db: Database.Database, ctx: WildCtx, accountId: string): WildResponse {
  const s = load(db, accountId);
  return { battle: s ? view(db, accountId, ctx, s, null) : null, events: [] };
}

/** sea 가 true 면 파도타기 중 바다 표(SEA_ENCOUNTERS)로 만난다. 파도타기 중인지·물 칸인지는 호출하는 쪽(라우트)이 서버 상태로 확인한다. */
export function startWild(db: Database.Database, ctx: WildCtx, accountId: string, section: unknown, sea = false, fixed?: { id: number; level: number; legendary?: string; form?: string }, fishTable?: { id: number; weight: number; min: number; max: number }[]): WildResponse {
  // fixed: 전설 포켓몬처럼 상대가 정해진 전투(출현표를 쓰지 않는다)
  if (!fixed && !fishTable && (typeof section !== "number" || !(sea ? SEA_ENCOUNTERS : ENCOUNTERS)[section])) throw new WildError(400, "invalid_section");
  return db.transaction(() => {
    if (load(db, accountId)) throw new WildError(409, "battle_active");
    const now = ctx.now();
    if (now - (lastStart.get(accountId) ?? 0) < MIN_ENCOUNTER_GAP_MS) throw new WildError(429, "too_soon");
    const ids = getLayout(db, accountId).party;
    if (ids.length === 0) throw new WildError(400, "no_party");
    const rows = ids.map((id) => db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as Row);
    const mons = rows.map((r) => playerMon(ctx, r, toCreature(ctx.data, r as never)));
    if (!mons.some((m) => m.hp > 0)) throw new WildError(400, "party_fainted");
    const enc = fixed ?? (fishTable ? pickFrom(ctx.rng, fishTable) : pickEncounter(ctx.rng, section as number, sea, ctx.period?.() ?? "day"));
    const st = newBattle(mons, [enemyMon(ctx, enc.id, enc.level, true, fixed?.form)]);
    const saved: Saved = { state: st, meta: { section: fishTable ? 0 : (section as number), creatureIds: ids, attempts: 0, ...(fixed?.legendary ? { legendary: fixed.legendary } : {}) } };
    lastStart.set(accountId, now);
    save(db, accountId, saved, now);
    return { battle: view(db, accountId, ctx, saved, null), events: [] };
  })();
}

const badgeCount = (db: Database.Database, id: string): number => (db.prepare(`SELECT COUNT(*) AS n FROM badges WHERE account_id = ?`).get(id) as { n: number }).n;

export function getTrainers(db: Database.Database, accountId: string): GymTrainersResponse {
  return {
    championRoadBadges: PLAZA.championRoadBadges,
    badges: (db.prepare(`SELECT badge_id FROM badges WHERE account_id = ? ORDER BY earned_at_ms, badge_id`).all(accountId) as { badge_id: string }[]).map((r) => r.badge_id),
    // 포켓몬리그는 도전 중인 연전에서 이긴 방만 합쳐 보낸다(league-*, 리그를 나가면 사라진다).
    defeated: [...(db.prepare(`SELECT trainer_id FROM trainer_defeats WHERE account_id = ? ORDER BY defeated_at_ms, trainer_id`).all(accountId) as { trainer_id: string }[]).map((r) => r.trainer_id), ...leagueDefeatedIds(db, accountId)],
    redOpen: redUnlocked(db, accountId),
  };
}

/** 체육관 트레이너·관장 전투를 시작한다(상대는 여러 마리, 팀은 가진 뱃지 수로 정한다). */
export function startTrainer(db: Database.Database, ctx: WildCtx, accountId: string, trainerId: unknown): WildResponse {
  const def = trainerDef(trainerId);
  if (!def) throw new WildError(400, "invalid_trainer");
  return db.transaction(() => {
    if (load(db, accountId)) throw new WildError(409, "battle_active");
    if (def.league) {
      // 포켓몬리그: 순서·도전 시작은 league_runs 가 기준(체육관과 달리 이긴 기록은 trainer_defeats 에 남지 않는다)
      try {
        leagueEnter(db, accountId, def.id, ctx.now());
      } catch (e) {
        if (e instanceof LeagueError) throw new WildError(e.status, e.code, e.extra);
        throw e;
      }
    } else if (def.fixed) {
      // 레드(이스터에그 ②): 포켓몬리그 우승 계정만, 몇 번이든 다시 싸울 수 있다(이긴 기록으로 막지 않는다).
      if (!redUnlocked(db, accountId)) throw new WildError(403, "not_unlocked");
    } else if (db.prepare(`SELECT 1 FROM trainer_defeats WHERE account_id = ? AND trainer_id = ?`).get(accountId, def.id)) throw new WildError(409, "already_defeated");
    if (!def.league && def.requires && !db.prepare(`SELECT 1 FROM trainer_defeats WHERE account_id = ? AND trainer_id = ?`).get(accountId, def.requires)) throw new WildError(409, "order_required", { needs: def.requires });
    const ids = getLayout(db, accountId).party;
    if (ids.length === 0) throw new WildError(400, "no_party");
    const rows = ids.map((id) => db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as Row);
    const mons = rows.map((r) => playerMon(ctx, r, toCreature(ctx.data, r as never)));
    if (!mons.some((m) => m.hp > 0)) throw new WildError(400, "party_fainted");
    const topLevel = Math.max(...rows.map((r) => r.level));
    const foes = teamFor(def, badgeCount(db, accountId), topLevel).map(([sp, lv]) => (def.league || def.fixed ? leagueMon(ctx, sp, lv) : enemyMon(ctx, sp, lv)));
    const saved: Saved = { state: newBattle(mons, foes), meta: { section: 0, creatureIds: ids, attempts: 0, trainer: { id: def.id, nameKo: def.nameKo } } };
    save(db, accountId, saved, ctx.now());
    return { battle: view(db, accountId, ctx, saved, null), events: [] };
  })();
}

/** 상대 트레이너의 앞 포켓몬이 쓰러졌으면 다음 마리를 자동으로 내보낸다(엔진의 switch 사건이 남는다). */
function autoSendOut(ctx: WildCtx, st: BattleState, data: Parameters<typeof runTurn>[2], events: unknown[]) {
  if (st.winner !== null || !st.pending.includes(1)) return;
  const foe = st.sides[1];
  const to = foe.mons.findIndex((m) => m.hp > 0);
  if (to < 0) return;
  events.push(...runTurn(st, [null, { kind: "switch", to }], data, ctx.rng));
}

/**
 * 낚시 출현(2026-11-24): 구간 이름 → 표. ④·⑤·쌍둥이섬 동굴은 바다 표(SEA_ENCOUNTERS)를 그대로 쓰고,
 * 광장·태초마을 연못과 ③ 동굴 웅덩이는 낮은 레벨의 짧은 표를 따로 둔다.
 */
export const FISHING_ENCOUNTERS: Record<string, { id: number; weight: number; min: number; max: number }[]> = {
  none: [
    { id: 129, weight: 45, min: 12, max: 18 }, // 잉어킹
    { id: 118, weight: 15, min: 12, max: 17 }, // 콘치
    { id: 60, weight: 15, min: 12, max: 17 }, // 발챙이
    { id: 116, weight: 10, min: 13, max: 18 }, // 쏘드라
    { id: 120, weight: 8, min: 13, max: 18 }, // 별가사리
    { id: 54, weight: 7, min: 13, max: 18 }, // 고라파덕
    { id: 270, weight: 8, min: 12, max: 18 }, // 연꽃몬
    { id: 339, weight: 8, min: 12, max: 18 }, // 미꾸리
    { id: 535, weight: 6, min: 12, max: 18 }, // 동챙이
  ],
  3: [
    { id: 129, weight: 35, min: 27, max: 33 }, // 잉어킹
    { id: 118, weight: 15, min: 28, max: 33 }, // 콘치
    { id: 61, weight: 12, min: 28, max: 33 }, // 슈륙챙이
    { id: 72, weight: 12, min: 28, max: 33 }, // 왕눈해
    { id: 116, weight: 10, min: 28, max: 33 }, // 쏘드라
    { id: 120, weight: 8, min: 28, max: 33 }, // 별가사리
    { id: 54, weight: 5, min: 28, max: 33 }, // 고라파덕
    { id: 130, weight: 3, min: 31, max: 35 }, // ★갸라도스
    { id: 339, weight: 8, min: 28, max: 33 }, // 미꾸리
    { id: 341, weight: 8, min: 28, max: 33 }, // 가재군
    { id: 456, weight: 6, min: 28, max: 33 }, // 형광어
    { id: 349, weight: 3, min: 28, max: 33 }, // ★빈티나
  ],
};
FISHING_ENCOUNTERS[8] = [
  // 연두 ② 32번도로: 원작 낚시 종 그대로(잉어킹이 대부분, 왕눈해, 드문 침바루), 레벨 Lv.8~20
  { id: 129, weight: 55, min: 16, max: 22 }, // 잉어킹
  { id: 72, weight: 37, min: 20, max: 26 }, // 왕눈해
  { id: 211, weight: 8, min: 24, max: 28 }, // ★침바루
  { id: 339, weight: 12, min: 16, max: 22 }, // 미꾸리
  { id: 270, weight: 10, min: 16, max: 21 }, // 연꽃몬
  { id: 535, weight: 8, min: 16, max: 22 }, // 동챙이
  { id: 341, weight: 6, min: 20, max: 26 }, // 가재군
];
FISHING_ENCOUNTERS[9] = [
  // 연두 ③ 알프의 유적 연못: 원작은 낚싯대별 발챙이·잉어킹. 이 게임은 낚싯대 구분이 없어 한 표로 합치고 연못 종을 더했다, Lv.10~20
  { id: 129, weight: 38, min: 20, max: 26 }, // 잉어킹
  { id: 60, weight: 24, min: 20, max: 25 }, // 발챙이
  { id: 194, weight: 14, min: 22, max: 26 }, // 우파
  { id: 118, weight: 10, min: 22, max: 26 }, // 콘치
  { id: 72, weight: 7, min: 24, max: 28 }, // ★왕눈해
  { id: 54, weight: 7, min: 24, max: 28 }, // ★고라파덕
  { id: 339, weight: 10, min: 20, max: 26 }, // 미꾸리
  { id: 535, weight: 8, min: 20, max: 26 }, // 동챙이
  { id: 422, weight: 6, min: 20, max: 26 }, // 깝질무
];
FISHING_ENCOUNTERS[10] = [
  // 연두 ④ 42번도로: 원작 낚시 종(콘치·잉어킹·왕콘치), Lv.10~25
  { id: 129, weight: 40, min: 21, max: 28 }, // 잉어킹
  { id: 118, weight: 45, min: 24, max: 31 }, // 콘치
  { id: 119, weight: 15, min: 29, max: 34 }, // ★왕콘치
  { id: 339, weight: 12, min: 24, max: 31 }, // 미꾸리
  { id: 341, weight: 8, min: 24, max: 31 }, // 가재군
  { id: 456, weight: 8, min: 24, max: 31 }, // 형광어
  { id: 422, weight: 8, min: 21, max: 31 }, // 깝질무
];
FISHING_ENCOUNTERS[11] = FISHING_ENCOUNTERS[10]!;
FISHING_ENCOUNTERS[13] = [
  // 연두 유니온동굴 1층·지하 1층: 원작 낚시 종(잉어킹이 대부분, 왕눈해·셀러·우파), Lv.10~16
  { id: 129, weight: 50, min: 18, max: 22 }, // 잉어킹
  { id: 194, weight: 20, min: 18, max: 22 }, // 우파
  { id: 72, weight: 16, min: 20, max: 24 }, // 왕눈해
  { id: 90, weight: 14, min: 20, max: 24 }, // 셀러
  { id: 339, weight: 10, min: 18, max: 22 }, // 미꾸리
  { id: 535, weight: 8, min: 18, max: 22 }, // 동챙이
  { id: 270, weight: 6, min: 18, max: 21 }, // 연꽃몬
];
FISHING_ENCOUNTERS[14] = [
  // 연두 유니온동굴 지하 2층: Lv.14~24
  { id: 129, weight: 40, min: 24, max: 28 }, // 잉어킹
  { id: 194, weight: 20, min: 24, max: 27 }, // 우파
  { id: 72, weight: 16, min: 25, max: 29 }, // 왕눈해
  { id: 90, weight: 12, min: 25, max: 29 }, // 셀러
  { id: 195, weight: 12, min: 28, max: 30 }, // 누오
  { id: 339, weight: 10, min: 24, max: 29 }, // 미꾸리
  { id: 535, weight: 8, min: 24, max: 30 }, // 동챙이
  { id: 422, weight: 8, min: 24, max: 30 }, // 깝질무
  { id: 341, weight: 6, min: 24, max: 30 }, // 가재군
];
FISHING_ENCOUNTERS.town = FISHING_ENCOUNTERS.none!;

/** 이 구간 이름의 낚시 표(없으면 null: 그 구간에는 낚시로 나오는 포켓몬이 없다). */
export function fishingTable(section: unknown, period: TimePeriod = "day"): { id: number; weight: number; min: number; max: number }[] | null {
  if (typeof section !== "string") return null;
  if (FISHING_ENCOUNTERS[section]) return withWater(FISHING_ENCOUNTERS[section]!, period);
  const n = Number(section);
  return Number.isInteger(n) ? (seaTable(n, period) ?? null) : null;
}

/** 쓰러뜨린 포켓몬의 경험치(원작 9세대식 보정 공식, 이 게임은 파티 전원에게 1배). */
export function expGain(baseExp: number, foeLevel: number, ownLevel: number, mult: number = EXP_MULT): number {
  const scaled = Math.floor((baseExp * foeLevel) / 5) * Math.pow((2 * foeLevel + 10) / (foeLevel + ownLevel + 10), 2.5);
  return (Math.floor(scaled) + 1) * mult;
}

/** 플레이어 대전 경험치 배율: 원작 그대로 1배(2026-11-24 결정, 야생도 2026-11-25 부터 1배). */
export const DUEL_EXP_MULT = 1;

/**
 * 쓰러뜨린 상대(foes)마다 그때의 레벨로 경험치를 계산해 이 포켓몬(row, 전투 중 모습 m)에 더한다. 레벨업하면 체력도 늘어난 최대 체력만큼 오른다.
 * DB 는 건드리지 않고 새 exp·level·hp 와 알림 사건(exp·levelup·learnable)을 돌려준다(호출자가 한 트랜잭션에서 저장).
 */
export function applyExp(ctx: WildCtx, row: Row, m: Mon, foes: Mon[], mult: number): { exp: number; level: number; hp: number; events: unknown[] } {
  const events: unknown[] = [];
  const sp = ctx.data.speciesById.get(row.species_id)!;
  let { exp, level } = row;
  let hp = m.hp;
  if (foes.length === 0) return { exp, level, hp, events };
  const cap = expForLevel(ctx.data, sp, MAX_LEVEL);
  const before = level;
  let gain = 0;
  for (const foe of foes) {
    const g = expGain(ctx.moves.baseExp?.[String(foe.speciesId)] ?? 50, foe.level, level, mult);
    gain += g;
    exp = Math.min(cap, exp + g);
    while (level < MAX_LEVEL && exp >= expForLevel(ctx.data, sp, level + 1)) level++;
  }
  events.push({ type: "exp", creatureId: row.id, nameKo: m.nameKo, amount: gain });
  if (level > before) {
    const oldMax = m.stats.hp;
    const c = toCreature(ctx.data, { ...row, level, exp } as never);
    if (hp > 0) hp += c.stats.hp - oldMax;
    events.push({ type: "levelup", creatureId: row.id, nameKo: m.nameKo, level });
    // 이번에 새로 떠올릴 수 있게 된 기술(배우는 레벨이 방금 오른 구간에 있는 것)
    const fresh = (ctx.moves.learnsets[String(row.species_id)] ?? []).filter(([lv]) => lv > before && lv <= level).length;
    if (fresh > 0) events.push({ type: "learnable", creatureId: row.id, nameKo: m.nameKo, count: fresh });
  }
  return { exp, level, hp, events };
}

function finishAndSave(db: Database.Database, ctx: WildCtx, accountId: string, s: Saved, result: WildBattleView["result"], events: unknown[]) {
  const me = s.state.sides[0].mons;
  const trainer = s.meta.trainer;
  // 야생은 이겼을 때만, 트레이너 전투는 지더라도 이미 쓰러뜨린 상대의 경험치를 준다.
  const foes = s.state.sides[1].mons.filter((f) => f.hp <= 0 && (result === "win" || (trainer && result === "lose")));
  const upd = db.prepare(`UPDATE creatures SET cur_hp = ?, moves_json = ?, status = ?, exp = ?, level = ? WHERE id = ?`);
  me.forEach((m, i) => {
    const id = s.meta.creatureIds[i]!;
    const row = db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as Row;
    const r = applyExp(ctx, row, m, foes, EXP_MULT);
    events.push(...r.events);
    const { exp, level, hp } = r;
    upd.run(hp, JSON.stringify(m.moves), m.status, exp, level, id);
  });
  if (result === "lose") {
    // 센터가 생기기 전까지는 전멸하면 바로 회복시켜 준다(원작의 "센터로 돌아가기").
    for (let i = 0; i < me.length; i++) {
      const id = s.meta.creatureIds[i]!;
      const row = db.prepare(`SELECT * FROM creatures WHERE id = ?`).get(id) as Row;
      const mv = defaultMoves(ctx.moves, row.species_id, row.level);
      const own = row.moves_json ? (JSON.parse(row.moves_json) as { moveId: number; pp: number; maxPp: number }[]) : mv;
      db.prepare(`UPDATE creatures SET cur_hp = NULL, status = NULL, moves_json = ? WHERE id = ?`).run(JSON.stringify(own.map((x) => ({ ...x, pp: x.maxPp }))), id);
    }
    events.push({ type: "wiped" });
  }
  if (result === "win" && trainer) grantTrainerReward(db, ctx, accountId, trainer.id, events);
  // 포켓몬리그에서 지거나 비기면 도전이 끝난다(일목부터 다시). 전멸 처리는 위의 기존 규칙을 따른다.
  if (result !== "win" && trainer && trainerDef(trainer.id)?.league) leagueReset(db, accountId);
  db.prepare(`DELETE FROM wild_battles WHERE account_id = ?`).run(accountId);
}

/** 트레이너 승리 기록과 관장 보상. 같은 트랜잭션 안에서 하고, 이미 기록이 있으면(재처리) 아무것도 주지 않는다. */
function grantTrainerReward(db: Database.Database, ctx: WildCtx, accountId: string, trainerId: string, events: unknown[]) {
  const def = trainerDef(trainerId);
  if (!def) return;
  const now = ctx.now();
  if (def.fixed) {
    redWin(db, accountId, now); // 레드: 보상 없이 기록만(같은 승리를 정산하는 이 함수는 전투 끝에 한 번만 불린다)
    return;
  }
  if (def.league) {
    // 포켓몬리그: 보상 없이 연전 진행만 기록한다(한 번만 올라간다)
    leagueWin(db, accountId, def.id, now);
    return;
  }
  if (db.prepare(`INSERT OR IGNORE INTO trainer_defeats (account_id, trainer_id, defeated_at_ms) VALUES (?, ?, ?)`).run(accountId, trainerId, now).changes !== 1) return;
  const L = def.leader ?? def.bonus;
  if (!L) return;
  if (def.leader) db.prepare(`INSERT OR IGNORE INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, ?, ?)`).run(accountId, def.leader.badge, now);
  db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(accountId, now);
  db.prepare(`UPDATE players SET input_balance = input_balance + ? WHERE id = ?`).run(L.input, accountId);
  // 비전머신은 몇 번이든 쓰는 물건이라 1개만 가진다. 기술머신 CD(tm-<번호>)는 1회용이라 가진 수에 더한다.
  const items = L.items.map((it) => {
    const cdId = cdMoveIdOf(it.item);
    if (cdId !== null) {
      addCd(db, accountId, cdId, it.qty);
      return { ...it, nameKo: ctx.moves.moveById.get(cdId)?.nameKo };
    }
    db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, 1) ON CONFLICT(account_id, item) DO UPDATE SET qty = 1`).run(accountId, it.item);
    return it;
  });
  events.push({ type: "reward", ...(def.leader ? { badge: def.leader.badge } : {}), input: L.input, items } satisfies TrainerRewardEvent);
}

export function actWild(db: Database.Database, ctx: WildCtx, accountId: string, action: unknown): WildResponse {
  return db.transaction(() => {
    const s = load(db, accountId);
    if (!s) throw new WildError(404, "no_battle");
    const a = (action ?? {}) as { kind?: string; slot?: unknown; to?: unknown; turn?: unknown; item?: unknown; target?: unknown };
    const st = s.state;
    if (typeof a.turn !== "number") throw new WildError(400, "invalid_action");
    if (a.turn !== st.turn) throw new WildError(409, "stale_turn");
    const me = st.sides[0];
    const foe = st.sides[1];
    const events: unknown[] = [];
    const trainer = s.meta.trainer;
    const battleData = { move: (id: number) => ctx.moves.moveById.get(id), typeChart: ctx.moves.typeChart };
    let result: WildBattleView["result"] = null;

    if (st.pending.includes(0)) {
      const to = a.to;
      if (a.kind !== "switch" || typeof to !== "number" || !Number.isInteger(to) || !me.mons[to] || me.mons[to]!.hp <= 0) throw new WildError(400, "invalid_action");
      events.push(...runTurn(st, [{ kind: "switch", to }, null], battleData, ctx.rng));
    } else if (a.kind === "item") {
      const item = a.item;
      const idx = a.target;
      if (typeof item !== "string" || !HEAL_ITEMS.includes(item) || typeof idx !== "number" || !Number.isInteger(idx) || !me.mons[idx]) throw new WildError(400, "invalid_action");
      const m = me.mons[idx]!;
      const r = applyItem(item, { hp: m.hp, maxHp: m.stats.hp, status: m.status });
      if (!r.ok) throw new WildError(400, r.reason);
      if (!useBagItem(db, accountId, item)) throw new WildError(400, "no_item");
      m.hp = r.hp;
      m.status = r.status as Mon["status"];
      events.push({ type: "item", item, index: idx, nameKo: m.nameKo, hp: r.hp, status: m.status, healed: r.healed, cured: r.cured, revived: r.revived } satisfies BattleEvent);
      events.push(...enemyOnly(ctx, st, battleData, isSmart(s)));
    } else if (a.kind === "ball") {
      if (trainer) throw new WildError(400, "trainer_battle");
      const item = a.item;
      if (typeof item !== "string" || !BALLS.includes(item)) throw new WildError(400, "invalid_action");
      if (!useBagItem(db, accountId, item)) throw new WildError(400, "no_ball");
      const target = foe.mons[foe.active]!;
      const rate = ctx.moves.captureRate?.[String(target.speciesId)] ?? 45;
      const r = throwBall(catchValue(target.stats.hp, target.hp, rate, BALL_MULTIPLIER[item]!, target.status), ctx.rng);
      events.push({ type: "ball", item } satisfies BattleEvent, { type: "shake", times: r.shakes } satisfies BattleEvent);
      if (r.caught) {
        const id = insertCreature(db, ctx.data, accountId, target.speciesId, "wild", (n) => ctx.rng.int(n), ctx.now(), target.level, target.shiny === true, target.form ?? null);
        const placed = db.prepare(`SELECT party_slot FROM creatures WHERE id = ?`).get(id) as { party_slot: number | null };
        events.push({ type: "caught", speciesId: target.speciesId, nameKo: target.nameKo, toBox: placed.party_slot === null } satisfies BattleEvent);
        // 전설 포켓몬을 잡았으면 기록한다(같은 트랜잭션, 다시 나타나지 않는다)
        if (s.meta.legendary) db.prepare(`INSERT OR IGNORE INTO legendary_caught (account_id, legendary_id, caught_at_ms) VALUES (?, ?, ?)`).run(accountId, s.meta.legendary, ctx.now());
        result = "caught";
      } else {
        events.push({ type: "broke" } satisfies BattleEvent);
        events.push(...enemyOnly(ctx, st, battleData, false));
      }
    } else if (a?.kind === "run") {
      if (trainer) throw new WildError(400, "trainer_battle");
      s.meta.attempts++;
      const ps = speedOf(me.mons[me.active]!);
      const es = Math.max(1, speedOf(foe.mons[foe.active]!));
      const f = Math.floor((ps * 128) / es) + 30 * s.meta.attempts;
      const ok = ps >= es || f > 255 || ctx.rng.int(256) < f;
      events.push({ type: "run", ok } satisfies BattleEvent);
      if (ok) result = "fled";
      else events.push(...enemyOnly(ctx, st, battleData, false));
    } else if (a?.kind === "move" || a?.kind === "switch") {
      let pa: Action;
      if (a.kind === "move") {
        const slot = a.slot;
        if (typeof slot !== "number" || !Number.isInteger(slot) || !me.mons[me.active]!.moves[slot]) throw new WildError(400, "invalid_action");
        pa = { kind: "move", slot };
        // 교환받은 포켓몬이 뱃지 수에 따른 레벨 한도를 넘으면 말을 안 들을 수 있다(자고 있는 동안은 엔진이 처리한다).
        const mine = me.mons[me.active]!;
        if (mine.status !== "slp") {
          const cid = s.meta.creatureIds[me.active];
          const tradedRow = cid ? (db.prepare(`SELECT traded FROM creatures WHERE id = ?`).get(cid) as { traded: number } | undefined) : undefined;
          if (tradedRow?.traded === 1 && disobeys(mine.level, obedienceCap(badgeCount(db, accountId)), ctx.rng)) pa = { kind: "disobey", result: pickDisobeyKind(ctx.rng) };
        }
      } else {
        const to = a.to;
        if (typeof to !== "number" || !Number.isInteger(to) || !me.mons[to] || me.mons[to]!.hp <= 0 || to === me.active) throw new WildError(400, "invalid_action");
        pa = { kind: "switch", to };
      }
      // 교체·기술 행동 뒤 상대 행동(교체해 나온 포켓몬이 상대가 되므로 행동은 이 시점에 고른다)
      const ea: Action = enemyAction(ctx, st, battleData, isSmart(s), pa.kind === "switch" ? pa.to : me.active);
      events.push(...runTurn(st, [pa, ea], battleData, ctx.rng));
    } else throw new WildError(400, "invalid_action");

    if (trainer) autoSendOut(ctx, st, battleData, events);
    if (st.winner !== null) result = st.winner === 0 ? "win" : st.winner === 1 ? "lose" : "draw";
    if (result) {
      finishAndSave(db, ctx, accountId, s, result, events);
      const reward = events.find((e) => (e as { type?: string }).type === "reward");
      const balance = reward ? (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(accountId) as { b: number }).b : undefined;
      return { battle: view(db, accountId, ctx, s, result), events, ...(balance !== undefined ? { balance } : {}) };
    }
    save(db, accountId, s, ctx.now());
    return { battle: view(db, accountId, ctx, s, null), events };
  })();
}

/** 도망에 실패한 턴: 상대만 공격한다. */
function enemyOnly(ctx: WildCtx, st: BattleState, data: Parameters<typeof runTurn>[2], smart: boolean): BattleEvent[] {
  return runTurn(st, [null, enemyAction(ctx, st, data, smart)], data, ctx.rng);
}
