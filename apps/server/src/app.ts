import websocket from "@fastify/websocket";
import { registerUpdates } from "./updates.js";
import { Presence } from "./presence.js";
import { loadPresenceWorld, resumeSeafoamShore } from "./fieldPosition.js";
import { KeyRelay } from "./keyrelay.js";
import { FlyError, VisitTracker, flyTo, loadFlyWorld } from "./fly.js";
import { FieldMoveError, fieldMove } from "./fieldMove.js";
import { SurfState, loadSurfWorld } from "./surf.js";
import { loadRockClimbWorld, rockClimbCheck } from "./rockClimb.js";
import { caughtLegendaries, loadLegendaries, startLegendary } from "./legendary.js";
import { loadBerries, pickBerry, pickedToday } from "./berries.js";
import { claimDevroomCertificate } from "./devroom.js";
import { getTreasure, loadTreasureCells, searchTreasure } from "./treasure.js";
import { loadRareBallWorld, pickRareBall, rollRareBall, type RareBallForce } from "./rareball.js";
import { claimEventGift, currentEvent, loadEventNpcCell } from "./events.js";
import { alphHiddenSpots, interiorSpots, loadPickups, takenPickups, takePickup } from "./pickups.js";
import { AlphError, openHiddenRoom, pickHallUnown, solvePuzzle, solvedPuzzles } from "./alph.js";
import { ROCK_ENCOUNTER, RockTickets } from "./rockSmash.js";
import { DuelError, DuelManager } from "./duel.js";
import { TradeError, TradeManager } from "./trade.js";
import { WildError, actWild, fishingTable, getTrainers, getWild, startTrainer, startWild, type WildCtx } from "./wild.js";
import { ShopError, bagCounts, buyItem, getShop, ownedItems } from "./shop.js";
import { CenterError, healParty } from "./center.js";
import { hallList, isLeagueTrainer, leagueActiveAccounts, leagueFinish, leagueReset } from "./league.js";
import { BagError, useItemOn } from "./bag.js";
import { grantTimeExp } from "./timeexp.js";
import { buildRoster } from "./roster.js";
import { claimDexReward, DEX_PATH, DEX_REWARD_PATH, DexRewardError, getDex } from "./dex.js";
import { EvolveError, evolveCreature, listEvolutions, optionsFor } from "./evolution.js";
import { MovesError, cdTargets, getMoves, hmTargets, learnMove, listCds, teachCd, teachHm } from "./moves.js";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import {
  ADMIN_ACCOUNTS_PATH,
  ADMIN_INVITES_PATH,
  AUTH_LOGIN_PATH,
  AUTH_RESET_PASSWORD_PATH,
  AUTH_SIGNUP_PATH,
  AUTH_LOGOUT_PATH,
  AUTH_ME_PATH,
  CREATURES_PATH,
  BOX_PATH,
  BOX_OPEN_PATH,
  EGG_HATCH_PATH,
  type EggHatchRequest,
  type EggHatchResponse,
  INVENTORY_PATH,
  type BoxOpenRequest,
  type BoxOpenResponse,
  type InventoryResponse,
  HEALTH_PATH,
  TOWN_PATH,
  GIFT_STARTER_PATH,
  GIFT_STARTER_CHOOSE_PATH,
  type GiftResponse,
  TOWNS_PATH,
  FLY_PATH,
  FIELD_MOVE_PATH,
  BERRIES_PATH,
  BERRY_IDS,
  BERRY_PICK_PATH,
  PICKUPS_PATH,
  ALPH_PUZZLES_PATH,
  ALPH_PUZZLE_SOLVE_PATH,
  ALPH_HIDDEN_OPEN_PATH,
  PICKUP_TAKE_PATH,
  DEFAULT_BOX_INTERVAL_MS,
  type BoxResponse,
  type TownSelectRequest,
  type TownSelectResponse,
  type TownsResponse,
  STARTER_CHOOSE_PATH,
  STARTER_PATH,
  STARTER_REROLL_PATH,
  type CreaturesResponse,
  type CreatureMoveRequest,
  type CreatureRepresentativeRequest,
  CREATURES_MOVE_PATH,
  CREATURES_REPRESENTATIVE_PATH,
  type StarterChooseRequest,
  type StarterChooseResponse,
  type StarterResponse,
  INPUT_BALANCE_PATH,
  INPUT_SYNC_PATH,
  ACTIONS_PATH,
  ACTIONS_STATE_PATH,
  type ActionRequest,
  type ActionsStateResponse,
  WS_AUTH_TIMEOUT_MS,
  WS_CLOSE_SESSION_INVALID,
  WS_PATH,
  WS_PING_INTERVAL_MS,
  type WsClientMessage,
  type AdminAccountItem,
  type HealthResponse,
  type InviteCreateResponse,
  type InviteListItem,
  type ResetCodeResponse,
  type ResetPasswordRequest,
  type SignupRequest,
  type InputBalanceResponse,
  type LoginRequest,
  type LoginResponse,
  type MeResponse,
  type InputSyncRequest,
  type InputSyncResponse,
  CHAT_DM_PATH,
  CHAT_DMS_PATH,
  CHAT_GLOBAL_PATH,
  CHAT_GLOBAL_READ_PATH,
  CHAT_PLAYERS_PATH,
  type ChatReadRequest,
  type ChatSendRequest,
  TRAINER_PATH,
  SHOP_BUY_PATH,
  SHOP_PATH,
  EVOLUTIONS_PATH,
  WILD_ACTION_PATH,
  TRADE_PATH,
  TRADE_INVITE_PATH,
  TRADE_ACCEPT_PATH,
  TRADE_DECLINE_PATH,
  TRADE_CANCEL_PATH,
  TRADE_OFFER_PATH,
  TRADE_CONFIRM_PATH,
  DUEL_PATH,
  DUEL_INVITE_PATH,
  DUEL_ACCEPT_PATH,
  DUEL_DECLINE_PATH,
  DUEL_CANCEL_PATH,
  DUEL_ACTION_PATH,
  DUEL_FORFEIT_PATH,
  DUEL_READY_PATH,
  WILD_PATH,
  WILD_FISH_PATH,
  WILD_START_PATH,
  LEGENDARIES_PATH,
  LEGENDARY_START_PATH,
  GYM_TRAINERS_PATH,
  GYM_TRAINER_START_PATH,
  TRAINER_NAME_PATH,
  TRAINER_NAME_CHECK_PATH,
  validateTrainerName,
  type TrainerNameResponse,
  type TrainerNameSetRequest,
  type TrainerNameCheckResponse,
  TRAINERS,
  isTrainerId,
  isValidForm,
  SHOP_ITEMS,
  HALL_PATH,
  HALL_FINISH_PATH,
  type TrainerId,
  type TrainerOption,
  type TrainerResponse,
  type TrainerSetRequest,
  TIME_PATH,
  timePeriodAt,
  DEVROOM_CERT_PATH,
  TREASURE_PATH,
  TREASURE_SEARCH_PATH,
  RAREBALL_PICK_PATH,
  RAREBALL_ROLL_PATH,
  EVENT_GIFT_PATH,
  type EventKind,
  type TimePeriod,
  type TimeResponse,
} from "@kant/shared";
import { schemaVersion } from "./db/index.js";
import { authenticate, authenticateToken, login, logout, readBearer, requireRole } from "./accounts.js";
import { deleteAccount } from "./account-delete.js";
import { createInvite, issueResetCode, listAccounts, listInvites, resetPassword, signup } from "./invites.js";
import { applyInputBatch, getBalance } from "./inputs.js";
import { claimGift, getGift } from "./gift.js";
import { chooseStarter, cryptoRandomInt, getStarter, listCreatures, rerollStarter, StarterError, type RandomInt } from "./starter.js";
import { checkAttemptLimit, recordAttemptFailure } from "./auth-attempts.js";
import { WsRegistry } from "./ws-registry.js";
import { moveCreature, PartyError, setRepresentative } from "./party.js";
import { ActionError, getLastSeq, isActionKind, processAction, validateActionPayload } from "./actions.js";
import { BoxOpenError, effectiveTown, getEggs, openBox } from "./box-open.js";
import { HatchError, hatchEgg } from "./hatch.js";
import { BoxTimer, realClock, type Clock } from "./box.js";
import {
  ChatError,
  cleanupChat,
  listChatPlayers,
  listDm,
  listDmConversations,
  listGlobal,
  markDmRead,
  markGlobalRead,
  onlinePlayerIds,
  sendDm,
  sendGlobal,
} from "./chat.js";


/** 포켓몬 그림 파일 이름 "<번호>.<ext>" 또는 모양 붙은 "<번호>-<모양>.<ext>"(안농 글자)를 읽는다. 맞지 않으면 null.
 *  files 는 먼저 찾아볼 이름 순서: 모양 그림, 없으면 같은 종의 기본 그림(옛 데이터 폴더에도 그림이 나오게). */
function spriteFileNames(file: string, ext: "png" | "gif", maxId = 1025): string[] | null {
  const m = /^(\d{1,4})(?:-([a-z]{1,12}))?\.(png|gif)$/.exec(file);
  if (!m || m[3] !== ext) return null;
  const id = Number(m[1]);
  if (id < 1 || id > maxId) return null;
  if (m[2] === undefined) return [`${id}.${ext}`];
  if (!isValidForm(id, m[2])) return null;
  return [`${id}-${m[2]}.${ext}`, `${id}.${ext}`];
}
const firstExisting = (dir: string | null, sub: string[], names: string[] | null): string | null => {
  if (!dir || !names) return null;
  for (const n of names) {
    const p = path.join(dir, ...sub, n);
    if (fs.existsSync(p)) return p;
  }
  return null;
};

export interface BuildAppOptions {
  /** WebSocket 연결 후 auth 메시지를 기다리는 시간(테스트에서 줄인다). */
  wsAuthTimeoutMs?: number;
  /** 서버가 ping 프레임을 보내는 간격(테스트에서 줄인다). */
  wsPingIntervalMs?: number;
  /** 게임 데이터. 없으면(null/생략) 스타팅·보유 API 는 503 gamedata_missing. */
  gameData?: LoadedGameData | null;
  /** 전투용 기술·학습 목록·상성표(movedata.json). 없으면 야생 전투 API 가 503 */
  moveData?: LoadedMoveData | null;
  /** 스프라이트 PNG 폴더. 없으면 /sprites 는 404. */
  spritesDir?: string | null;
  iconsDir?: string | null;
  /** 트레이너 정면 그림 폴더(<id>.png, professor.png). */
  trainersDir?: string | null;
  /** HGSS 데리고 걷는 포켓몬 그림 폴더(<번호>.png, 1~493, 정면 정지 자세). 대표·친구 창이 쓴다. */
  followDir?: string | null;
  /** 울음소리·배경음악 폴더(audio/cries/<id>.ogg, audio/bgm/battle.mp3) */
  audioDir?: string | null;
  /** 필드 걷기 출력물 폴더(pnpm field:walk 가 만든다). 없으면 /field 는 404. */
  fieldDir?: string | null;
  /** 앱 업데이트 파일 폴더(manifest.json + 설치 파일). 없으면 /updates 는 204·404. */
  updatesDir?: string | null;
  /** 업데이트 파일 주소의 기준(없으면 요청의 호스트). 예: https://kant-pokemon.duckdns.org */
  updatesBaseUrl?: string | null;
  /** 난수 주입(테스트용). 기본은 crypto.randomInt. */
  rng?: RandomInt;
  /** 상자 지급 간격(ms). 기본 20분. */
  boxIntervalMs?: number;
  /** 시간 원천·타이머 주입(테스트용). 기본은 실제 시계. */
  clock?: Clock;
  /** true 면 X-Forwarded-For 의 IP 를 쓴다(리버스 프록시 뒤). 기본 꺼짐. */
  trustProxy?: boolean;
  /** CORS 허용 출처. 기본 "*"(개발용), null 이면 CORS 헤더를 보내지 않는다. */
  corsOrigin?: string | null;
  /** 시간대를 고정한다(시험·화면 확인용, 환경 변수 KANT_FORCE_PERIOD). 기본은 서버 한국 시간. */
  periodOverride?: TimePeriod;
  /** 이벤트를 고정한다(시험·화면 확인용, 환경 변수 KANT_FORCE_EVENT). 기본은 서버 한국 시간 날짜. */
  eventOverride?: EventKind | null;
  /** 희귀 아이템볼을 고정한다(시험·화면 확인용, 환경 변수 KANT_FORCE_RAREBALL): 확률 100%·그 내용·하루 제한 무시. */
  rareBallForce?: RareBallForce | null;
}

export interface BuiltApp extends FastifyInstance {
  wsRegistry: WsRegistry;
  boxTimer: BoxTimer;
}

const CHAT_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
/** 대표 포켓몬을 바꿀 수 있는 요청 뒤 친구 목록을 다시 보내기까지 기다리는 시간(ms). */
const ROSTER_SOON_MS = 300;
const FIELD_FILES: Record<string, string> = {
  "world.json": "application/json",
  "world-objects.png": "image/png",
  "world-mini.png": "image/png",
  "tree-cut.png": "image/png",
  "rock-smash.png": "image/png",
  "boulder.png": "image/png",
  "berry-tree.png": "image/png",
  "pickup.png": "image/png",
  "bridge-deck.png": "image/png",
};
/** 지역별 타운맵 축소 지도 world-mini-<region>.png (광장은 plaza, 나머지는 지도 `region:` 값 = 월드 지역 id) */
const miniType = (name: string): string | undefined => (/^world-mini-[a-z]{2,8}\.png$/.test(name) ? "image/png" : undefined);
/** 타운맵 구간 한 장 그림 map-<지도 id>.png (지도 id 는 소문자·숫자·하이픈) */
/** 타운맵 지역 전체 배경 region-<지역>.png (원작 지역 지도 그림) */
const regionPicType = (name: string): string | undefined => (/^region-[a-z]{2,8}\.png$/.test(name) ? "image/png" : undefined);
const mapPicType = (name: string): string | undefined => (/^map-[a-z0-9]+(-[a-z0-9]+)*\.png$/.test(name) ? "image/png" : undefined);
/** 바닥 그림 조각 world-base-<열>-<줄>.png (옛 앱은 world-base.png 한 장을 찾는다: 새 서버는 더 만들지 않으므로 앱을 같이 올려야 한다) */
const baseTileType = (name: string): string | undefined => (/^world-base-\d{1,3}-\d{1,3}\.png$/.test(name) ? "image/png" : undefined);
/** hero-<트레이너 id>-<walk|run|bike|surf>.png */
const heroFileType = (name: string): string | undefined => {
  const m = /^hero-([a-z0-9-]+)-(walk|run|bike|surf)\.png$/.exec(name);
  if (m && isTrainerId(m[1])) return "image/png";
  return /^npc-(nurse|clerk|leader|trainer2?|guide|falkner|youngster|sage|whitney|lass|beauty|will|koga|bruno|karen|lance|red|fisherman|bugcatcher)\.png$/.test(name) ? "image/png" : undefined;
};
const ITEM_SPRITES = new Set(["master-ball", "egg", "bicycle", "old-rod", "running-shoes", "poke-ball", "great-ball", "ultra-ball", "potion", "super-potion", "hyper-potion", "max-potion", "revive", "antidote", "paralyze-heal", "awakening", "burn-heal", "ice-heal", "full-heal", "fire-stone", "water-stone", "thunder-stone", "leaf-stone", "moon-stone", "escape-rope", "rare-candy", ...BERRY_IDS, ...SHOP_ITEMS.filter((i) => i.cat === "evo").map((i) => i.id), ...["normal", "fighting", "flying", "poison", "ground", "rock", "bug", "ghost", "steel", "fire", "water", "grass", "electric", "psychic", "ice", "dragon", "dark", "fairy"].map((t) => `tm-${t}`), "hm-normal", "hm-flying", "hm-water"]);

export function buildApp(db: Database.Database, opts: BuildAppOptions = {}): BuiltApp {
  const authTimeoutMs = opts.wsAuthTimeoutMs ?? WS_AUTH_TIMEOUT_MS;
  const pingIntervalMs = opts.wsPingIntervalMs ?? WS_PING_INTERVAL_MS;
  const gameData = opts.gameData ?? null;
  const spritesDir = opts.spritesDir ?? null;
  const iconsDir = opts.iconsDir ?? null;
  const trainersDir = opts.trainersDir ?? null;
  const followDir = opts.followDir ?? null;
  const audioDir = opts.audioDir ?? null;
  const fieldDir = opts.fieldDir ?? null;
  const rng = opts.rng ?? cryptoRandomInt;
  const wsRegistry = new WsRegistry();
  const flyWorld = loadFlyWorld(fieldDir);
  const visits = new VisitTracker(db, flyWorld);
  const surf: SurfState = new SurfState(loadSurfWorld(fieldDir), (id) => presence.positionOf(id));
  const presenceWorld = loadPresenceWorld(fieldDir);
  const rockClimbWorld = loadRockClimbWorld(fieldDir);
  const leagueActive = leagueActiveAccounts(db); // 포켓몬리그 연전 중인 계정(메모리 표시, 필드 위치 메시지로 이탈을 가린다)
  const presence: Presence = new Presence(db, wsRegistry, Date.now, (id, x, y) => {
    visits.record(id, x, y);
    surf.observe(id, x, y);
  }, presenceWorld, (id) => surf.active(id));
  const app = Fastify({ logger: process.env.NODE_ENV !== "test", trustProxy: opts.trustProxy ?? false }) as unknown as BuiltApp;
  app.wsRegistry = wsRegistry;
  const boxTimer = new BoxTimer(
    db,
    (ws, msg) => wsRegistry.sendTo(ws, msg),
    opts.clock ?? realClock,
    opts.boxIntervalMs ?? DEFAULT_BOX_INTERVAL_MS,
    (accountId, ms) => {
      if (!gameData) return;
      const ups = grantTimeExp(db, gameData, accountId, ms);
      if (ups.length === 0) return;
      // 레벨이 오른 포켓몬을 앱에 알린다. 지금 바로 진화할 수 있으면 같이 표시한다.
      const bag = opts.moveData ? bagCounts(db, accountId) : {};
      wsRegistry.sendToAccount(accountId, {
        type: "time_levelup",
        ups: ups.slice(0, 6).map((u) => ({
          nameKo: u.nameKo,
          level: u.level,
          evolve: !!opts.moveData && optionsFor(gameData, opts.moveData, { species_id: u.speciesId, level: u.level }, bag).some((o) => o.ready && o.kind === "level" && !o.item),
        })),
      });
    },
  );
  app.boxTimer = boxTimer;
  app.addHook("onClose", async () => boxTimer.shutdown());
  // 채팅 보관 정리: 글을 저장할 때와 10분마다.
  const chatClock = opts.clock ?? realClock;
  const chatCleanupTimer = chatClock.setInterval(() => cleanupChat(db, chatClock.now()), CHAT_CLEANUP_INTERVAL_MS);
  (chatCleanupTimer as { unref?: () => void } | null)?.unref?.();
  app.addHook("onClose", async () => chatClock.clearInterval(chatCleanupTimer));
  app.register(websocket);

  // CORS: 개발 기본은 *(운영자 웹 Vite와 Tauri 웹뷰가 다른 출처). 배포에서는 CORS_ORIGIN 으로 좁히거나(config.ts) 끈다.
  const corsOrigin = opts.corsOrigin === undefined ? "*" : opts.corsOrigin;
  if (corsOrigin !== null) {
    app.addHook("onSend", async (_req, reply) => {
      reply.header("access-control-allow-origin", corsOrigin);
      if (corsOrigin !== "*") reply.header("vary", "Origin");
    });
  }

  // 대표 포켓몬은 파티 이동·대표 지정·진화·교환·포획 등 여러 요청에서 바뀐다. 바꾸는 요청(GET 이 아닌 성공 응답)이
  // 끝나면 곧 친구 목록을 다시 보낸다(바뀐 사람에게만 가므로 대부분은 아무것도 보내지 않는다).
  app.addHook("onResponse", async (req, reply) => {
    if (req.method !== "GET" && reply.statusCode < 400) scheduleRoster();
  });

  app.get(HEALTH_PATH, async (_req, reply) => {
    let body: HealthResponse;
    try {
      db.prepare("SELECT 1").get();
      body = { status: "ok", time: new Date().toISOString(), db: { ok: true, schemaVersion: schemaVersion(db) } };
    } catch {
      body = { status: "error", time: new Date().toISOString(), db: { ok: false, schemaVersion: null } };
      reply.code(503);
    }
    return body;
  });

  // ---- 입력 횟수 동기화 (Bearer 토큰의 계정 기준) ----
  app.get(INPUT_BALANCE_PATH, async (req, reply): Promise<InputBalanceResponse | { error: string }> => {
    const account = authenticate(db, req);
    if (!account) {
      reply.code(401);
      return { error: "session_invalid" };
    }
    return { balance: getBalance(db, account.id) };
  });

  app.post(INPUT_SYNC_PATH, async (req, reply): Promise<InputSyncResponse | { error: string }> => {
    const account = authenticate(db, req);
    if (!account) {
      reply.code(401);
      return { error: "session_invalid" };
    }
    const body = req.body as Partial<InputSyncRequest> | null;
    const { batchId, delta } = body ?? {};
    if (
      typeof batchId !== "string" ||
      batchId.length < 1 ||
      batchId.length > 64 ||
      typeof delta !== "number" ||
      !Number.isInteger(delta) ||
      delta < 0 ||
      delta > 10_000_000
    ) {
      reply.code(400);
      return { error: "invalid_request" };
    }
    return applyInputBatch(db, account.id, batchId, delta);
  });

  // ---- 스프라이트 (인증 없음) ----
  // ---- 필드 걷기 출력물 (인증 없음, 허용 목록만) ----
  registerUpdates(app, opts.updatesDir ?? null, opts.updatesBaseUrl ?? null);
  app.get("/field/:file", async (req, reply) => {
    const name = (req.params as { file: string }).file;
    const type = FIELD_FILES[name] ?? baseTileType(name) ?? miniType(name) ?? mapPicType(name) ?? regionPicType(name) ?? heroFileType(name);
    const file = fieldDir && type ? path.join(fieldDir, name) : null;
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    // 인증 없는 공개 정적 파일이라 CORS 를 열어 둔다(앱 웹뷰가 world.json 을 fetch 로 받는다. 운영은 전체 CORS 가 꺼져 있다).
    // no-cache = 쓸 때마다 서버에 확인. ETag(크기·수정 시각)가 같으면 304 로 본문 없이 답해 앱이 받아 둔 것을 그대로 쓴다
    // (2026-12-08: 바닥 그림 70조각 145MB 를 앱을 켤 때마다 다시 받아 필드가 한참 초록색이었다).
    const st = fs.statSync(file);
    const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    reply.header("content-type", type!).header("cache-control", "no-cache").header("etag", etag).header("access-control-allow-origin", "*");
    const inm = req.headers["if-none-match"];
    if (typeof inm === "string" && inm.split(",").some((t) => t.trim() === etag)) {
      reply.code(304);
      return reply.send();
    }
    return fs.readFileSync(file);
  });
  app.get("/sprites/items/:file", async (req, reply) => {
    const m = /^([a-z-]+)\.png$/.exec((req.params as { file: string }).file);
    const name = m && ITEM_SPRITES.has(m[1]!) ? m[1]! : null;
    const file = spritesDir && name ? path.join(spritesDir, "items", `${name}.png`) : null;
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply.header("content-type", "image/png").header("cache-control", "public, max-age=86400");
    return fs.readFileSync(file);
  });
  app.get("/sprites/icons/:file", async (req, reply) => {
    const file = firstExisting(iconsDir, [], spriteFileNames((req.params as { file: string }).file, "png"));
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply.header("content-type", "image/png").header("cache-control", "public, max-age=86400");
    return fs.readFileSync(file);
  });
  app.get("/sprites/trainers/:file", async (req, reply) => {
    const m = /^([a-z0-9-]{1,20})\.png$/.exec((req.params as { file: string }).file);
    const id = m ? m[1]! : "";
    const allowed = id === "professor" || isTrainerId(id);
    const file = trainersDir && allowed ? path.join(trainersDir, `${id}.png`) : null;
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply.header("content-type", "image/png").header("cache-control", "public, max-age=86400");
    return fs.readFileSync(file);
  });
  app.get("/audio/cries/:file", async (req, reply) => {
    const m = /^(\d{1,4})\.ogg$/.exec((req.params as { file: string }).file);
    const id = m ? Number(m[1]) : 0;
    const file = audioDir && id >= 1 && id <= 1025 ? path.join(audioDir, "cries", `${id}.ogg`) : null;
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply.header("content-type", "audio/ogg").header("cache-control", "public, max-age=86400");
    return fs.readFileSync(file);
  });
  app.get("/audio/bgm/:file", async (req, reply) => {
    const name = (req.params as { file: string }).file;
    const file = audioDir && name === "battle.mp3" ? path.join(audioDir, "bgm", name) : null;
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply.header("content-type", "audio/mpeg").header("cache-control", "public, max-age=86400");
    return fs.readFileSync(file);
  });

  app.get("/sprites/animated/:file", async (req, reply) => {
    const file = firstExisting(spritesDir, ["animated"], spriteFileNames((req.params as { file: string }).file, "gif"));
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply.header("content-type", "image/gif").header("cache-control", "public, max-age=86400");
    return fs.readFileSync(file);
  });
  app.get("/sprites/animated/back/:file", async (req, reply) => {
    const file = firstExisting(spritesDir, ["animated", "back"], spriteFileNames((req.params as { file: string }).file, "gif"));
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply.header("content-type", "image/gif").header("cache-control", "public, max-age=86400");
    return fs.readFileSync(file);
  });
  app.get("/sprites/back/:file", async (req, reply) => {
    const file = firstExisting(spritesDir, ["back"], spriteFileNames((req.params as { file: string }).file, "png"));
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply.header("content-type", "image/png").header("cache-control", "public, max-age=86400");
    return fs.readFileSync(file);
  });

  // 걷기 시트(필드에서 따라오는 포켓몬): 128x64(큰 포켓몬은 256x128) 한 장 = 열 아래·위·왼쪽·오른쪽, 줄 서 있음·걸음. 이로치는 walk-shiny.
  const followWalk = (kind: "walk" | "walk-shiny") => async (req: { params: unknown }, reply: FastifyReply) => {
    const m = /^(\d{1,3})\.png$/.exec((req.params as { file: string }).file);
    const id = m ? Number(m[1]) : 0;
    const file = followDir && id >= 1 && id <= 493 ? path.join(followDir, kind, `${id}.png`) : null;
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply
      .header("content-type", "image/png")
      .header("cache-control", "public, max-age=86400")
      .header("access-control-allow-origin", "*");
    return fs.readFileSync(file);
  };
  app.get("/sprites/follow/walk/:file", followWalk("walk"));
  app.get("/sprites/follow/walk-shiny/:file", followWalk("walk-shiny"));
  app.get("/sprites/follow/:file", async (req, reply) => {
    const m = /^(\d{1,3})\.png$/.exec((req.params as { file: string }).file);
    const id = m ? Number(m[1]) : 0;
    const file = followDir && id >= 1 && id <= 493 ? path.join(followDir, `${id}.png`) : null;
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    // 인증 없는 공개 그림. 앱 웹뷰가 canvas 로 투명 여백을 재려고 CORS 를 연다.
    reply
      .header("content-type", "image/png")
      .header("cache-control", "public, max-age=86400")
      .header("access-control-allow-origin", "*");
    return fs.readFileSync(file);
  });
  // 이로치 그림: /sprites/shiny/<기본 그림 경로>. 이로치 파일이 없으면 같은 종의 기본 그림을 대신 보낸다.
  app.get("/sprites/shiny/*", async (req, reply) => {
    const rel = (req.params as { "*": string })["*"];
    const m = /^((?:animated\/)?(?:back\/)?)([^/]+)$/.exec(rel);
    const sub = m?.[1] ?? "";
    // gif 는 animated/ 아래에만, png 는 animated/ 밖에만 있다.
    const ext = sub.startsWith("animated/") ? "gif" : "png";
    const names = m ? spriteFileNames(m[2]!, ext) : null;
    // 이로치 모양 그림 -> 일반 모양 그림 -> 이로치 기본 그림 -> 일반 기본 그림 순서로 찾는다(글자 모양이 색보다 중요하다).
    const subDirs = sub.split("/").filter(Boolean);
    let file: string | null = null;
    for (const n of names ?? []) {
      file = firstExisting(spritesDir, ["shiny", ...subDirs], [n]) ?? firstExisting(spritesDir, subDirs, [n]);
      if (file) break;
    }
    if (!file) {
      reply.code(404);
      return { error: "not_found" };
    }
    reply
      .header("content-type", ext === "gif" ? "image/gif" : "image/png")
      .header("cache-control", "public, max-age=86400")
      .header("access-control-allow-origin", "*");
    return fs.readFileSync(file);
  });
  app.get("/sprites/:file", async (req, reply) => {
    const file = firstExisting(spritesDir, [], spriteFileNames((req.params as { file: string }).file, "png"));
    if (!file || !fs.existsSync(file)) {
      reply.code(404);
      return { error: "not_found" };
    }
    // 인증 없는 공개 그림. 앱 웹뷰가 canvas 로 투명 여백을 재려고 CORS 를 연다(운영은 전체 CORS 가 꺼져 있다).
    reply
      .header("content-type", "image/png")
      .header("cache-control", "public, max-age=86400")
      .header("access-control-allow-origin", "*");
    return fs.readFileSync(file);
  });

  // ---- 스타팅 선택·보유 개체 (참가자 전용) ----
  const playerGate = (req: Parameters<typeof authenticate>[1], reply: FastifyReply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return null;
    if (!gameData) {
      reply.code(503).send({ error: "gamedata_missing" });
      return null;
    }
    return { account, data: gameData };
  };
  const starterErr = (e: unknown, reply: FastifyReply) => {
    if (e instanceof StarterError) return reply.code(e.status).send({ error: e.code });
    throw e;
  };

  app.get(STARTER_PATH, async (req, reply): Promise<StarterResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    return getStarter(db, g.data, g.account.id, rng);
  });

  app.post(STARTER_REROLL_PATH, async (req, reply): Promise<StarterResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    try {
      return rerollStarter(db, g.data, g.account.id, rng);
    } catch (e) {
      return starterErr(e, reply);
    }
  });

  app.post(STARTER_CHOOSE_PATH, async (req, reply): Promise<StarterChooseResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    if (getTrainer(g.account.id) === null) return reply.code(409).send({ error: "trainer_required" });
    if (getTrainerName(g.account.id) === null) return reply.code(409).send({ error: "name_required" });
    const speciesId = ((req.body ?? {}) as Partial<StarterChooseRequest>).speciesId;
    if (typeof speciesId !== "number" || !Number.isInteger(speciesId)) return reply.code(400).send({ error: "invalid_request" });
    try {
      const creature = chooseStarter(db, g.data, g.account.id, speciesId, rng);
      boxTimer.refresh(g.account.id); // 이 순간부터 시간이 흐른다.
      return { creature };
    } catch (e) {
      return starterErr(e, reply);
    }
  });

  // 2세대 열기 선물(이미 스타팅을 고른 계정이 한 번): 상태 조회와 받기
  app.get(GIFT_STARTER_PATH, async (req, reply): Promise<GiftResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    return getGift(db, g.data, g.account.id);
  });

  app.post(GIFT_STARTER_CHOOSE_PATH, async (req, reply): Promise<StarterChooseResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    const speciesId = ((req.body ?? {}) as Partial<StarterChooseRequest>).speciesId;
    if (typeof speciesId !== "number" || !Number.isInteger(speciesId)) return reply.code(400).send({ error: "invalid_request" });
    try {
      return { creature: claimGift(db, g.data, g.account.id, speciesId, rng) };
    } catch (e) {
      if (e instanceof PartyError) return reply.code(e.status).send({ error: e.code });
      return starterErr(e, reply);
    }
  });

  app.get(CREATURES_PATH, async (req, reply): Promise<CreaturesResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    return listCreatures(db, g.data, g.account.id);
  });

  const partyErr = (e: unknown, reply: FastifyReply) => {
    if (e instanceof PartyError) return reply.code(e.status).send({ error: e.code });
    throw e;
  };

  /** 진행 중인 대전이 있으면 포켓몬 상태·명단을 바꾸는 요청을 409 duel_active 로 막는다. */
  const duelLocked = (accountId: string, reply: FastifyReply) => {
    if (trades?.active(accountId)) {
      reply.code(409).send({ error: "trade_active" }); // 교환 중(수락~완료)에도 같은 요청들을 막는다.
      return true;
    }
    if (!duels?.inDuel(accountId)) return false;
    reply.code(409).send({ error: "duel_active" });
    return true;
  };

  app.put(CREATURES_MOVE_PATH, async (req, reply): Promise<CreaturesResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    const body = (req.body ?? {}) as Partial<CreatureMoveRequest>;
    try {
      moveCreature(db, g.account.id, body.creatureId, body.to);
      return listCreatures(db, g.data, g.account.id);
    } catch (e) {
      return partyErr(e, reply);
    }
  });

  app.put(CREATURES_REPRESENTATIVE_PATH, async (req, reply): Promise<CreaturesResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    try {
      setRepresentative(db, g.account.id, ((req.body ?? {}) as Partial<CreatureRepresentativeRequest>).creatureId);
      return listCreatures(db, g.data, g.account.id);
    } catch (e) {
      return partyErr(e, reply);
    }
  });

  // ---- 상자 시간, 마을 (참가자 전용) ----
  app.get(BOX_PATH, async (req, reply): Promise<BoxResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    return boxTimer.state(g.account.id);
  });

  app.post(BOX_OPEN_PATH, async (req, reply): Promise<BoxOpenResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    const requestId = ((req.body ?? {}) as Partial<BoxOpenRequest>).requestId;
    if (typeof requestId !== "string" || requestId.length < 1 || requestId.length > 64)
      return reply.code(400).send({ error: "invalid_request" });
    try {
      const result = openBox(db, g.data, g.account.id, requestId, rng, Date.now(), opts.moveData ?? undefined);
      boxTimer.refresh(g.account.id); // DB 저장 뒤: 상자 없음·진행 0에서 다음 간격이 다시 흐른다.
      return result;
    } catch (e) {
      if (e instanceof BoxOpenError)
        return reply.code(e.status).send(e.inputBalance === undefined ? { error: e.code } : { error: e.code, inputBalance: e.inputBalance });
      throw e;
    }
  });

  // ---- 알 부화: 알 1개 + 입력 2,000회로 전설·환상 1마리 ----
  app.post(EGG_HATCH_PATH, async (req, reply): Promise<EggHatchResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    const requestId = ((req.body ?? {}) as Partial<EggHatchRequest>).requestId;
    if (typeof requestId !== "string" || requestId.length < 1 || requestId.length > 64)
      return reply.code(400).send({ error: "invalid_request" });
    try {
      return hatchEgg(db, g.data, g.account.id, requestId, rng);
    } catch (e) {
      if (e instanceof HatchError)
        return reply.code(e.status).send(e.inputBalance === undefined ? { error: e.code } : { error: e.code, inputBalance: e.inputBalance });
      throw e;
    }
  });

  // ---- 액션 시퀀스 큐: 계정별 순서 번호로 한 번씩만 처리 ----
  app.get(ACTIONS_STATE_PATH, async (req, reply): Promise<ActionsStateResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    return { lastSeq: getLastSeq(db, g.account.id) };
  });

  app.post(ACTIONS_PATH, async (req, reply): Promise<unknown> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    const { seq, kind, payload } = (req.body ?? {}) as Partial<ActionRequest>;
    if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 1 || seq > Number.MAX_SAFE_INTEGER)
      return reply.code(400).send({ error: "invalid_request" });
    if (typeof kind !== "string") return reply.code(400).send({ error: "invalid_request" });
    if (!isActionKind(kind)) return reply.code(400).send({ error: "unknown_kind" });
    if (typeof payload !== "object" || payload === null || Array.isArray(payload) || !validateActionPayload(kind, payload))
      return reply.code(400).send({ error: "invalid_request" });
    try {
      const out = processAction(db, g.data, rng, g.account.id, seq, kind, payload, Date.now(), opts.moveData);
      if (out.refreshBox) boxTimer.refresh(g.account.id); // DB 저장 뒤
      // 친구 상자를 대신 열었으면: 주인의 상자 상태를 다시 읽게 하고 알려 준다(roster 의 hasBox 는 요청 뒤 곧 다시 나간다).
      for (const id of out.after?.refreshAccounts ?? []) boxTimer.refresh(id);
      if (out.after?.gift) wsRegistry.sendToAccount(out.after.gift.to, { type: "box_gift", byName: out.after.gift.byName, reward: out.after.gift.reward });
      return out.response;
    } catch (e) {
      if (e instanceof ActionError) return reply.code(409).send(e.body);
      throw e;
    }
  });

  app.get(INVENTORY_PATH, async (req, reply): Promise<InventoryResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    return { eggs: getEggs(db, g.account.id) };
  });

  const getTrainer = (accountId: string): TrainerId | null => {
    const r = db.prepare(`SELECT trainer AS t FROM players WHERE id = ?`).get(accountId) as { t: string | null } | undefined;
    return r?.t != null && isTrainerId(r.t) ? r.t : null;
  };
  const trainerOptions: TrainerOption[] = TRAINERS.map((t) => ({ id: t.id, nameKo: t.nameKo }));
  const trainerGate = (req: Parameters<typeof authenticate>[1], reply: FastifyReply) => requireRole(db, req, reply, "player");

  // ---- 야생 전투 ----
  const currentPeriod = (): TimePeriod => opts.periodOverride ?? timePeriodAt(chatClock.now());
  // 시간대: 서버 시계 기준 하나, 하루 24분(인증 없는 가벼운 응답). 앱은 시작할 때와 15초마다 한 번씩만 묻는다.
  app.get(TIME_PATH, async (): Promise<TimeResponse> => ({
    period: currentPeriod(),
    serverMs: chatClock.now(),
    event: currentEvent(chatClock.now(), opts.eventOverride),
    ...(opts.eventOverride ? { eventForced: true } : {}),
  }));
  const wildCtx = (): WildCtx | null =>
    gameData && opts.moveData ? { data: gameData, moves: opts.moveData, rng: { int: (n) => cryptoRandomInt(n) }, now: () => chatClock.now(), period: currentPeriod } : null;
  const wildGate = (req: Parameters<typeof authenticate>[1], reply: FastifyReply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return null;
    const ctx = wildCtx();
    if (!ctx) {
      reply.code(503).send({ error: "gamedata_missing" });
      return null;
    }
    return { account, ctx };
  };
  const wildErr = (e: unknown, reply: FastifyReply) => {
    if (e instanceof WildError) return reply.code(e.status).send({ error: e.code, ...e.extra });
    throw e;
  };
  // ---- 플레이어 수동 대전(진행 상태는 서버 메모리, 시작·끝에만 DB) ----
  const duelClock = opts.clock ?? realClock;
  const duels: DuelManager | null =
    gameData && opts.moveData
      ? new DuelManager(db, { data: gameData, moves: opts.moveData, rng: { int: (n) => cryptoRandomInt(n) }, now: () => duelClock.now() }, wsRegistry, presence, {
          tradeBusy: (id) => trades?.busy(id) ?? false,
        })
      : null;
  // ---- 플레이어 교환(진행 상태는 서버 메모리, 완료 때만 한 트랜잭션으로 DB) ----
  const trades: TradeManager | null = gameData
    ? new TradeManager(db, gameData, wsRegistry, presence, () => duelClock.now(), { duelBusy: (id) => duels?.busy(id) ?? false })
    : null;
  if (trades) {
    const tradeTimer = duelClock.setInterval(() => trades.tick(), 1000);
    (tradeTimer as { unref?: () => void } | null)?.unref?.();
    app.addHook("onClose", async () => duelClock.clearInterval(tradeTimer));
  }
  const tradeGate = (req: Parameters<typeof authenticate>[1], reply: FastifyReply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return null;
    if (!trades) {
      reply.code(503).send({ error: "gamedata_missing" });
      return null;
    }
    return { account, trades };
  };
  const tradeErr = (e: unknown, reply: FastifyReply) => {
    if (e instanceof TradeError) return reply.code(e.status).send({ error: e.code });
    throw e;
  };
  app.get(TRADE_PATH, async (req, reply) => {
    const g = tradeGate(req, reply);
    if (!g) return reply;
    return g.trades.getState(g.account.id);
  });
  app.post(TRADE_INVITE_PATH, async (req, reply) => {
    const g = tradeGate(req, reply);
    if (!g) return reply;
    try {
      return g.trades.invite(g.account.id, ((req.body ?? {}) as Record<string, unknown>).targetId);
    } catch (e) {
      return tradeErr(e, reply);
    }
  });
  app.post(TRADE_ACCEPT_PATH, async (req, reply) => {
    const g = tradeGate(req, reply);
    if (!g) return reply;
    try {
      return { view: g.trades.accept(g.account.id, ((req.body ?? {}) as Record<string, unknown>).inviteId) };
    } catch (e) {
      return tradeErr(e, reply);
    }
  });
  app.post(TRADE_DECLINE_PATH, async (req, reply) => {
    const g = tradeGate(req, reply);
    if (!g) return reply;
    try {
      g.trades.decline(g.account.id, ((req.body ?? {}) as Record<string, unknown>).inviteId);
      return { ok: true };
    } catch (e) {
      return tradeErr(e, reply);
    }
  });
  app.post(TRADE_CANCEL_PATH, async (req, reply) => {
    const g = tradeGate(req, reply);
    if (!g) return reply;
    try {
      return g.trades.cancel(g.account.id, req.body);
    } catch (e) {
      return tradeErr(e, reply);
    }
  });
  app.post(TRADE_OFFER_PATH, async (req, reply) => {
    const g = tradeGate(req, reply);
    if (!g) return reply;
    try {
      return g.trades.offer(g.account.id, req.body);
    } catch (e) {
      return tradeErr(e, reply);
    }
  });
  app.post(TRADE_CONFIRM_PATH, async (req, reply) => {
    const g = tradeGate(req, reply);
    if (!g) return reply;
    try {
      return g.trades.confirm(g.account.id, req.body);
    } catch (e) {
      return tradeErr(e, reply);
    }
  });
  if (duels) {
    const duelTimer = duelClock.setInterval(() => duels.tick(), 1000);
    (duelTimer as { unref?: () => void } | null)?.unref?.();
    app.addHook("onClose", async () => duelClock.clearInterval(duelTimer));
  }
  const duelGate = (req: Parameters<typeof authenticate>[1], reply: FastifyReply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return null;
    if (!duels) {
      reply.code(503).send({ error: "gamedata_missing" });
      return null;
    }
    return { account, duels };
  };
  const duelErr = (e: unknown, reply: FastifyReply) => {
    if (e instanceof DuelError) return reply.code(e.status).send({ error: e.code });
    throw e;
  };
  const body = (req: { body?: unknown }) => (req.body ?? {}) as Record<string, unknown>;
  app.get(DUEL_PATH, async (req, reply) => {
    const g = duelGate(req, reply);
    if (!g) return reply;
    return g.duels.getState(g.account.id);
  });
  app.post(DUEL_INVITE_PATH, async (req, reply) => {
    const g = duelGate(req, reply);
    if (!g) return reply;
    try {
      return g.duels.invite(g.account.id, body(req).targetId);
    } catch (e) {
      return duelErr(e, reply);
    }
  });
  app.post(DUEL_ACCEPT_PATH, async (req, reply) => {
    const g = duelGate(req, reply);
    if (!g) return reply;
    try {
      return { view: g.duels.accept(g.account.id, body(req).inviteId) };
    } catch (e) {
      return duelErr(e, reply);
    }
  });
  app.post(DUEL_DECLINE_PATH, async (req, reply) => {
    const g = duelGate(req, reply);
    if (!g) return reply;
    try {
      g.duels.decline(g.account.id, body(req).inviteId);
      return { ok: true };
    } catch (e) {
      return duelErr(e, reply);
    }
  });
  app.post(DUEL_CANCEL_PATH, async (req, reply) => {
    const g = duelGate(req, reply);
    if (!g) return reply;
    try {
      g.duels.cancel(g.account.id, body(req).inviteId);
      return { ok: true };
    } catch (e) {
      return duelErr(e, reply);
    }
  });
  app.post(DUEL_ACTION_PATH, async (req, reply) => {
    const g = duelGate(req, reply);
    if (!g) return reply;
    try {
      return g.duels.act(g.account.id, req.body);
    } catch (e) {
      return duelErr(e, reply);
    }
  });
  app.post(DUEL_READY_PATH, async (req, reply) => {
    const g = duelGate(req, reply);
    if (!g) return reply;
    try {
      return { view: g.duels.readyFor(g.account.id, req.body) };
    } catch (e) {
      return duelErr(e, reply);
    }
  });
  app.post(DUEL_FORFEIT_PATH, async (req, reply) => {
    const g = duelGate(req, reply);
    if (!g) return reply;
    try {
      return { end: g.duels.forfeit(g.account.id) };
    } catch (e) {
      return duelErr(e, reply);
    }
  });

  app.get(WILD_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    return getWild(db, g.ctx, g.account.id);
  });
  const rockTickets = new RockTickets();
  app.post(WILD_START_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duels?.busy(g.account.id)) return reply.code(409).send({ error: "duel_active" });
    if (trades?.busy(g.account.id)) return reply.code(409).send({ error: "trade_active" });
    try {
      const body = (req.body ?? {}) as { section?: unknown; sea?: unknown; rock?: unknown; alph?: unknown };
      // 알프의 유적 지하 홀: 퍼즐을 푼 계정만, 푼 퍼즐의 글자 중 하나인 안농 Lv.5(출현표는 알프 유적 9 번으로 기록)
      if (body.alph === true) {
        let unown;
        try {
          unown = pickHallUnown(db, g.account.id, (n) => g.ctx.rng.int(n));
        } catch (e) {
          if (e instanceof AlphError) return reply.code(e.status).send({ error: e.code });
          throw e;
        }
        return startWild(db, g.ctx, g.account.id, 9, false, unown);
      }
      // 바위깨기로 튀어나온 꼬마돌: 방금 바위를 부술 때 서버가 굴려 받은 표가 있어야 한다(표는 전투가 시작된 뒤에 쓴다).
      if (body.rock === true) {
        if (!rockTickets.has(g.account.id)) return reply.code(400).send({ error: "no_rock_encounter" });
        const level = ROCK_ENCOUNTER.min + g.ctx.rng.int(ROCK_ENCOUNTER.max - ROCK_ENCOUNTER.min + 1);
        const res = startWild(db, g.ctx, g.account.id, 9, false, { id: ROCK_ENCOUNTER.id, level });
        rockTickets.consume(g.account.id);
        return res;
      }
      // 바다 야생은 서버가 아는 파도타기 상태와 위치(물 칸)가 맞을 때만 시작한다.
      const sea = body.sea === true;
      if (sea && !surf.seaEncounterOk(g.account.id)) return reply.code(400).send({ error: "not_surfing" });
      return startWild(db, g.ctx, g.account.id, body.section, sea);
    } catch (e) {
      return wildErr(e, reply);
    }
  });
  // 낚시: 낚싯대를 가진 사람이 물가(바라보는 물 칸 가까이)에서 낚는다. 나오는 포켓몬은 구간별 낚시 표.
  app.post(WILD_FISH_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duels?.busy(g.account.id)) return reply.code(409).send({ error: "duel_active" });
    if (trades?.busy(g.account.id)) return reply.code(409).send({ error: "trade_active" });
    try {
      const body = (req.body ?? {}) as { section?: unknown; x?: unknown; y?: unknown };
      if (!ownedItems(db, g.account.id).includes("fishing-rod")) return reply.code(400).send({ error: "no_rod" });
      try {
        surf.fishCheck(g.account.id, { x: body.x, y: body.y });
      } catch (e) {
        if (e instanceof FieldMoveError) return reply.code(e.status).send({ error: e.code });
        throw e;
      }
      const table = fishingTable(body.section, currentPeriod());
      if (!table) return reply.code(400).send({ error: "nothing_here" });
      return startWild(db, g.ctx, g.account.id, 0, false, undefined, table);
    } catch (e) {
      return wildErr(e, reply);
    }
  });
  app.get(GYM_TRAINERS_PATH, async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    return getTrainers(db, account.id);
  });
  // ---- 전설 포켓몬: 잡은 목록과 전투 시작(위치는 서버가 아는 칸 보고로 확인) ----
  const legendarySpots = loadLegendaries(fieldDir);
  app.get(LEGENDARIES_PATH, async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    return caughtLegendaries(db, account.id);
  });
  // ---- 고정 위치 줍기 아이템(알프의 유적 등): 계정당 한 번, 위치는 서버가 아는 칸 보고로 확인 ----
  const berryTrees = loadBerries(fieldDir);
  const pickupSpots = [...loadPickups(fieldDir), ...alphHiddenSpots(), ...interiorSpots()];
  // 알프의 유적 퍼즐: 푼 목록 / 풀었음 기록(퍼즐은 앱에서 푼다. 다시 보내도 한 번만 기록)
  app.get(ALPH_PUZZLES_PATH, async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    return solvedPuzzles(db, account.id);
  });
  app.post(ALPH_PUZZLE_SOLVE_PATH, async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    try {
      return solvePuzzle(db, account.id, ((req.body ?? {}) as { puzzle?: unknown }).puzzle, Date.now());
    } catch (e) {
      if (e instanceof AlphError) return reply.code(e.status).send({ error: e.code });
      throw e;
    }
  });
  // 알프 숨은 아이템 방 열기(벽 글씨 힌트: 투구 = 동굴탈출로프 1개 소모, 프테라 = 파티 포켓몬의 플래시). 검증·소모·기록은 한 트랜잭션, 다시 보내도 한 번만.
  app.post(ALPH_HIDDEN_OPEN_PATH, async (req, reply) => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    try {
      return openHiddenRoom(db, g.data, g.account.id, ((req.body ?? {}) as { puzzle?: unknown }).puzzle, Date.now());
    } catch (e) {
      if (e instanceof AlphError) return reply.code(e.status).send({ error: e.code });
      throw e;
    }
  });
  app.get(PICKUPS_PATH, async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    return takenPickups(db, account.id);
  });
  app.post(PICKUP_TAKE_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duels?.busy(g.account.id)) return reply.code(409).send({ error: "duel_active" });
    if (trades?.busy(g.account.id)) return reply.code(409).send({ error: "trade_active" });
    try {
      return takePickup(db, pickupSpots, g.account.id, ((req.body ?? {}) as { id?: unknown }).id, presence.positionOf(g.account.id), Date.now());
    } catch (e) {
      return wildErr(e, reply);
    }
  });
  app.get(BERRIES_PATH, async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    return pickedToday(db, account.id, Date.now());
  });
  // 이스터에그 ①: 광장 이벤트 NPC 선물(크리스마스·새해, 계정당 해마다 한 번)
  const eventNpcCell = loadEventNpcCell(fieldDir);
  app.post(EVENT_GIFT_PATH, async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    if (duels?.busy(account.id)) return reply.code(409).send({ error: "duel_active" });
    if (trades?.busy(account.id)) return reply.code(409).send({ error: "trade_active" });
    try {
      return claimEventGift(db, gameData, rng, account.id, presence.positionOf(account.id), eventNpcCell, chatClock.now(), opts.eventOverride);
    } catch (e) {
      return wildErr(e, reply);
    }
  });
  // 이스터에그 ③: 개발자 방 '만든 사람' — 도감 완성 증서(계정당 한 번)
  app.post(DEVROOM_CERT_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duels?.busy(g.account.id)) return reply.code(409).send({ error: "duel_active" });
    if (trades?.busy(g.account.id)) return reply.code(409).send({ error: "trade_active" });
    try {
      return claimDevroomCertificate(db, g.ctx.data, g.account.id, chatClock.now());
    } catch (e) {
      return wildErr(e, reply);
    }
  });
  // 이스터에그 ④ 보물찾기: 진행 보기·칸 조사(순서 강제, 마지막 보상은 한 트랜잭션·한 번)
  const treasureCells = loadTreasureCells(fieldDir);
  app.get(TREASURE_PATH, async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    return getTreasure(db, account.id);
  });
  app.post(TREASURE_SEARCH_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duels?.busy(g.account.id)) return reply.code(409).send({ error: "duel_active" });
    if (trades?.busy(g.account.id)) return reply.code(409).send({ error: "trade_active" });
    try {
      return searchTreasure(db, g.ctx.data, rng, treasureCells, g.account.id, ((req.body ?? {}) as { spot?: unknown }).spot, presence.positionOf(g.account.id), chatClock.now());
    } catch (e) {
      return wildErr(e, reply);
    }
  });
  // 이스터에그 ⑤ 희귀 아이템볼: 구간에 들어설 때 앱이 굴려 보고(서버가 3%·칸·내용 판정), 서버가 발급한 id 로만 줍는다
  const rareWorld = loadRareBallWorld(fieldDir);
  app.post(RAREBALL_ROLL_PATH, async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    return rollRareBall(db, rareWorld, rng, account.id, ((req.body ?? {}) as { mapId?: unknown }).mapId, presence.positionOf(account.id), chatClock.now(), opts.rareBallForce);
  });
  app.post(RAREBALL_PICK_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duels?.busy(g.account.id)) return reply.code(409).send({ error: "duel_active" });
    if (trades?.busy(g.account.id)) return reply.code(409).send({ error: "trade_active" });
    try {
      return pickRareBall(db, g.account.id, ((req.body ?? {}) as { id?: unknown }).id, presence.positionOf(g.account.id), chatClock.now());
    } catch (e) {
      return wildErr(e, reply);
    }
  });
  app.post(BERRY_PICK_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duels?.busy(g.account.id)) return reply.code(409).send({ error: "duel_active" });
    if (trades?.busy(g.account.id)) return reply.code(409).send({ error: "trade_active" });
    try {
      return pickBerry(db, berryTrees, g.account.id, ((req.body ?? {}) as { id?: unknown }).id, presence.positionOf(g.account.id), Date.now());
    } catch (e) {
      return wildErr(e, reply);
    }
  });
  app.post(LEGENDARY_START_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duels?.busy(g.account.id)) return reply.code(409).send({ error: "duel_active" });
    if (trades?.busy(g.account.id)) return reply.code(409).send({ error: "trade_active" });
    try {
      return startLegendary(db, g.ctx, legendarySpots, g.account.id, ((req.body ?? {}) as { id?: unknown }).id, presence.positionOf(g.account.id));
    } catch (e) {
      return wildErr(e, reply);
    }
  });
  app.post(GYM_TRAINER_START_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duels?.busy(g.account.id)) return reply.code(409).send({ error: "duel_active" });
    if (trades?.busy(g.account.id)) return reply.code(409).send({ error: "trade_active" });
    try {
      const trainerId = ((req.body ?? {}) as { trainerId?: unknown }).trainerId;
      const started = startTrainer(db, g.ctx, g.account.id, trainerId);
      if (isLeagueTrainer(trainerId)) leagueActive.add(g.account.id); // 도전 중인 계정: 필드 위치 메시지가 오면(리그 밖으로 나감) 도전을 끝낸다
      return started;
    } catch (e) {
      return wildErr(e, reply);
    }
  });
  app.post(WILD_ACTION_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    try {
      return actWild(db, g.ctx, g.account.id, req.body);
    } catch (e) {
      return wildErr(e, reply);
    }
  });

  // ---- 기술 관리(떠올리기) ----
  const movesErr = (e: unknown, reply: FastifyReply) => {
    if (e instanceof MovesError) return reply.code(e.status).send({ error: e.code });
    throw e;
  };
  app.get("/creatures/:id/moves", async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    try {
      return getMoves(db, g.ctx.data, g.ctx.moves, g.account.id, (req.params as { id: string }).id);
    } catch (e) {
      return movesErr(e, reply);
    }
  });
  app.post("/creatures/:id/moves/learn", async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    const b = (req.body ?? {}) as { moveId?: unknown; forgetSlot?: unknown };
    try {
      return learnMove(db, g.ctx.data, g.ctx.moves, g.account.id, (req.params as { id: string }).id, b.moveId, b.forgetSlot);
    } catch (e) {
      return movesErr(e, reply);
    }
  });

  // ---- 비전머신 가르치기 ----
  app.get("/hm/:item/targets", async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    try {
      return hmTargets(db, g.ctx.data, g.ctx.moves, g.account.id, (req.params as { item: string }).item);
    } catch (e) {
      return movesErr(e, reply);
    }
  });
  app.post("/creatures/:id/teach-hm", async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    const b = (req.body ?? {}) as { item?: unknown; forgetSlot?: unknown };
    try {
      return teachHm(db, g.ctx.data, g.ctx.moves, g.account.id, (req.params as { id: string }).id, b.item, b.forgetSlot);
    } catch (e) {
      return movesErr(e, reply);
    }
  });

  // ---- 기술머신 CD (1회용) ----
  app.get("/cds", async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    return listCds(db, g.ctx.moves, g.account.id);
  });
  app.get("/cd/:item/targets", async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    try {
      return cdTargets(db, g.ctx.data, g.ctx.moves, g.account.id, (req.params as { item: string }).item);
    } catch (e) {
      return movesErr(e, reply);
    }
  });
  app.post("/creatures/:id/teach-cd", async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    const b = (req.body ?? {}) as { item?: unknown; forgetSlot?: unknown };
    try {
      return teachCd(db, g.ctx.data, g.ctx.moves, g.account.id, (req.params as { id: string }).id, b.item, b.forgetSlot);
    } catch (e) {
      return movesErr(e, reply);
    }
  });

  // ---- 필드의 아이템볼(2026-11-24 폐지) ----
  // 입력 횟수를 모으기 쉬워 무작위 아이템볼의 의미가 없어서 없앴다. 이미 설치된 앱(v0.8.0 이하)이 20초마다 목록을 물으므로
  // 빈 목록만 돌려준다(그 앱이 남은 볼을 지운다). 모든 참가자가 새 앱으로 바꾸면 이 길도 지운다.
  app.get("/itemballs", async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    return { balls: [] };
  });

  // ---- 접속 중인 친구들의 대표 포켓몬 목록 ----
  // 접속·종료 때와 60초마다 모든 접속자에게 "나를 뺀" 목록을 보낸다(대표를 바꾼 것도 곧 반영된다).
  // 바뀐 사람에게만 보낸다(처음 접속했는데 빈 목록이면 아무것도 보내지 않는다).
  const rosterSent = new Map<string, string>();
  // roster 에 들어 있는 사람(입력 흔들기를 넘길 수 있는 사람). pushRoster 가 갱신한다.
  const rosterIds = new Set<string>();
  const keyRelay = new KeyRelay(wsRegistry, (id) => rosterIds.has(id));
  const pushRoster = () => {
    const online = wsRegistry.connectedAccountIds();
    const all = buildRoster(db, online);
    rosterIds.clear();
    for (const p of all) rosterIds.add(p.id);
    for (const id of online) {
      const players = all.filter((p) => p.id !== id);
      const key = JSON.stringify(players);
      if ((rosterSent.get(id) ?? "[]") === key) continue;
      rosterSent.set(id, key);
      wsRegistry.sendToAccount(id, { type: "roster", players });
    }
    for (const id of [...rosterSent.keys()]) if (!online.includes(id)) rosterSent.delete(id);
  };
  const rosterTimer = (opts.clock ?? realClock).setInterval(pushRoster, 60_000);
  (rosterTimer as { unref?: () => void } | null)?.unref?.();
  // 바꾸는 요청 뒤 잠깐 모아서 한 번만 보낸다. 기다리는 동안 온 요청은 같은 전송에 묶는다(입력 동기화가 계속 와도 미뤄지지 않게).
  let rosterSoon: unknown = null;
  const scheduleRoster = () => {
    if (rosterSoon !== null) return;
    rosterSoon = (opts.clock ?? realClock).setTimeout(() => {
      rosterSoon = null;
      pushRoster();
    }, ROSTER_SOON_MS);
    (rosterSoon as { unref?: () => void } | null)?.unref?.();
  };
  app.addHook("onClose", async () => {
    (opts.clock ?? realClock).clearInterval(rosterTimer);
    if (rosterSoon !== null) (opts.clock ?? realClock).clearTimeout(rosterSoon);
  });

  // ---- 마지막으로 있던 필드 칸 ----
  app.get("/position", async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    const r = db.prepare(`SELECT last_x AS x, last_y AS y FROM players WHERE id = ?`).get(account.id) as { x: number | null; y: number | null } | undefined;
    const saved = r && r.x !== null && r.y !== null ? { x: r.x, y: r.y } : null;
    const position = resumeSeafoamShore(saved, flyWorld?.maps ?? [], presenceWorld?.collision ?? [], () => {
      if (!gameData) return false;
      try {
        fieldMove(db, gameData, account.id, "surf");
        return true;
      } catch (error) {
        if (error instanceof FieldMoveError) return error.code !== "no_badge" && error.code !== "no_move_pokemon";
        throw error;
      }
    });
    return { position };
  });

  // ---- 공중날기: 타운맵에서 고른 마을의 센터 앞으로 순간이동(조건·위치는 서버가 정한다) ----
  app.post(FLY_PATH, async (req, reply) => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    try {
      return flyTo(db, g.data, flyWorld, visits, g.account.id, ((req.body ?? {}) as { town?: unknown }).town, presence.positionOf(g.account.id));
    } catch (e) {
      if (e instanceof FlyError) return reply.code(e.status).send({ error: e.code });
      throw e;
    }
  });

  // ---- 필드 기술(풀베기): 조건만 확인한다. 베어 낸 나무는 클라이언트가 기억한다 ----
  app.post(FIELD_MOVE_PATH, async (req, reply) => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    try {
      const body = (req.body ?? {}) as { move?: unknown; x?: unknown; y?: unknown };
      // 파도타기는 올라탈 물 칸을 서버가 확인하고 상태를 기억한다(나머지 기술은 조건만 확인).
      if (body.move === "surf") return surf.board(db, g.data, g.account.id, { x: body.x, y: body.y });
      // 암벽오르기는 조건에 더해 내 위치가 암벽 앞인지도 서버가 확인한다.
      if (body.move === "rockclimb") {
        const result = rockClimbCheck(db, g.data, rockClimbWorld, g.account.id, presence.positionOf(g.account.id));
        presence.allowTraversal(g.account.id, "rockclimb");
        return result;
      }
      const res = fieldMove(db, g.data, g.account.id, body.move);
      if (body.move === "waterfall") presence.allowTraversal(g.account.id, "waterfall");
      // 바위깨기: 부술 때 약 30% 로 꼬마돌이 튀어나온다(서버가 굴려 표를 주고, 앱이 바로 야생 전투 시작을 요청한다).
      if (body.move === "rock") {
        const ctx = wildCtx();
        return { ...res, encounter: ctx ? rockTickets.roll(g.account.id, ctx.rng) : false };
      }
      return res;
    } catch (e) {
      if (e instanceof FieldMoveError) return reply.code(e.status).send({ error: e.code });
      throw e;
    }
  });

  // ---- 도감 ----
  app.get(DEX_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    return getDex(db, g.ctx.data, g.account.id);
  });
  app.post(DEX_REWARD_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    try {
      return claimDexReward(db, g.ctx.data, g.account.id, req.body);
    } catch (e) {
      if (e instanceof DexRewardError) return reply.code(e.status).send({ error: e.code });
      throw e;
    }
  });

  // ---- 명예의 전당(포켓몬리그 우승 기록) ----
  app.get(HALL_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    return hallList(db, g.ctx.data, g.account.id);
  });
  app.post(HALL_FINISH_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    leagueFinish(db, g.account.id);
    leagueActive.delete(g.account.id);
    return { ok: true };
  });

  // ---- 진화 ----
  app.get(EVOLUTIONS_PATH, async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    return listEvolutions(db, g.ctx.data, g.ctx.moves, g.account.id);
  });
  app.post("/creatures/:id/evolve", async (req, reply) => {
    const g = wildGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    const b = (req.body ?? {}) as { to?: unknown };
    try {
      return evolveCreature(db, g.ctx.data, g.ctx.moves, g.account.id, (req.params as { id: string }).id, b.to);
    } catch (e) {
      if (e instanceof EvolveError) return reply.code(e.status).send({ error: e.code });
      throw e;
    }
  });

  // ---- 가방: 전투 밖에서 회복 물건 쓰기 ----
  app.post("/bag/use", async (req, reply) => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    if (duelLocked(g.account.id, reply)) return reply;
    const b = (req.body ?? {}) as { item?: unknown; creatureId?: unknown };
    try {
      return useItemOn(db, g.data, g.account.id, b.item, b.creatureId, opts.moveData ?? null);
    } catch (e) {
      if (e instanceof BagError) return reply.code(e.status).send({ error: e.code });
      throw e;
    }
  });

  // ---- 포켓몬센터 ----
  app.post("/center/heal", async (req, reply) => {
    const account = requireRole(db, req, reply, "player");
    if (!account) return reply;
    if (duelLocked(account.id, reply)) return reply;
    try {
      return healParty(db, account.id);
    } catch (e) {
      if (e instanceof CenterError) return reply.code(e.status).send({ error: e.code });
      throw e;
    }
  });

  // ---- 상점: 입력 횟수로 물건을 산다(목록은 shared SHOP_ITEMS) ----
  app.get(SHOP_PATH, async (req, reply) => {
    const account = trainerGate(req, reply);
    if (!account) return reply;
    return getShop(db, account.id);
  });
  app.post(SHOP_BUY_PATH, async (req, reply) => {
    const account = trainerGate(req, reply);
    if (!account) return reply;
    try {
      const b = (req.body ?? {}) as { item?: unknown; qty?: unknown; requestId?: unknown };
      return buyItem(db, account.id, b.item, chatClock.now(), { qty: b.qty, requestId: b.requestId });
    } catch (e) {
      if (e instanceof ShopError) {
        reply.code(e.status);
        return { error: e.code, ...(e.balance !== undefined ? { balance: e.balance } : {}) };
      }
      throw e;
    }
  });

  app.get(TRAINER_PATH, async (req, reply): Promise<TrainerResponse | FastifyReply> => {
    const account = trainerGate(req, reply);
    if (!account) return reply;
    return { trainer: getTrainer(account.id), options: trainerOptions };
  });

  app.put(TRAINER_PATH, async (req, reply): Promise<TrainerResponse | FastifyReply> => {
    const account = trainerGate(req, reply);
    if (!account) return reply;
    const trainer = ((req.body ?? {}) as Partial<TrainerSetRequest>).trainer;
    if (!isTrainerId(trainer)) return reply.code(400).send({ error: "invalid_request" });
    // players 행은 처음 쓸 때 만들어진다. NULL 일 때만 저장한다(조건부 UPDATE 로 동시 요청도 한 번만).
    db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(account.id, Date.now());
    const r = db.prepare(`UPDATE players SET trainer = ? WHERE id = ? AND trainer IS NULL`).run(trainer, account.id);
    if (r.changes === 0) return reply.code(409).send({ error: "trainer_already_set" });
    return { trainer, options: trainerOptions };
  });

  const getTrainerName = (accountId: string): string | null =>
    (db.prepare(`SELECT trainer_name AS n FROM players WHERE id = ?`).get(accountId) as { n: string | null } | undefined)?.n ?? null;
  const nameTaken = (key: string) => db.prepare(`SELECT 1 FROM players WHERE trainer_name_key = ?`).get(key) !== undefined;

  app.get(TRAINER_NAME_PATH, async (req, reply): Promise<TrainerNameResponse | FastifyReply> => {
    const account = trainerGate(req, reply);
    if (!account) return reply;
    return { name: getTrainerName(account.id) };
  });

  app.get(TRAINER_NAME_CHECK_PATH, async (req, reply): Promise<TrainerNameCheckResponse | FastifyReply> => {
    const account = trainerGate(req, reply);
    if (!account) return reply;
    const v = validateTrainerName((req.query as { name?: unknown }).name);
    if (!v) return { ok: false, reason: "invalid_name" };
    const mine = getTrainerName(account.id);
    if (nameTaken(v.key) && mine?.toLowerCase() !== v.key) return { ok: false, reason: "name_taken" };
    return { ok: true };
  });

  app.put(TRAINER_NAME_PATH, async (req, reply): Promise<TrainerNameResponse | FastifyReply> => {
    const account = trainerGate(req, reply);
    if (!account) return reply;
    const v = validateTrainerName(((req.body ?? {}) as Partial<TrainerNameSetRequest>).name);
    if (!v) return reply.code(400).send({ error: "invalid_name" });
    db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(account.id, Date.now());
    if (getTrainerName(account.id) !== null) return reply.code(409).send({ error: "name_already_set" });
    if (nameTaken(v.key)) return reply.code(409).send({ error: "name_taken" });
    try {
      // NULL 일 때만 저장. 같은 이름 동시 요청은 UNIQUE 인덱스가 하나만 통과시킨다.
      const r = db.prepare(`UPDATE players SET trainer_name = ?, trainer_name_key = ? WHERE id = ? AND trainer_name IS NULL`).run(v.name, v.key, account.id);
      if (r.changes === 0) return reply.code(409).send({ error: "name_already_set" });
    } catch (e) {
      if ((e as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE") return reply.code(409).send({ error: "name_taken" });
      throw e;
    }
    return { name: v.name };
  });

  const hasStarter = (accountId: string) =>
    db.prepare(`SELECT 1 FROM starter_offers WHERE account_id = ? AND chosen_creature_id IS NOT NULL`).get(accountId) !== undefined;

  app.get(TOWNS_PATH, async (req, reply): Promise<TownsResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    const row = db.prepare(`SELECT selected_town AS s FROM players WHERE id = ?`).get(g.account.id) as { s: number } | undefined;
    return {
      towns: g.data.towns.map((t) => ({ generation: t.generation, nameKo: t.nameKo })),
      selected: effectiveTown(g.data, row?.s ?? 1),
    };
  });

  app.put(TOWN_PATH, async (req, reply): Promise<TownSelectResponse | FastifyReply> => {
    const g = playerGate(req, reply);
    if (!g) return reply;
    const generation = ((req.body ?? {}) as Partial<TownSelectRequest>).generation;
    if (typeof generation !== "number" || !Number.isInteger(generation) || generation < 1 || generation > g.data.towns.length)
      return reply.code(400).send({ error: "invalid_request" });
    if (!hasStarter(g.account.id)) return reply.code(409).send({ error: "starter_required" });
    db.prepare(`UPDATE players SET selected_town = ? WHERE id = ?`).run(generation, g.account.id);
    return { selected: generation };
  });

  // ---- 채팅 (참가자 전용). 요청 본문은 로그에 남기지 않는다(Fastify 기본 로거는 본문을 찍지 않는다). ----
  const chatErr = (e: unknown, reply: FastifyReply) => {
    if (e instanceof ChatError) {
      if (e.retryAfterSec !== undefined) reply.header("retry-after", String(e.retryAfterSec));
      return reply.code(e.status).send(e.retryAfterSec === undefined ? { error: e.code } : { error: e.code, retryAfterSec: e.retryAfterSec });
    }
    throw e;
  };
  const chatAccount = (req: Parameters<typeof authenticate>[1], reply: FastifyReply) => requireRole(db, req, reply, "player");
  type ListQuery = { before?: unknown; limit?: unknown };

  app.get(CHAT_GLOBAL_PATH, async (req, reply) => {
    const me = chatAccount(req, reply);
    if (!me) return reply;
    try {
      return listGlobal(db, me.id, req.query as ListQuery);
    } catch (e) {
      return chatErr(e, reply);
    }
  });

  app.post(CHAT_GLOBAL_PATH, async (req, reply) => {
    const account = chatAccount(req, reply);
    if (!account) return reply;
    const b = (req.body ?? {}) as Partial<ChatSendRequest>;
    try {
      const sent = sendGlobal(db, account.id, b.clientMessageId, b.body, chatClock.now());
      if (sent.created) {
        for (const id of onlinePlayerIds(db, wsRegistry.connectedAccountIds()))
          wsRegistry.sendToAccount(id, { type: "chat_global", message: sent.response.message });
      }
      return sent.response;
    } catch (e) {
      return chatErr(e, reply);
    }
  });

  app.put(CHAT_GLOBAL_READ_PATH, async (req, reply) => {
    const account = chatAccount(req, reply);
    if (!account) return reply;
    try {
      return markGlobalRead(db, account.id, ((req.body ?? {}) as Partial<ChatReadRequest>).lastReadId);
    } catch (e) {
      return chatErr(e, reply);
    }
  });

  app.get(CHAT_DMS_PATH, async (req, reply) => {
    const account = chatAccount(req, reply);
    if (!account) return reply;
    return listDmConversations(db, account.id);
  });

  app.get(CHAT_PLAYERS_PATH, async (req, reply) => {
    const account = chatAccount(req, reply);
    if (!account) return reply;
    return listChatPlayers(db, account.id, wsRegistry.connectedAccountIds());
  });

  app.get(`${CHAT_DM_PATH}/:loginId`, async (req, reply) => {
    const account = chatAccount(req, reply);
    if (!account) return reply;
    try {
      return listDm(db, account.id, (req.params as { loginId: string }).loginId, req.query as ListQuery);
    } catch (e) {
      return chatErr(e, reply);
    }
  });

  app.post(`${CHAT_DM_PATH}/:loginId`, async (req, reply) => {
    const account = chatAccount(req, reply);
    if (!account) return reply;
    const b = (req.body ?? {}) as Partial<ChatSendRequest>;
    try {
      const sent = sendDm(db, account.id, (req.params as { loginId: string }).loginId, b.clientMessageId, b.body, chatClock.now());
      if (sent.created) {
        const ev = { type: "chat_dm", message: sent.response.message } as const;
        wsRegistry.sendToAccount(account.id, ev);
        wsRegistry.sendToAccount(sent.recipientId, ev);
      }
      return sent.response;
    } catch (e) {
      return chatErr(e, reply);
    }
  });

  app.put(`${CHAT_DM_PATH}/:loginId/read`, async (req, reply) => {
    const account = chatAccount(req, reply);
    if (!account) return reply;
    try {
      return markDmRead(db, account.id, (req.params as { loginId: string }).loginId, ((req.body ?? {}) as Partial<ChatReadRequest>).lastReadId);
    } catch (e) {
      return chatErr(e, reply);
    }
  });

  // ---- WebSocket: 첫 메시지로 토큰 인증, 계정당 하나만 유지 ----
  app.register(async (scope) => {
    scope.get(WS_PATH, { websocket: true }, (ws) => {
      let accountId: string | null = null;
      let alive = true;
      const authTimer = setTimeout(() => {
        if (!accountId) wsRegistry.closeSocket(ws, { type: "session_invalid" }, WS_CLOSE_SESSION_INVALID);
      }, authTimeoutMs);
      const pingTimer = setInterval(() => {
        if (!alive) {
          ws.terminate();
          return;
        }
        alive = false;
        try {
          ws.ping();
        } catch {
          /* 닫히는 중 */
        }
      }, pingIntervalMs);
      ws.on("pong", () => {
        alive = true;
      });
      ws.on("close", () => {
        clearTimeout(authTimer);
        clearInterval(pingTimer);
        if (accountId) {
          boxTimer.detach(accountId, ws);
          wsRegistry.unregister(accountId, ws);
          // 같은 계정이 새 소켓으로 바뀐 경우에는 위치를 지우지 않는다.
          if (!wsRegistry.isConnected(accountId)) {
            duels?.onDisconnect(accountId);
            trades?.onDisconnect(accountId);
            presence.leave(accountId);
            keyRelay.leave(accountId);
            surf.forget(accountId);
            pushRoster();
          }
        }
      });
      ws.on("error", () => ws.terminate());
      ws.on("message", (raw: Buffer) => {
        alive = true;
        let msg: Partial<WsClientMessage> | null = null;
        try {
          msg = JSON.parse(raw.toString()) as Partial<WsClientMessage>;
        } catch {
          msg = null;
        }
        if (!accountId) {
          // 인증 전에는 auth 메시지만 받는다.
          const account =
            msg?.type === "auth" && typeof msg.token === "string" ? authenticateToken(db, msg.token) : null;
          if (!account) {
            wsRegistry.closeSocket(ws, { type: "session_invalid" }, WS_CLOSE_SESSION_INVALID);
            return;
          }
          clearTimeout(authTimer);
          accountId = account.id;
          wsRegistry.register(account.id, ws);
          duels?.onConnect(account.id);
          wsRegistry.sendTo(ws, { type: "ready", account });
          boxTimer.attach(account.id, ws);
          rosterSent.delete(account.id); // 새 연결은 목록을 처음부터 받는다
          pushRoster();
          return;
        }
        if (msg?.type === "ping") wsRegistry.sendTo(ws, { type: "pong" });
        else if (msg?.type === "pause") boxTimer.setPaused(accountId, ws, true);
        else if (msg?.type === "resume") boxTimer.setPaused(accountId, ws, false);
        else if (msg?.type === "pos") {
          const accepted = presence.update(accountId, msg);
          if (!accepted) return;
          // 소켓 재연결 시 앱은 마지막 위치만 재전송한다. 물 위였다면 기존 승선 조건을 다시 확인한다.
          if (accepted.mode === "surf" && accepted.layer === 0 && gameData && !trades?.active(accountId) && !duels?.inDuel(accountId)) {
            surf.resume(db, gameData, accountId);
          }
          if (leagueActive.delete(accountId)) leagueReset(db, accountId); // 포켓몬리그 연전 중 필드로 나갔다
        }
        else if (msg?.type === "pos_hide") presence.leave(accountId);
        else if (msg?.type === "keys") keyRelay.relay(accountId, (msg as { n?: unknown }).n);
      });
    });
  });

  // ---- 계정·세션 ----
  app.post(AUTH_LOGIN_PATH, async (req, reply): Promise<LoginResponse | { error: string }> => {
    const body = (req.body ?? {}) as Partial<LoginRequest>;
    const result = await login(db, body.loginId as string, body.password as string);
    if (!result) {
      reply.code(401);
      return { error: "invalid_credentials" };
    }
    wsRegistry.notifySessionReplaced(result.account.id);
    return result;
  });

  app.post(AUTH_LOGOUT_PATH, async (req, reply) => {
    const accountId = logout(db, readBearer(req));
    if (accountId) wsRegistry.notifySessionInvalid(accountId);
    reply.code(204);
  });

  app.get(AUTH_ME_PATH, async (req, reply): Promise<MeResponse | { error: string }> => {
    const account = authenticate(db, req);
    if (!account) {
      reply.code(401);
      return { error: "session_invalid" };
    }
    return { account };
  });

  app.post(AUTH_SIGNUP_PATH, async (req, reply): Promise<LoginResponse | { error: string }> => {
    const b = (req.body ?? {}) as Partial<SignupRequest>;
    const nowMs = (opts.clock ?? realClock).now();
    const wait = checkAttemptLimit(db, "signup", req.ip, nowMs);
    if (wait !== null) {
      reply.code(429).header("retry-after", String(wait));
      return { error: "too_many_attempts", retryAfterSec: wait } as unknown as { error: string };
    }
    const r = await signup(db, b.inviteCode, b.loginId, b.password, nowMs);
    if (!r.ok) {
      recordAttemptFailure(db, "signup", req.ip, nowMs);
      reply.code(r.error === "login_id_taken" ? 409 : 400);
      return { error: r.error };
    }
    return r.response;
  });

  app.post(AUTH_RESET_PASSWORD_PATH, async (req, reply) => {
    const b = (req.body ?? {}) as Partial<ResetPasswordRequest>;
    const nowMs = (opts.clock ?? realClock).now();
    const key = typeof b.loginId === "string" ? b.loginId : "";
    const wait = checkAttemptLimit(db, "reset", key, nowMs);
    if (wait !== null) {
      reply.code(429).header("retry-after", String(wait));
      return { error: "too_many_attempts", retryAfterSec: wait };
    }
    const r = await resetPassword(db, b.loginId, b.resetCode, b.newPassword, nowMs);
    if (!r.ok) {
      recordAttemptFailure(db, "reset", key, nowMs);
      reply.code(400);
      return { error: r.error };
    }
    wsRegistry.notifySessionInvalid(r.accountId);
    reply.code(204);
  });

  // ---- 운영자 API ----
  app.post(ADMIN_INVITES_PATH, async (req, reply): Promise<InviteCreateResponse | FastifyReply> => {
    const admin = requireRole(db, req, reply, "admin");
    if (!admin) return reply;
    return createInvite(db, admin.id);
  });

  app.get(ADMIN_INVITES_PATH, async (req, reply): Promise<InviteListItem[] | FastifyReply> => {
    if (!requireRole(db, req, reply, "admin")) return reply;
    return listInvites(db);
  });

  app.get(ADMIN_ACCOUNTS_PATH, async (req, reply): Promise<AdminAccountItem[] | FastifyReply> => {
    if (!requireRole(db, req, reply, "admin")) return reply;
    return listAccounts(db);
  });

  app.post(`${ADMIN_ACCOUNTS_PATH}/:id/reset-code`, async (req, reply): Promise<ResetCodeResponse | FastifyReply | { error: string }> => {
    if (!requireRole(db, req, reply, "admin")) return reply;
    const code = issueResetCode(db, (req.params as { id: string }).id);
    if (!code) {
      reply.code(404);
      return { error: "not_found" };
    }
    return { code };
  });

  app.delete(`${ADMIN_ACCOUNTS_PATH}/:id`, async (req, reply): Promise<FastifyReply | { error: string }> => {
    const admin = requireRole(db, req, reply, "admin");
    if (!admin) return reply;
    const id = (req.params as { id: string }).id;
    const r = deleteAccount(db, id, admin.id);
    if (!r.ok) {
      reply.code(r.error === "not_found" ? 404 : 403);
      return { error: r.error };
    }
    // 접속 중이면 연결을 닫는다(닫힐 때 위치·목록에서도 빠진다). 접속이 없어도 위치 기록은 지운다.
    wsRegistry.notifySessionInvalid(id);
    presence.leave(id);
    surf.forget(id);
    pushRoster();
    app.log.info({ loginId: r.loginId }, "account deleted");
    return reply.code(204).send();
  });

  return app;
}
