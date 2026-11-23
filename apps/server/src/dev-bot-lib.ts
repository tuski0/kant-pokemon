import { TRAINERS, type PresenceDir } from "@kant/shared";

/** 개발용 봇의 순수 로직(인자 해석, 로컬 주소 검사, 걷기 경로). 네트워크·DB 는 dev-bot.ts 에 있다. */
export const DEFAULT_SERVER_URL = "http://127.0.0.1:3001";
/** 월드 시작 칸(81,158)의 한 칸 옆 */
export const DEFAULT_X = 82;
export const DEFAULT_Y = 158;
export const DEFAULT_WALK_TILES = 6;

export interface BotOptions {
  server: string;
  x: number;
  y: number;
  walk: boolean;
  tiles: number;
  trainer: string;
  allowRemote: boolean;
  /** 친구 창 흔들기 시험: 쉬었다 치는 입력 신호를 0.5초마다 보낸다(대표 포켓몬이 있는 봇이 된다). */
  keys: boolean;
}

export function isLocalUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  } catch {
    return false;
  }
}

/** 오류면 문자열(사용자에게 보여 줄 메시지)을 돌려준다. */
export function parseArgs(argv: string[]): BotOptions | string {
  const o: BotOptions = {
    server: DEFAULT_SERVER_URL,
    x: DEFAULT_X,
    y: DEFAULT_Y,
    walk: false,
    tiles: DEFAULT_WALK_TILES,
    trainer: TRAINERS[0].id,
    allowRemote: false,
    keys: false,
  };
  const intArg = (name: string, v: string | undefined, min: number, max: number): number | string => {
    const n = Number(v);
    return v !== undefined && Number.isInteger(n) && n >= min && n <= max ? n : `${name} 값은 ${min}~${max} 정수여야 합니다.`;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--") continue;
    if (a === "--walk") o.walk = true;
    else if (a === "--allow-remote") o.allowRemote = true;
    else if (a === "--keys") o.keys = true;
    else if (a === "--server" || a === "--trainer") {
      const v = argv[++i];
      if (!v) return `${a} 값이 없습니다.`;
      if (a === "--server") o.server = v;
      else if (TRAINERS.some((t) => t.id === v)) o.trainer = v;
      else return `--trainer 는 ${TRAINERS.map((t) => t.id).join(", ")} 중 하나여야 합니다.`;
    } else if (a === "--x" || a === "--y" || a === "--tiles") {
      const r = intArg(a, argv[++i], a === "--tiles" ? 2 : 0, a === "--tiles" ? 40 : 511);
      if (typeof r === "string") return r;
      if (a === "--x") o.x = r;
      else if (a === "--y") o.y = r;
      else o.tiles = r;
    } else return `알 수 없는 옵션: ${a}`;
  }
  if (!o.allowRemote && !isLocalUrl(o.server)) {
    return "로컬 서버(localhost, 127.0.0.1, [::1])에만 붙을 수 있습니다. 다른 주소는 --allow-remote 가 필요합니다.";
  }
  if (o.x + (o.walk ? o.tiles - 1 : 0) > 511) return "걷는 구간이 지도 끝(511)을 넘습니다.";
  return o;
}

/** 시작 칸에서 오른쪽으로 tiles-1 칸 갔다가 돌아오는 것을 반복하는 경로의 index 번째 칸. */
export function walkStep(x0: number, tiles: number, index: number): { x: number; dir: PresenceDir } {
  const period = (tiles - 1) * 2;
  const k = index % period;
  if (k < tiles - 1) return { x: x0 + k + 1, dir: "right" };
  return { x: x0 + (period - k - 1), dir: "left" };
}

/** `--keys` 봇이 tick 번째(0.5초마다) 보내는 입력 횟수: 3초 치고 2초 쉬는 것을 반복한다. 0 이면 보내지 않는다. */
export const KEY_BURST = [2, 4, 5, 3, 6, 1, 0, 0, 0, 0] as const;
export function keyBurst(tick: number): number {
  return KEY_BURST[tick % KEY_BURST.length]!;
}
