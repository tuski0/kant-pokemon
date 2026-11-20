import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_BOX_INTERVAL_MS, DEFAULT_SERVER_PORT } from "@kant/shared";

const here = path.dirname(fileURLToPath(import.meta.url));
/** 저장소 루트 (apps/server/src 기준 세 단계 위) */
export const REPO_ROOT = path.resolve(here, "../../..");

export interface Config {
  port: number;
  host: string;
  dbPath: string;
  gamedataPath: string;
  boxIntervalMs: number;
  /** 앱 업데이트 파일 폴더(UPDATES_PATH, 기본 data/updates) */
  updatesPath: string;
  /** 업데이트 파일 주소 기준(UPDATES_BASE_URL, 선택) */
  updatesBaseUrl: string | null;
  trustProxy: boolean;
  /** CORS 허용 출처. null 이면 CORS 헤더를 보내지 않는다. */
  corsOrigin: string | null;
}

/** CORS_ORIGIN 이 있으면 그 값, 운영(NODE_ENV=production)에서 없으면 null, 개발 기본은 * */
export function resolveCorsOrigin(env: NodeJS.ProcessEnv): string | null {
  const v = env.CORS_ORIGIN?.trim();
  if (v) return v;
  return env.NODE_ENV === "production" ? null : "*";
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const rawDb = env.DB_PATH ?? "data/game.db";
  const rawGd = env.GAMEDATA_PATH ?? "data/generated/gamedata.json";
  const rawUp = env.UPDATES_PATH ?? "data/updates";
  const rawBox = Number(env.BOX_INTERVAL_MS);
  return {
    port: Number(env.PORT ?? DEFAULT_SERVER_PORT),
    host: env.HOST ?? "127.0.0.1",
    dbPath: rawDb === ":memory:" || path.isAbsolute(rawDb) ? rawDb : path.resolve(REPO_ROOT, rawDb),
    gamedataPath: path.isAbsolute(rawGd) ? rawGd : path.resolve(REPO_ROOT, rawGd),
    updatesPath: path.isAbsolute(rawUp) ? rawUp : path.resolve(REPO_ROOT, rawUp),
    updatesBaseUrl: env.UPDATES_BASE_URL?.trim() || null,
    trustProxy: env.TRUST_PROXY === "1",
    corsOrigin: resolveCorsOrigin(env),
    boxIntervalMs: Number.isFinite(rawBox) && rawBox >= 1000 ? Math.floor(rawBox) : DEFAULT_BOX_INTERVAL_MS,
  };
}
