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
  trustProxy: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const rawDb = env.DB_PATH ?? "data/game.db";
  const rawGd = env.GAMEDATA_PATH ?? "data/generated/gamedata.json";
  const rawBox = Number(env.BOX_INTERVAL_MS);
  return {
    port: Number(env.PORT ?? DEFAULT_SERVER_PORT),
    host: env.HOST ?? "127.0.0.1",
    dbPath: rawDb === ":memory:" || path.isAbsolute(rawDb) ? rawDb : path.resolve(REPO_ROOT, rawDb),
    gamedataPath: path.isAbsolute(rawGd) ? rawGd : path.resolve(REPO_ROOT, rawGd),
    trustProxy: env.TRUST_PROXY === "1",
    boxIntervalMs: Number.isFinite(rawBox) && rawBox >= 1000 ? Math.floor(rawBox) : DEFAULT_BOX_INTERVAL_MS,
  };
}
