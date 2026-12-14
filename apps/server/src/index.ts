import path from "node:path";
import { loadGameData, loadMoveData, type LoadedGameData, type LoadedMoveData } from "@kant/gamedata";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { backfillDexPrevos, backfillDexPrevosGen2 } from "./dex.js";
import { openDb, runMigrations } from "./db/index.js";

const config = loadConfig();
const db = openDb(config.dbPath);
const ran = runMigrations(db);
let gameData: LoadedGameData | null = null;
try {
  gameData = loadGameData(config.gamedataPath);
} catch {
  gameData = null;
}
const dexFixed = backfillDexPrevos(db, gameData);
const dexFixedGen2 = backfillDexPrevosGen2(db, gameData);
let moveData: LoadedMoveData | null = null;
try {
  moveData = loadMoveData(path.join(path.dirname(config.gamedataPath), "movedata.json"));
} catch {
  moveData = null;
}
const forced = process.env.KANT_FORCE_PERIOD;
const periodOverride = forced === "morning" || forced === "day" || forced === "night" ? forced : undefined;
const forcedEvent = process.env.KANT_FORCE_EVENT;
const eventOverride = forcedEvent === "christmas" || forcedEvent === "newyear" ? forcedEvent : undefined;
const forcedBall = process.env.KANT_FORCE_RAREBALL;
const rareBallForce = forcedBall === "candy" || forcedBall === "master" ? forcedBall : undefined;
const app = buildApp(db, { periodOverride, eventOverride, rareBallForce, gameData, moveData, boxIntervalMs: config.boxIntervalMs, trustProxy: config.trustProxy, corsOrigin: config.corsOrigin, updatesDir: config.updatesPath, updatesBaseUrl: config.updatesBaseUrl, spritesDir: path.join(path.dirname(config.gamedataPath), "sprites-bw"), iconsDir: path.join(path.dirname(config.gamedataPath), "icons"), trainersDir: path.join(path.dirname(config.gamedataPath), "trainers"), followDir: path.join(path.dirname(config.gamedataPath), "follow"), audioDir: path.join(path.dirname(config.gamedataPath), "audio"), fieldDir: path.join(path.dirname(config.gamedataPath), "walk") });
if (!gameData) app.log.warn({ gamedataPath: config.gamedataPath }, "게임 데이터가 없습니다. pnpm data:fetch를 실행하세요");

app.log.info({ dbPath: config.dbPath, migrationsApplied: ran, dexPrevoBackfilled: dexFixed, dexPrevoBackfilledGen2: dexFixedGen2 }, "database ready");

const shutdown = async () => {
  await app.close();
  db.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: config.port, host: config.host });
