// 이스터에그 ⑤ 희귀 아이템볼(2026-12-14): 바깥·동굴 구간(실내 건물 제외)에 들어설 때마다 3% 로 나에게만 보이는 아이템볼이 근처 빈 칸에 나타난다.
// 계정당 KST 하루 최대 한 번, 구간을 나가면 사라진다. 내용(이상한사탕 90% · 마스터볼 10%)은 주울 때까지 앱에 알려 주지 않는다.
export const RAREBALL_ROLL_PATH = "/rareball/roll";
export const RAREBALL_PICK_PATH = "/rareball/pick";
/** 구간에 들어설 때 나올 확률(%) */
export const RAREBALL_PERCENT = 3;
/** 나왔을 때 이상한사탕일 확률(%), 나머지는 마스터볼 */
export const RAREBALL_CANDY_PERCENT = 90;
/** 나타나는 칸: 내 자리에서 걸어서 이 걸음 수 이내(너무 붙지 않게 최소 2걸음) */
export const RAREBALL_MIN_STEPS = 2;
export const RAREBALL_MAX_STEPS = 5;
/** 줍을 때 내 위치와 볼 칸 사이에 허용하는 거리(맨해튼, 열매나무와 같이 칸 보고가 늦을 수 있어 넉넉히) */
export const RAREBALL_RANGE = 2;

/** 지금 나에게 보이는 볼. 내용은 없다. x·y 는 월드 칸 좌표. */
export interface RareBall {
  id: string;
  x: number;
  y: number;
}
export interface RareBallRollResponse {
  ball: RareBall | null;
}
export interface RareBallPickResponse {
  ok: true;
  item: string;
  nameKo: string;
  qty: number;
  /** 이미 주운 볼을 다시 요청했을 때(재전송): 지급은 한 번뿐이다 */
  already?: boolean;
}
