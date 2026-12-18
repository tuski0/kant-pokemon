import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { advanceFrame, boardSurfStep, bridgeCells, bridgeLayerOf, cameraOrigin, currentDir, heroCell, initialWalk, otherRender, pressDir, releaseDir, renderLayer, renderPos, resumeFieldCell, sheetMode, type BridgeDef, type Dir, type MapAttach, type MapExit, type MoveMode, type OtherWalker, type WalkInput, type WalkState } from "@kant/field";
import { drawBerryTrees, drawBoulder, drawCutTree, drawPickup, drawSmashRock } from "@kant/field";
import { fieldKeysEnabled, useFieldKeysEnabled } from "./fieldInput";
import { blockOccupied, blockedCells } from "./fieldBlock";
import { giftToastLines } from "./boxGift";
import { splitFloor } from "./fieldFloor";
import { beginIndoorField, indoorObjectVisible, inFieldArea } from "./indoorField";
import { objectOpacity, type OccludingPlacement } from "./fieldOcclusion";
import { useServerUrl } from "./hooks";
import { startSession } from "./BattleScreen";
import { alphPuzzleOfDoor, interiorKindOfDoor, PLAZA, timePeriodAt, type EventGiftResponse, type GymTrainersResponse, type LegendariesResponse, type PickupsResponse, type PickupTakeResponse, type WildResponse } from "@kant/shared";
import { sfx } from "./sound";
import { aLabel, dirOf, dirOfCode, isA, isBikeKey, isFishKey, isReelKey, isRunCode, isRunKey, reelLabel, useControls } from "./keymap";
import { type FishingRun, startFishing } from "./fishing";
import { useUi } from "./ui";
import { areaNameAt, bannerFor, cellDebugText } from "./worldAreas";
import { enterNorthGate, exitNorthGate } from "./goldenrodGate";
import { fieldExitHint, warpAt, warpContinuation, warpFrame, type WarpCell } from "./warp";
import { setFacingSource, setFieldLoc } from "./fieldLoc";
import { blocksField, playerInFront } from "./duelLogic";
import { getDuel, openDuelSelect, subscribeDuel } from "./duelState";
import { subscribeTrade, tradeBlocks } from "./tradeState";
import { type FlyDetail, flyArriveText } from "./flyTown";
import { cutErrorText, cutSuccessText, standingTrees, treeInFront, treeKey, type TreeCell } from "./cutTree";
import { BerryDay, berryErrorText, berryInFront, berrySuccessText, type BerryCell } from "./berryTrees";
import { pickupErrorText, pickupInFront, pickupSuccessText, rockErrorText, rockSuccessText, standingPickups, type PickupCell } from "./rockSmash";
import { BOULDER_STUCK_TEXT, boulderCells, boulderInFront, boulderPushTarget, climbAskText, climbErrorText, climbMove, climbSuccessText, fallErrorText, fallMove, fallSuccessText, strengthErrorText, strengthSuccessText, type FallRect } from "./fieldMoves";
import { approachCells, dirToward, fieldTrainerError, NPC_ROW, isTalker, opposite as oppositeDir, sightedFieldTrainer, trainerBlockCells, trainerInFront, type FieldTrainer } from "./fieldTrainers";
import { dismounts, fishErrorText, isWaterCell, surfErrorText, surfSuccessText, waterInFront } from "./surfWater";
import { nearTiles, nextTile } from "./baseTiles";
import { eventNow, syncedNowMs, tintFor, useGameClock } from "./timePeriod";
import { drawWeather, weatherAmount, WEATHER_FRAME_MS, type WeatherKind } from "./weather";
import { redNpcFor } from "./redNpc";
import { effectiveWeather, eventGiftError, eventGiftText, eventNpcFor, isEventNpc } from "./eventNpc";
import { drawNightLights, type NightLight } from "./nightLights";
import { canFollow, followCell, followOther, followReaction, followRect, followStep, lostOwner, placeFollower } from "./follower";
import { useFieldLoc } from "./fieldLoc";
import { areaMapAt } from "./worldAreas";
import { drawSparkle, sparkleCell, treasureError, treasureInFront, treasureText } from "./treasure";
import { isRareCell, outdoorMapId, rareCell, rareErrorText, rareIdOf, rarePickText } from "./rareBall";

type SpriteInfo = { ax: number; ay: number; w: number; h: number; ox: number; oy: number };
type WorldJson = {
  tile: number;
  w: number;
  h: number;
  start: { x: number; y: number };
  collision: string[];
  heights: string[];
  /** 바닥 그림 조각(world-base-<열>-<줄>.png, 한 변 size 칸). 옛 서버 파일에는 없다(그때는 world-base.png 한 장) */
  baseTiles?: { size: number; cols: number; rows: number };
  sprites: Record<string, SpriteInfo>;
  objects: ({ id: string; b: number; floor?: boolean } & OccludingPlacement)[];
  /** 지도 위치(칸)와 구간 번호("1"~"5", "town", "none") */
  maps: { id: string; name?: string; region?: string; section: string; indoor?: boolean; weather?: WeatherKind; x: number; y: number; w: number; h: number }[];
  /** 타운맵: 구간 한 장 그림(map-<id>.png)의 칸당 픽셀, 지도별 출구, 연결 구간 조각의 자리. 옛 서버 파일에는 없다 */
  mapPics?: { px: number };
  exits?: MapExit[];
  attach?: MapAttach[];
  /** 밤 불빛 자리(월드 칸 좌표). 옛 서버 파일에는 없다 */
  lights?: NightLight[];
  /** 건물 문(월드 칸 좌표) */
  doors: { x: number; y: number; interior: string; name: string }[];
  /** 지도 사이 순간 이동(월드 칸 좌표). 옛 서버 파일에는 없다 */
  warps?: WarpCell[];
  /** 풀베기 나무가 선 칸(월드 칸 좌표). 옛 서버 파일에는 없다 */
  trees?: TreeCell[];
  /** 바위깨기 바위가 선 칸(월드 칸 좌표). 옛 서버 파일에는 없다 */
  rocks?: TreeCell[];
  /** 괴력으로 미는 큰 바위(월드 칸 좌표, 처음 자리). 옛 서버 파일에는 없다 */
  boulders?: TreeCell[];
  /** 폭포 직사각형(월드 칸 좌표, 양 끝 포함). 옛 서버 파일에는 없다 */
  waterfalls?: FallRect[];
  /** 암벽오르기 암벽 직사각형(월드 칸 좌표, 닿는 것끼리 한 줄). 옛 서버 파일에는 없다 */
  rockClimbs?: FallRect[];
  /** 고정 위치 줍기 아이템(월드 칸 좌표, 계정당 한 번). 옛 서버 파일에는 없다 */
  pickups?: PickupCell[];
  /** 열매나무(월드 칸 좌표, 나무마다 하루에 한 번). frame 은 berry-tree.png 의 열매 칸. 옛 서버 파일에는 없다 */
  berries?: BerryCell[];
  /** 다리(월드 칸 좌표, 위·아래 두 층). 옛 서버 파일에는 없다 */
  bridges?: BridgeDef[];
  /** 전설 포켓몬이 선 칸(월드 칸 좌표). 옛 서버 파일에는 없다 */
  legendaries?: { id: string; species: number; level: number; x: number; y: number }[];
  /** 필드 트레이너·말 거는 사람(월드 칸 좌표). 옛 서버 파일에는 없다 */
  trainers?: FieldTrainer[];
  /** 얼음 바닥 칸(월드 칸 좌표): 밟으면 같은 방향으로 미끄러진다. 옛 서버 파일에는 없다 */
  ice?: { x: number; y: number }[];
};
type Placement = WorldJson["objects"][number];
type PropImage = HTMLImageElement | HTMLCanvasElement;
type Resources = {
  world: WorldJson;
  heights: number[][];
  /** 바닥 그림 조각 [줄][열]. 옛 서버면 한 장짜리를 1x1 조각으로 담는다. tileCells = 조각 한 변(칸), 한 장짜리는 0.
   * 조각은 주인공 둘레부터 받고 나머지는 뒤에서 받으므로, 아직 안 받은 조각은 null(그 자리는 바탕색으로 그린다). */
  base: (HTMLImageElement | null)[][];
  /** 바닥 그림 조각 주소 [줄][열] */
  baseSrc: string[][];
  tileCells: number;
  objs: HTMLImageElement;
  heroes: Record<MoveMode, HTMLImageElement>;
  /** 내 주인공의 파도타기 그림이 서버에 있는가(없는 옛 서버면 임시 튜브로 그린다) */
  hasSurfSheet: boolean;
  /** 서버 그림이 누락되면 같은 픽셀을 앱에서 그린다. 통행·상호작용 판정은 그림 로딩과 무관하다. */
  treeImg: PropImage;
  rockImg: PropImage;
  boulderImg: PropImage;
  pickupImg: PropImage;
  berryImg: PropImage | null;
  /** 다리 위층 그림(48x24: 가로 다리 칸 + 세로 다리 칸). 없는 옛 서버면 null(다리 가운데는 그림 없이 걷기만 된다) */
  deckImg: HTMLImageElement | null;
  /** 다리 가운데 칸(위층) 목록: 월드 칸 좌표와 다리 방향 */
  deckCells: { x: number; y: number; axis: "h" | "v" }[];
  /** 발밑 줄(b)별 오브젝트(바닥 장식 제외) */
  rows: Placement[][];
  /** 걸을 수 있는 바닥 장식(계단 등). 캐릭터보다 먼저 그린다. */
  floor: Placement[];
};

type Other = { name: string; trainer: string | null; w: OtherWalker; /** 이 사람 대표 포켓몬이 따라오는 모습(화면에서만 계산) */ follow?: OtherWalker };
type PresenceEvent =
  | { type: "presence"; id: string; name: string; trainer: string | null; x: number; y: number; dir: Dir; mode: MoveMode; ms: number }
  | { type: "presence_leave"; id: string }
  | { type: "roster"; players: { id: string; speciesId: number; shiny?: boolean }[] }
  | { type: "box_gift"; byName: string; reward: { kind: string; creature?: { nameKo: string }; cd?: { nameKo: string } } }
  | { type: "time_levelup"; ups: { nameKo: string; level: number; evolve: boolean }[] };
type Sheets = Record<MoveMode, HTMLImageElement>;

/** 풀숲 칸에 도착할 때마다 야생 포켓몬을 만날 확률 */
const ENCOUNTER_RATE = 0.1;
const HERO_CELL = 48; // hero-*.png 한 칸(px)
const HERO_FEET = 45; // 칸 위에서 발까지(px)
/** 다른 플레이어 그림을 못 받았을 때 다시 받기까지 기다리는 시간(ms) */
const SHEET_RETRY_MS = 5000;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`그림을 못 받았다: ${src}`));
    img.src = src;
  });
}

/** 서버가 PNG로 만드는 바로 그 그림을 한 번만 생성한다. 보이지 않는 벽이나 공짜 통과가 생기지 않는다. */
async function loadProp(src: string, draw: () => { w: number; h: number; data: Uint8Array }): Promise<PropImage> {
  try {
    return await loadImage(src);
  } catch {
    const { w, h, data } = draw();
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("장애물 그림을 그릴 수 없다.");
    const image = ctx.createImageData(w, h);
    image.data.set(data);
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
}

const walkable = (w: WorldJson, x: number, y: number) => ".g".includes(w.collision[y]?.[x] ?? "#");

/** 파도타기 중 그리는 임시 탈것(원작 파도타기 포켓몬 그림은 아직 없다): 발이 가려지고 물색 튜브가 몸 아래에 걸린다. */
function paintSurfRing(ctx: CanvasRenderingContext2D, cx: number, footY: number, t: number): void {
  const bob = Math.sin(t / 260) * 1;
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(cx, footY - 1 + bob, 20, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e8553d";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, footY - 4 + bob, 15, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#4aa8ff";
  ctx.beginPath();
  ctx.ellipse(cx, footY - 5 + bob, 8, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 광장 지도의 한가운데에서 가장 가까운 걸을 수 있는 칸(광장이 없으면 시작 칸). */
function plazaCenter(w: WorldJson): { x: number; y: number } {
  const m = w.maps?.find((mm) => mm.id === "plaza");
  if (!m) return w.start;
  const cx = m.x + Math.floor(m.w / 2);
  const cy = m.y + Math.floor(m.h / 2);
  let best = w.start;
  let bestD = Infinity;
  for (let y = m.y; y < m.y + m.h; y++)
    for (let x = m.x; x < m.x + m.w; x++) {
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (d < bestD && walkable(w, x, y)) {
        best = { x, y };
        bestD = d;
      }
    }
  return best;
}

async function loadResources(url: string, trainer: string): Promise<Resources> {
  const res = await fetch(`${url}/field/world.json`);
  if (!res.ok) throw new Error(`world.json ${res.status}`);
  const world = (await res.json()) as WorldJson;
  const bt = world.baseTiles;
  const baseNames = bt ? Array.from({ length: bt.rows }, (_, ty) => Array.from({ length: bt.cols }, (_, tx) => `world-base-${tx}-${ty}`)) : [["world-base"]];
  const [objs, walk] = await Promise.all(["world-objects", `hero-${trainer}-walk`].map((n) => loadImage(`${url}/field/${n}.png`)));
  const baseSrc = baseNames.map((row) => row.map((n) => `${url}/field/${n}.png`));
  // 조각으로 나뉜 지도는 여기서 받지 않는다(시작 칸을 안 뒤 둘레부터 받는다, baseTiles.ts). 옛 서버의 한 장짜리만 바로 받는다.
  const base: (HTMLImageElement | null)[][] = bt ? baseSrc.map((row) => row.map(() => null)) : [[await loadImage(baseSrc[0]![0]!)]];
  // 달리기·자전거 그림이 없는 주인공(레드)은 걷기 그림으로 대신한다.
  const [run, bike] = await Promise.all(
    ["run", "bike"].map((m) => loadImage(`${url}/field/hero-${trainer}-${m}.png`).catch(() => walk!)),
  );
  const surf = await loadImage(`${url}/field/hero-${trainer}-surf.png`).catch(() => null);
  const [treeImg, rockImg, pickupImg, berryImg, boulderImg] = await Promise.all([
    loadProp(`${url}/field/tree-cut.png`, drawCutTree),
    loadProp(`${url}/field/rock-smash.png`, drawSmashRock),
    loadProp(`${url}/field/pickup.png`, drawPickup),
    world.berries?.length ? loadProp(`${url}/field/berry-tree.png`, drawBerryTrees) : null,
    loadProp(`${url}/field/boulder.png`, drawBoulder),
  ]);
  const deckImg = world.bridges && world.bridges.length > 0 ? await loadImage(`${url}/field/bridge-deck.png`).catch(() => null) : null;
  const deckCells = (world.bridges ?? []).flatMap((b) => bridgeCells(b).filter((c) => c.kind === "deck").map((c) => ({ x: c.x, y: c.y, axis: b.axis })));
  const { rows, floor } = splitFloor(world.objects, world.h + 12);
  return { world, rockImg, pickupImg, berryImg, boulderImg, heights: world.heights.map((r) => r.split("").map(Number)), base, baseSrc, tileCells: bt?.size ?? 0, objs: objs!, heroes: { walk: walk!, run: run!, bike: bike!, surf: surf ?? walk! }, hasSurfSheet: surf !== null, treeImg, deckImg, deckCells, rows, floor };
}

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

/**
 * 위 화면의 필드: 주인공이 화면 가운데에서 걷는다. 움직이는 동안만 requestAnimationFrame 으로 다시 그린다.
 * visible 이 false 면(상자 결과·강점 보기 등이 위 화면을 쓰는 중) 숨기고 키도 받지 않는다. 상태는 그대로 둔다.
 */
/** 시간대 색 덧씌움(아침 주황·밤 푸른 어둠). 바깥 지도에만, 동굴 같은 안쪽 지도는 그대로. 바뀔 때 3초에 걸쳐 부드럽게. 자기 안에서만 다시 그린다. */
function TimeTint({ url, lightRef }: { url: string; lightRef: RefObject<HTMLCanvasElement | null> }) {
  const { period } = useGameClock(url);
  const loc = useFieldLoc();
  const indoor = !!loc && !!areaMapAt(loc.maps, loc.x, loc.y)?.indoor;
  const t = tintFor(period, indoor);
  // 불빛 캔버스(FieldView 가 매 프레임 그린다)는 밤 바깥에서만 보인다. 어둠과 같이 3초에 걸쳐 나타난다.
  const lit = period === "night" && !indoor;
  return (
    <>
      <div className="time-tint" aria-hidden="true" style={{ background: t.color, opacity: t.opacity }} />
      <canvas ref={lightRef} className="time-lights" aria-hidden="true" style={{ opacity: lit ? 1 : 0 }} />
    </>
  );
}

/**
 * 날씨 덧씌움(눈·비·안개, 보기만). 지도 `weather:` 줄의 지역에서 바깥일 때만 캔버스 하나를 그린다. 초당 20번으로 묶고, 숨겨진 창에서는 그리지 않는다.
 * 비는 서버 시각 기준 20분 주기(shared rainAmount)라 모두가 같다. 시간대 어둠(z 4)·불빛(z 5)보다 위(z 5)에 놓되 눈·비는 가볍게 보이게 한다.
 */
function WeatherLayer() {
  const loc = useFieldLoc();
  const area = loc ? areaMapAt(loc.maps, loc.x, loc.y) : null;
  // 광장은 이벤트 기간에 눈(크리스마스)·불꽃(새해)이 덧씌워진다. 어느 쪽인지는 프레임마다 판정한다(자정에 저절로 바뀐다).
  const outdoor = !!area && !area.indoor;
  const areaId = area?.id;
  const mapWeather = area?.weather;
  const watch = outdoor && (!!mapWeather || areaId === "plaza");
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!watch) return;
    const c = ref.current;
    if (!c) return;
    let last = 0;
    let raf = 0;
    let shown = false;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || t - last < WEATHER_FRAME_MS) return;
      last = t;
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (w === 0 || h === 0) return;
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const ctx = c.getContext("2d");
      if (!ctx) return;
      const ms = syncedNowMs();
      const k = effectiveWeather(areaId, mapWeather, eventNow());
      if (!k) {
        if (shown) ctx.clearRect(0, 0, w, h);
        shown = false;
        return;
      }
      shown = true;
      // 불꽃은 낮에는 약하게(0.5), 밤에는 또렷하게
      const amount = k === "fireworks" ? (timePeriodAt(ms) === "night" ? 1 : 0.5) : weatherAmount(k, ms);
      drawWeather(ctx, k, w, h, ms, amount);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [watch, areaId, mapWeather]);
  if (!watch) return null;
  return <canvas ref={ref} className="weather-layer" aria-hidden="true" />;
}

/** 이스터에그 ④: 지금 차례인 보물찾기 칸이 5칸 안이면 그 칸에 작은 반짝임(나에게만). 날씨 캔버스처럼 초당 20번(WEATHER_FRAME_MS)으로 묶어 그리고, 차례 칸이 가까울 때만 그린다. */
function TreasureSparkle({ walkRef, resRef, progressRef }: { walkRef: RefObject<WalkState | null>; resRef: RefObject<Resources | null>; progressRef: RefObject<number> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let last = 0;
    let raf = 0;
    let shown = false;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || t - last < WEATHER_FRAME_MS) return;
      last = t;
      const st = walkRef.current;
      const r = resRef.current;
      const cell = st && r ? sparkleCell(r.world.maps, progressRef.current ?? 0, st) : null;
      if (!cell || !st || !r) {
        if (shown) c.getContext("2d")?.clearRect(0, 0, c.width, c.height);
        shown = false;
        return;
      }
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (w === 0 || h === 0) return;
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const ctx = c.getContext("2d");
      if (!ctx) return;
      const T = r.world.tile;
      const pos = renderPos(st);
      const cam = cameraOrigin(pos.x, pos.y, T, w, h);
      ctx.clearRect(0, 0, w, h);
      drawSparkle(ctx, cell.x * T + T / 2 - cam.x, cell.y * T + T / 2 - cam.y, T, Date.now());
      shown = true;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [walkRef, resRef, progressRef]);
  return <canvas ref={ref} className="weather-layer" aria-hidden="true" />;
}

export function FieldView({ visible, fallbackLabel }: { visible: boolean; fallbackLabel: string }) {
  const url = useServerUrl();
  const fieldInputOn = useFieldKeysEnabled();
  useControls();
  const urlRef = useRef(url);
  urlRef.current = url;
  const { trainer, owned, battle, setBattle, setPlace, setInterior, setScene } = useUi();
  const encounterBusy = useRef(false);
  const ownedRef = useRef(owned);
  ownedRef.current = owned;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lightRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [climbHint, setClimbHint] = useState(false);
  const [exitHint, setExitHint] = useState<string | null>(null);
  const lastClimbHint = useRef<{ world: Resources["world"]; square: string | null; show: boolean } | null>(null);
  // 지역 이름판: 새 구간에 들어가면 위 화면 왼쪽 위에 잠깐 보인다.
  const [banner, setBanner] = useState<{ name: string; n: number } | null>(null);
  const lastArea = useRef<string | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerN = useRef(0);
  useEffect(() => () => void (bannerTimer.current && clearTimeout(bannerTimer.current)), []);
  useEffect(() => () => void (rareTimer.current && clearTimeout(rareTimer.current)), []);
  // 타운맵이 내 방향 화살표를 그리려고 읽는다.
  useEffect(() => {
    setFacingSource(() => walk.current?.facing);
    return () => setFacingSource(null);
  }, []);
  const res = useRef<Resources | null>(null);
  const walk = useRef<WalkState | null>(null);
  const keys = useRef({ held: [] as Dir[], run: false, bike: false });
  // 방향키를 누르거나 뗄 때마다 늘어난다. 워프 중에 키가 바뀌었으면 앞서 누르던 걸음을 이어 가지 않는다.
  const directionEpoch = useRef(0);
  const raf = useRef(0);
  const last = useRef(0);
  const others = useRef(new Map<string, Other>());
  // 데리고 걷기: 내 대표(종·이로치)와 그 모습, 접속자별 대표(roster), 걷기 시트 캐시("n|s" + 종 번호, 없는 그림은 "none")
  const myRep = useRef<{ speciesId: number | null; shiny: boolean }>({ speciesId: null, shiny: false });
  const follower = useRef<OtherWalker | null>(null);
  const followMoveKey = useRef("");
  const rosterRep = useRef(new Map<string, { speciesId: number; shiny: boolean }>());
  const followSheets = useRef(new Map<string, HTMLImageElement | "loading" | "none">());
  const followBusy = useRef(false);
  const sheetCache = useRef(new Map<string, Sheets | "loading">());
  const sentKey = useRef("");
  // 말풍선: 보낸 사람(내 것은 "me", 남은 계정 id)별 마지막 전체 채팅
  const bubbles = useRef(new Map<string, { text: string; until: number; msgId: number }>());
  const lastCenter = useRef<Resources["world"]["doors"][number] | null>(null);
  // 베어 낸 풀베기 나무(월드 칸 키). 이 화면이 켜져 있는 동안만 메모리에 둔다(저장·전송 없음).
  const cutKeys = useRef(new Set<string>());
  const cutBusy = useRef(false);
  // 부순 바위(월드 칸 키, 메모리만: 앱을 다시 켜면 다시 놓인다)와 이미 주운 줍기 아이템 id(서버 기록을 받아 둔다)
  const smashKeys = useRef(new Set<string>());
  const smashBusy = useRef(false);
  const takenPickups = useRef(new Set<string>());
  const pickupBusy = useRef(false);
  /** 이스터에그 ⑤ 희귀 아이템볼: 서버가 이 구간에서 나에게만 내려 준 볼(없으면 null)과 지금 구간 id. 구간을 나가면 지운다. */
  const rareBall = useRef<{ id: string; x: number; y: number } | null>(null);
  const rareMap = useRef<string | null>(null);
  const rareTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const berryDay = useRef(new BerryDay());
  const berryBusy = useRef(false);
  const treasureBusy = useRef(false);
  const treasureProgress = useRef(0); // 서버 진행(보물찾기 반짝임 칸 계산용)
  // 괴력으로 민 바위(처음 자리 키 → 지금 자리, 메모리만: 앱을 다시 켜면 제자리)와 폭포 이동 중 표시
  const boulderMoves = useRef(new Map<string, TreeCell>());
  const boulderBusy = useRef(false);
  const fallBusy = useRef(false);
  const climbBusy = useRef(false);
  // 파도타기 중(앱 메모리). 올라탈 때 서버가 조건과 위치를 확인하고, 땅을 밟으면 내린다.
  const surfing = useRef(false);
  const surfBusy = useRef(false);
  const fishBusy = useRef(false);
  const fishRun = useRef<FishingRun | null>(null);
  // 장애물 위치는 서버가 보낸 배치와 게임 진행 상태로만 판단한다.
  const treesNow = (r: Resources): TreeCell[] => standingTrees(r.world.trees, cutKeys.current);
  const rocksNow = (r: Resources): TreeCell[] => standingTrees(r.world.rocks, smashKeys.current);
  const bouldersNow = (r: Resources): TreeCell[] => boulderCells(r.world.boulders, boulderMoves.current);
  const pickupsNow = (r: Resources): PickupCell[] => [...standingPickups(r.world.pickups, takenPickups.current), ...rareCell(rareBall.current)];
  const berriesNow = (r: Resources): BerryCell[] => r.world.berries ?? [];
  // 전설 포켓몬(쌍둥이섬 아르티노): 잡은 계정에는 서지 않는다. 그림은 서버의 포켓몬 그림(종 번호)을 쓴다.
  const legendCaught = useRef(new Set<string>());
  const legendImgs = useRef(new Map<number, HTMLImageElement | "loading">());
  const legendBusy = useRef(false);
  const legendsNow = (r: Resources) => (r.world.legendaries ?? []).filter((l) => !legendCaught.current.has(l.id));
  // 필드 트레이너: 이긴 목록(서버 기록, 받기 전엔 시야를 쓰지 않는다)·옮겨 선 자리·보는 방향·"!"·그림(시트별)
  const trainerDefeated = useRef<Set<string> | null>(null);
  const redOpen = useRef(false);
  const trainerMoved = useRef(new Map<string, { x: number; y: number }>());
  const trainerFace = useRef(new Map<string, Dir>());
  const trainerExclaim = useRef<string | null>(null);
  const trainerBusy = useRef(false);
  const trainerTimers = useRef<number[]>([]);
  const trainerSheets = useRef(new Map<string, HTMLImageElement | "loading">());
  /** 지금 서 있는 필드 트레이너(걸어온 자리 반영) */
  const trainersNow = (r: Resources): FieldTrainer[] => {
    const list = (r.world.trainers ?? []).map((t) => ({ ...t, ...(trainerMoved.current.get(t.id) ?? {}) }));
    // 이스터에그 ①: 크리스마스·새해 기간에만 광장에 서는 이벤트 NPC(산타·새해 인사). 기간은 서버 시각(KST)이라 자정에 저절로 나타나고 사라진다.
    const plaza = r.world.maps?.find((m) => m.id === "plaza");
    const ev = eventNpcFor(eventNow(), plaza ?? null);
    if (ev) list.push({ ...ev, ...(trainerFace.current.has(ev.id) ? { dir: trainerFace.current.get(ev.id)! } : {}) });
    // 이스터에그 ②: 포켓몬리그 우승 계정(서버 redOpen)에게만 은빛산 정상에 레드가 선다.
    const red = redNpcFor(redOpen.current, r.world.maps?.find((m) => m.id === "jh-5-top") ?? null);
    if (red) list.push({ ...red, ...(trainerFace.current.has(red.id) ? { dir: trainerFace.current.get(red.id)! } : {}) });
    return list;
  };
  // 얼음 미끄러짐: 얼음 칸에 도착하면 같은 방향으로 계속 걷는다(막히거나 얼음이 끝나면 멈춘다, 도중 방향키는 무시)
  const slideDir = useRef<Dir | null>(null);
  const iceCache = useRef<{ w: WorldJson | null; s: Set<string> }>({ w: null, s: new Set() });
  const iceAt = (r: Resources, x: number, y: number): boolean => {
    if (iceCache.current.w !== r.world) iceCache.current = { w: r.world, s: new Set((r.world.ice ?? []).map((c) => `${c.x},${c.y}`)) };
    return iceCache.current.s.has(`${x},${y}`);
  };
  // 워프(지도 사이 순간 이동): 어두워졌다 밝아지는 동안 입력을 막는다.
  const warping = useRef(false);
  const fadeRef = useRef<HTMLDivElement | null>(null);
  const visibleRef = useRef(visible);
  /** F2: 충돌 칸(빨강)·물(파랑)·턱·계단(노랑)과 내 칸 좌표를 겹쳐 보인다. 막히는 곳을 알려 줄 때 쓴다(저장·전송 없음). */
  const debugCol = useRef(false);
  visibleRef.current = visible;

  // 다른 플레이어의 걷기 그림. 처음 보는 주인공 그림은 받는 동안 그리지 않는다.
  const kickRef = useRef<() => void>(() => {});
  const drawRef = useRef<() => void>(() => {});
  const sheetFor = (trainer: string | null): Sheets | null => {
    const url = urlRef.current;
    if (!trainer || !url) return null;
    const hit = sheetCache.current.get(trainer);
    if (hit && hit !== "loading") return hit;
    if (!hit) {
      sheetCache.current.set(trainer, "loading");
      Promise.all(["walk", "run", "bike", "surf"].map((m) => loadImage(`${url}/field/hero-${trainer}-${m}.png`).catch((e) => (m === "surf" ? null : Promise.reject(e)))))
        .then(([walk, run, bike, surf]) => {
          sheetCache.current.set(trainer, { walk: walk!, run: run!, bike: bike!, surf: surf ?? walk! });
          kickRef.current();
        })
        // 한 번 실패하면 영영 "받는 중"으로 남아 그 플레이어가 안 보이던 문제(데리고 걷는 포켓몬만 혼자 보였다) — 잠시 뒤 다시 받는다.
        .catch(() => window.setTimeout(() => sheetCache.current.delete(trainer), SHEET_RETRY_MS));
    }
    return null;
  };

  // 따라오는 포켓몬의 걷기 시트(서버 /sprites/follow/walk[-shiny]/<번호>.png). 받는 동안·옛 서버(404)면 null → 그리지 않는다.
  const followSheet = (speciesId: number, shiny: boolean): HTMLImageElement | null => {
    const url = urlRef.current;
    if (!url) return null;
    const key = `${shiny ? "s" : "n"}${speciesId}`;
    const hit = followSheets.current.get(key);
    if (hit && hit !== "loading" && hit !== "none") return hit;
    if (!hit) {
      followSheets.current.set(key, "loading");
      loadImage(`${url}/sprites/follow/walk${shiny ? "-shiny" : ""}/${speciesId}.png`)
        .then((img) => {
          followSheets.current.set(key, img);
          kickRef.current();
          drawRef.current();
        })
        .catch(() => followSheets.current.set(key, "none"));
    }
    return null;
  };

  // 파도타기 중에는 달리기·자전거를 쓰지 않는다(걷는 속도).
  const input = (): WalkInput => ({ dir: trainerBusy.current ? null : currentDir(keys.current.held), run: keys.current.run && !surfing.current, bike: keys.current.bike && !surfing.current });

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const r = res.current;
    const st = walk.current;
    if (!canvas || !wrap || !r || !st) return;
    const cw = wrap.clientWidth;
    const ch = wrap.clientHeight;
    if (cw === 0 || ch === 0) return;
    // 위치나 방향이 바뀔 때만 암벽 이동을 계산한다. 조건 확인은 실제 A 입력 시 서버가 한다.
    const square = st.move || surfing.current || warping.current || trainerBusy.current || climbBusy.current
      ? null
      : `${st.x},${st.y},${st.facing}`;
    const prev = lastClimbHint.current;
    if (prev?.world !== r.world || prev.square !== square) {
      const show = square !== null && !!climbMove(r.world.rockClimbs, r.world.collision, st);
      lastClimbHint.current = { world: r.world, square, show };
      if (show !== (prev?.show ?? false)) setClimbHint(show);
    }
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.round(cw * dpr);
    const ph = Math.round(ch * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const T = r.world.tile;
    const pos = renderPos(st);
    const cam = cameraOrigin(pos.x, pos.y, T, cw, ch);
    const camX = Math.round(cam.x * dpr) / dpr;
    const camY = Math.round(cam.y * dpr) / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const indoor = beginIndoorField(ctx, r.world.maps ?? [], st.x, st.y, T, camX, camY, cw, ch);
    if (!indoor) {
      ctx.fillStyle = "#1c3a1c";
      ctx.fillRect(0, 0, cw, ch);
    }
    if (r.tileCells === 0) {
      const one = r.base[0]?.[0];
      if (one) ctx.drawImage(one, -camX, -camY);
    }
    else {
      // 바닥 그림 조각 중 화면에 걸리는 것만 그린다(조각 한 변 = tileCells 칸).
      const tp = r.tileCells * T;
      const tx0 = Math.max(0, Math.floor(camX / tp)), tx1 = Math.min((r.base[0]?.length ?? 1) - 1, Math.floor((camX + cw) / tp));
      const ty0 = Math.max(0, Math.floor(camY / tp)), ty1 = Math.min(r.base.length - 1, Math.floor((camY + ch) / tp));
      for (let ty = ty0; ty <= ty1; ty++)
        for (let tx = tx0; tx <= tx1; tx++) {
          const img = r.base[ty]?.[tx];
          if (img) ctx.drawImage(img, tx * tp - camX, ty * tp - camY);
        }
    }

    const nowMs = performance.now();
    const rowOf = (y: number) => Math.round(y);
    // above: 다리 위층에 선 사람(다리 그림보다 나중에 그린다). 아래층·땅에 선 사람은 다리 그림 밑에 깔린다.
    type Actor = { row: number; paint: () => void; above?: boolean };
    const sprite = (sheet: HTMLImageElement, col: number, row: number, x: number, y: number, hop: number) => {
      const fx = (x + 0.5) * T - HERO_CELL / 2 - camX;
      const fy = (y + 1) * T - HERO_FEET - hop * T - camY;
      if (hop > 0) {
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath();
        ctx.ellipse(fx + HERO_CELL / 2, (y + 1) * T - 3 - camY, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.drawImage(sheet, col * HERO_CELL, row * HERO_CELL, HERO_CELL, HERO_CELL, fx, fy, HERO_CELL, HERO_CELL);
      return { fx, fy };
    };
    const bridges = r.world.bridges;
    const actors: Actor[] = [
      {
        above: renderLayer(st) === 1,
        row: st.move ? (st.move.elapsed / st.move.duration >= 0.5 ? st.move.toY : st.move.fromY) : st.y,
        paint: () => {
          const cell = heroCell(st);
          if (surfing.current && r.hasSurfSheet) {
            // 물 위: 앉은 주인공 + 탈것(서버가 만든 파도타기 시트)
            sprite(r.heroes.surf, cell.col, cell.row, pos.x, pos.y, 0);
          } else if (surfing.current) {
            // 파도타기 시트가 없는 옛 서버: 다리를 가리고 튜브를 걸친다(임시 그림)
            const fx = (pos.x + 0.5) * T - HERO_CELL / 2 - camX;
            const fy = (pos.y + 1) * T - HERO_FEET - camY + 4;
            const sheet = r.heroes.walk;
            ctx.drawImage(sheet, cell.col * HERO_CELL, cell.row * HERO_CELL, HERO_CELL, 34, fx, fy, HERO_CELL, 34);
            paintSurfRing(ctx, fx + HERO_CELL / 2, fy + 40, nowMs);
          } else sprite(r.heroes[sheetMode(st, { ...input(), surf: surfing.current })], cell.col, cell.row, pos.x, pos.y, pos.hop);
        },
      },
    ];
    // 데리고 걷기: 내 대표 포켓몬이 한 칸 뒤를 따라온다. 자전거·파도타기 중엔 숨고(다시 내리면 주인공 뒤에 다시 선다), 5세대 대표는 따라오지 않는다.
    const paintFollower = (sheet: HTMLImageElement, w: OtherWalker): Actor => {
      const fc = followCell(w, nowMs);
      const cell = Math.round(sheet.width / 4);
      const rect = followRect(fc.x, fc.y, T, cell);
      return {
        row: Math.round(fc.y),
        paint: () => {
          ctx.fillStyle = "rgba(0,0,0,0.2)";
          ctx.beginPath();
          ctx.ellipse((fc.x + 0.5) * T - camX, (fc.y + 1) * T - 3 - camY, Math.min(10, rect.size * 0.18), 3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(sheet, fc.col * cell, fc.row * cell, cell, cell, rect.dx - camX, rect.dy - camY, rect.size, rect.size);
        },
      };
    };
    {
      const rep = myRep.current;
      const hidden = surfing.current || keys.current.bike || !canFollow(rep.speciesId);
      if (hidden) follower.current = null;
      else {
        const free = (x: number, y: number) => walkable(r.world, x, y);
        if (!follower.current || lostOwner(follower.current, st.x, st.y)) follower.current = placeFollower(st.x, st.y, st.move?.dir ?? st.facing, nowMs, free);
        const sheet = followSheet(rep.speciesId!, rep.shiny);
        if (sheet) {
          const a = paintFollower(sheet, follower.current);
          a.above = renderLayer(st) === 1;
          actors.unshift(a); // 같은 줄이면 주인공이 위에 그려진다
        }
      }
    }
    for (const [oid, o] of others.current) {
      const rr = otherRender(o.w, nowMs);
      if (indoor && !inFieldArea(indoor, rr.x, rr.y)) continue;
      // 플레이어 그림이 아직 없으면 데리고 걷는 포켓몬도 그리지 않는다(이름표 없는 포켓몬만 혼자 보이지 않게).
      const sheets = sheetFor(o.trainer);
      if (!sheets) continue;
      const rep = rosterRep.current.get(oid);
      if (o.follow && rep && canFollow(rep.speciesId) && o.w.mode !== "bike" && o.w.mode !== "surf") {
        const fsheet = followSheet(rep.speciesId, rep.shiny);
        if (fsheet) {
          const fr = followCell(o.follow, nowMs);
          if (!(fr.x * T - camX < -96 || fr.x * T - camX > cw + 96 || fr.y * T - camY < -96 || fr.y * T - camY > ch + 96)) actors.push(paintFollower(fsheet, o.follow));
        }
      }
      if (rr.x * T - camX < -HERO_CELL || rr.x * T - camX > cw + HERO_CELL || rr.y * T - camY < -HERO_CELL || rr.y * T - camY > ch + HERO_CELL) continue;
      // 다른 플레이어의 층은 마지막 이동 방향으로 추정한다(걸음 절반 전에는 출발 칸, 뒤에는 도착 칸 기준).
      const early = o.w.ms > 0 && nowMs - o.w.t0 < o.w.ms / 2;
      const above = bridges ? bridgeLayerOf(bridges, early ? o.w.fromX : o.w.toX, early ? o.w.fromY : o.w.toY, o.w.dir) === 1 : false;
      actors.push({
        above,
        row: rowOf(rr.y),
        paint: () => {
          const { fx, fy } = sprite(sheets[o.w.mode], rr.col, rr.row, rr.x, rr.y, 0);
          ctx.font = "10px Galmuri11, sans-serif";
          ctx.textAlign = "center";
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(0,0,0,0.75)";
          ctx.fillStyle = "#fff";
          ctx.strokeText(o.name, fx + HERO_CELL / 2, fy + 6);
          ctx.fillText(o.name, fx + HERO_CELL / 2, fy + 6);
        },
      });
    }
    const addProps = (image: PropImage, cells: TreeCell[]) => {
      for (const t of cells) {
        if (t.x * T - camX < -T || t.x * T - camX > cw + T || t.y * T - camY < -T || t.y * T - camY > ch + T) continue;
        actors.push({ row: t.y, paint: () => ctx.drawImage(image, t.x * T - camX, t.y * T - camY, T, T) });
      }
    };
    addProps(r.treeImg, treesNow(r));
    addProps(r.rockImg, rocksNow(r));
    addProps(r.boulderImg, bouldersNow(r));
    addProps(r.pickupImg, pickupsNow(r));
    if (r.berryImg) {
      const bi = r.berryImg;
      const frames = Math.round(bi.width / T) - 1; // 마지막 칸 = 딴 뒤 빈 나무
      const now = Date.now();
      for (const t of berriesNow(r)) {
        if (t.x * T - camX < -T || t.x * T - camX > cw + T || t.y * T - camY < -T || t.y * T - camY > ch + T) continue;
        const f = berryDay.current.has(t.id, now) ? frames : Math.min(t.frame, frames - 1);
        actors.push({ row: t.y, paint: () => ctx.drawImage(bi, f * T, 0, T, T, t.x * T - camX, t.y * T - camY, T, T) });
      }
    }
    for (const t of trainersNow(r)) {
      if (indoor && !inFieldArea(indoor, t.x, t.y)) continue;
      if (t.x * T - camX < -T * 2 || t.x * T - camX > cw + T * 2 || t.y * T - camY < -T * 2 || t.y * T - camY > ch + T * 2) continue;
      let sheet = trainerSheets.current.get(t.sheet);
      if (!sheet) {
        trainerSheets.current.set(t.sheet, "loading");
        loadImage(`${urlRef.current}/field/npc-${t.sheet}.png`).then((i) => (trainerSheets.current.set(t.sheet, i), kickRef.current(), drawRef.current())).catch(() => {});
        continue;
      }
      if (sheet === "loading") continue;
      const ts = sheet;
      actors.push({
        row: t.y,
        paint: () => {
          const { fx, fy } = sprite(ts, 0, NPC_ROW[trainerFace.current.get(t.id) ?? t.dir], t.x, t.y, 0);
          if (trainerExclaim.current === t.id) {
            ctx.font = "bold 22px sans-serif";
            ctx.textAlign = "center";
            ctx.fillStyle = "#e2342a";
            ctx.strokeStyle = "#fff";
            ctx.lineWidth = 3;
            ctx.strokeText("!", fx + HERO_CELL / 2, fy + 2);
            ctx.fillText("!", fx + HERO_CELL / 2, fy + 2);
          }
        },
      });
    }
    for (const l of legendsNow(r)) {
      if (l.x * T - camX < -T * 3 || l.x * T - camX > cw + T * 3 || l.y * T - camY < -T * 3 || l.y * T - camY > ch + T * 3) continue;
      let img = legendImgs.current.get(l.species);
      if (!img) {
        legendImgs.current.set(l.species, "loading");
        loadImage(`${urlRef.current}/sprites/${l.species}.png`).then((i) => (legendImgs.current.set(l.species, i), kickRef.current(), drawRef.current())).catch(() => {});
        continue;
      }
      if (img === "loading") continue;
      const li = img;
      actors.push({
        row: l.y,
        paint: () => {
          const size = T * 2.4;
          const bob = Math.sin(nowMs / 500) * 1.5;
          ctx.fillStyle = "rgba(0,0,0,0.25)";
          ctx.beginPath();
          ctx.ellipse((l.x + 0.5) * T - camX, (l.y + 1) * T - 3 - camY, size * 0.3, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(li, (l.x + 0.5) * T - size / 2 - camX, (l.y + 1) * T - size + 4 - camY + bob, size, size);
        },
      });
    }
    actors.sort((p, q) => p.row - q.row);
    const lower = actors.filter((a) => !a.above);
    const upper = actors.filter((a) => a.above);
    let next = 0;
    const top = Math.max(0, Math.floor(camY / T) - 2);
    const bottom = Math.min(r.rows.length - 1, Math.ceil((camY + ch) / T) + 8);
    const drawObject = (o: Placement) => {
      if (indoor && !indoorObjectVisible(indoor, o)) return;
      const s = r.world.sprites[o.id];
      if (!s) return;
      const dx = o.x * T + s.ox - camX;
      const dy = o.y * T + s.oy - camY;
      if (dx + s.w < 0 || dx > cw || dy + s.h < 0 || dy > ch) return;
      ctx.globalAlpha = objectOpacity(o, pos.x, pos.y);
      ctx.drawImage(r.objs, s.ax, s.ay, s.w, s.h, dx, dy, s.w, s.h);
      ctx.globalAlpha = 1;
    };
    for (const o of r.floor) drawObject(o);
    for (let b = top; b <= bottom; b++) {
      while (next < lower.length && b > lower[next]!.row) lower[next++]!.paint();
      for (const o of r.rows[b]!) drawObject(o);
    }
    while (next < lower.length) lower[next++]!.paint();
    // 다리 위층: 땅·아래층 플레이어 위에 덮고, 그 위에 위층 플레이어를 그린다.
    if (r.deckImg) {
      const di = r.deckImg;
      for (const c of r.deckCells) {
        const dx = c.x * T - camX;
        const dy = c.y * T - camY;
        if (dx + T < 0 || dx > cw || dy + T < 0 || dy > ch) continue;
        ctx.drawImage(di, c.axis === "h" ? 0 : T, 0, T, T, dx, dy, T, T);
      }
    }
    for (const a of upper) a.paint();
    if (indoor) ctx.restore();

    if (debugCol.current) {
      const x0 = Math.max(0, Math.floor(camX / T)), x1 = Math.min(r.world.w - 1, Math.floor((camX + cw) / T));
      const y0 = Math.max(0, Math.floor(camY / T)), y1 = Math.min(r.world.h - 1, Math.floor((camY + ch) / T));
      for (let cy = y0; cy <= y1; cy++)
        for (let cx = x0; cx <= x1; cx++) {
          if (indoor && !inFieldArea(indoor, cx, cy)) continue;
          const c = r.world.collision[cy]?.[cx];
          if (!c || c === "." || c === "g") continue;
          ctx.fillStyle = c === "#" ? "rgba(255,0,0,0.38)" : c === "~" ? "rgba(0,90,255,0.30)" : "rgba(255,200,0,0.40)";
          ctx.fillRect(cx * T - camX, cy * T - camY, T, T);
        }
      ctx.strokeStyle = "#00e060";
      ctx.lineWidth = 2;
      for (const t of [...treesNow(r), ...rocksNow(r), ...pickupsNow(r), ...berriesNow(r)])
        if (!indoor || inFieldArea(indoor, t.x, t.y)) ctx.strokeRect(t.x * T - camX + 1, t.y * T - camY + 1, T - 2, T - 2);
      ctx.fillStyle = "rgba(0,0,0,0.7)";
      ctx.fillRect(4, 4, 330, 18);
      ctx.fillStyle = "#fff";
      ctx.font = "11px sans-serif";
      ctx.fillText(cellDebugText(r.world.maps ?? [], st.x, st.y, r.heights[st.y]?.[st.x] ?? 0), 8, 17);
    }

    // 말풍선(전체 채팅): 캐릭터 머리 위. 위쪽 이름표와 겹치지 않게 조금 더 위에 둔다.
    const drawBubble = (text: string, cx: number, headY: number) => {
      ctx.font = "11px Galmuri11, sans-serif";
      const maxW = 118;
      const lines: string[] = [];
      let line = "";
      for (const ch of text) {
        if (ctx.measureText(line + ch).width > maxW && line) {
          lines.push(line);
          line = ch;
        } else line += ch;
      }
      if (line) lines.push(line);
      const w = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width))) + 12;
      const h = lines.length * 13 + 8;
      const x = Math.min(Math.max(2, cx - w / 2), cw - w - 2);
      const y = Math.max(2, headY - h - 8);
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#26324a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 6);
      ctx.fill();
      ctx.stroke();
      // 말풍선 꼬리
      ctx.beginPath();
      ctx.moveTo(cx - 4, y + h);
      ctx.lineTo(cx, y + h + 6);
      ctx.lineTo(cx + 4, y + h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#26324a";
      ctx.textAlign = "left";
      lines.forEach((l, i) => ctx.fillText(l, x + 6, y + 14 + i * 13));
    };
    const live = (k: string) => {
      const b = bubbles.current.get(k);
      if (!b) return null;
      if (nowMs > b.until) {
        bubbles.current.delete(k);
        return null;
      }
      return b;
    };
    const mine = live("me");
    if (mine) drawBubble(mine.text, (pos.x + 0.5) * T - camX, (pos.y + 1) * T - HERO_FEET - pos.hop * T - camY + 10);
    for (const [id, o] of others.current) {
      const b = live(id);
      if (!b || !sheetFor(o.trainer)) continue;
      const rr = otherRender(o.w, nowMs);
      if (indoor && !inFieldArea(indoor, rr.x, rr.y)) continue;
      drawBubble(b.text, (rr.x + 0.5) * T - camX, (rr.y + 1) * T - HERO_FEET - camY - 4);
    }
    // 밤 불빛 캔버스(어둠 위 층). 낮에는 CSS 로 숨겨져 있지만 그리는 값싸다(화면 안 불빛만).
    const lc = lightRef.current;
    const lights = r.world.lights;
    if (lc && lights && lights.length > 0) {
      if (lc.width !== pw || lc.height !== ph) {
        lc.width = pw;
        lc.height = ph;
      }
      const lctx = lc.getContext("2d");
      if (lctx) {
        lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawNightLights(lctx, lights, T, camX, camY, cw, ch);
      }
    }
  }, []);

  // 내 위치를 서버에 알린다: 걸음을 시작할 때와 멈출 때(또는 방향을 바꿀 때)만.
  const announce = useCallback((n: WalkState, inp: WalkInput) => {
    const m = n.move;
    const key = m ? `m${m.toX},${m.toY},${m.dir},${m.mode}` : `s${n.x},${n.y},${n.facing},${surfing.current ? "surf" : inp.bike}`;
    if (key === sentKey.current) return;
    sentKey.current = key;
    const msg = m
      ? { x: m.toX, y: m.toY, dir: m.dir, mode: m.mode, ms: Math.round(m.duration) }
      : { x: n.x, y: n.y, dir: n.facing, mode: surfing.current ? "surf" : inp.bike ? "bike" : "walk", ms: 0 };
    invoke("send_position", msg).catch(() => {});
  }, []);

  // 칸이 바뀔 때만: 타운맵용 내 위치를 알리고, 새 구간이면 이름판을 띄운다.
  const reportCell = useCallback((r: Resources, x: number, y: number) => {
    const maps = r.world.maps ?? [];
    setExitHint(fieldExitHint(maps, r.world.warps, x, y, walk.current?.facing));
    setFieldLoc({ x, y, w: r.world.w, h: r.world.h, maps, exits: r.world.exits, attach: r.world.attach, pics: r.world.mapPics, doors: r.world.doors });
    // 구간이 바뀌면 이전 볼은 사라지고, 새 바깥·동굴 구간이면 서버에 굴려 달라고 한다(서버가 내 위치를 알도록 잠깐 기다린 뒤).
    const mapId = outdoorMapId(maps, x, y);
    if (mapId !== rareMap.current) {
      rareMap.current = mapId;
      rareBall.current = null;
      if (rareTimer.current) clearTimeout(rareTimer.current);
      if (mapId) {
        rareTimer.current = setTimeout(() => {
          invoke<{ ball: { id: string; x: number; y: number } | null }>("rareball_roll", { mapId })
            .then((v) => {
              if (rareMap.current !== mapId) return;
              rareBall.current = v.ball;
              if (v.ball && !raf.current) drawRef.current();
            })
            .catch(() => {});
        }, 700);
      }
    }
    const b = bannerFor(lastArea.current, areaNameAt(maps, x, y));
    lastArea.current = b.last;
    if (!b.show) return;
    setBanner({ name: b.show, n: ++bannerN.current });
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), 2600);
  }, []);

  const startWarp = useCallback(
    (r: Resources, w: WarpCell, onDone?: () => void, keepSurf = false, enteredBy?: Dir) => {
      // 걸어서 워프 칸에 들어온 방향을 지금도 누르고 있으면 그 키만 남겨 둔다(도착 뒤 같은 방향으로 이어 걷기 후보).
      const held = currentDir(keys.current.held);
      const carryKey = !w.fall && enteredBy && enteredBy === held ? held : null;
      const epoch = directionEpoch.current;
      warping.current = true;
      keys.current = { held: carryKey ? [carryKey] : [], run: false, bike: keys.current.bike };
      const t0 = performance.now();
      let moved = false;
      const step = () => {
        const f = warpFrame(performance.now() - t0, w.fall);
        if (f.teleport && !moved) {
          moved = true;
          if (!keepSurf) surfing.current = false;
          walk.current = initialWalk(w.toX, w.toY, w.dir);
          reportCell(r, w.toX, w.toY);
          sentKey.current = "";
          announce(walk.current, input());
        }
        if (fadeRef.current) fadeRef.current.style.opacity = String(f.opacity);
        draw();
        if (f.stage === "done") {
          warping.current = false;
          if (carryKey && directionEpoch.current === epoch && currentDir(keys.current.held) === carryKey) {
            // 워프 동안 키를 그대로 누르고 있었다: 같은 방향 다음 칸이 열린 길일 때만 계속 걷는다.
            const dir = walk.current && visibleRef.current && fieldKeysEnabled()
              ? warpContinuation(
                  { collision: collisionNow(r, walk.current), heights: r.heights, surf: surfing.current, bridges: r.world.bridges },
                  r.world.warps, w, carryKey, (x, y) => !!r.world.doors?.some((d) => d.x === x && d.y === y),
                )
              : null;
            if (!dir) keys.current.held = releaseDir(keys.current.held, carryKey);
          }
          kickRef.current();
          if (w.fall) say("구멍에 떨어졌다!");
          onDone?.();
        } else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    [draw, announce, reportCell],
  );

  const maybeEncounter = (r: Resources, x: number, y: number) => {
    // 문 칸에 도착하면 센터·상점을 열고, 아직 들어갈 수 없는 건물은 안내만 한다.
    const door = r.world.doors?.find((d) => d.x === x && d.y === y);
    if (door) {
      if (door.name.includes("센터")) lastCenter.current = door;
      keys.current = { held: [], run: false, bike: keys.current.bike };
      // 센터·상점은 건물 안으로 들어가 NPC 에게 말을 건다. 아직 실내가 없는 건물은 안내만 한다.
      const kind = interiorKindOfDoor(door.name, door.interior);
      if (kind) {
        invoke("send_presence_hide").catch(() => {}); // 건물 안에서는 다른 플레이어 화면에서 사라진다
        setInterior({ kind, name: door.name, door: { x: door.x, y: door.y }, puzzle: alphPuzzleOfDoor(door.interior) ?? undefined });
      }
      else setPlace({ kind: door.interior === "champion-road-1" ? "championRoad" : "locked", name: door.name });
      return;
    }
    // 풀숲 칸, 또는 파도타기 중인 물 칸(바다 표는 서버가 따로 둔다)에서 만난다.
    const sea = surfing.current && isWaterCell(r.world.collision, x, y);
    if (encounterBusy.current || (r.world.collision[y]?.[x] !== "g" && !sea) || Math.random() >= ENCOUNTER_RATE) return;
    const m = r.world.maps.find((mm) => x >= mm.x && x < mm.x + mm.w && y >= mm.y && y < mm.y + mm.h);
    const section = Number(m?.section);
    if (!Number.isInteger(section) || section < 1) return;
    encounterBusy.current = true;
    invoke<WildResponse>("wild_start", sea ? { section, sea: true } : { section })
      .then((res) => {
        if (!res.battle) return;
        keys.current = { held: [], run: false, bike: keys.current.bike };
        setBattle(startSession(res.battle));
      })
      .catch(() => {})
      .finally(() => {
        encounterBusy.current = false;
      });
  };

  // 일반 걸음과 파도타기 승선이 같은 임시 장애물을 보게 한다.
  const collisionNow = (r: Resources, st: WalkState) => {
    const mine = [{ x: st.x, y: st.y }, ...(st.move ? [{ x: st.move.toX, y: st.move.toY }] : [])];
    return blockOccupied(r.world.collision, blockedCells([...others.current.values()].map((o) => o.w), [...treesNow(r), ...rocksNow(r), ...bouldersNow(r), ...pickupsNow(r), ...berriesNow(r), ...legendsNow(r), ...trainerBlockCells(trainersNow(r))]), mine);
  };

  const tick = useCallback(
    (now: number) => {
      raf.current = 0;
      const r = res.current;
      const st = walk.current;
      if (!r || !st || !visibleRef.current || warping.current) return;
      const dt = Math.min(now - last.current, 100);
      const inp = slideDir.current && !surfing.current ? { ...input(), dir: slideDir.current, run: false, bike: false } : input();
      // 다른 플레이어가 있는 칸은 막는다(내가 서 있는 칸·도착 칸은 제외해 겹쳤을 때 빠져나갈 수 있다).
      const collision = collisionNow(r, st);
      const frame = advanceFrame(st, { collision, heights: r.heights, surf: surfing.current, bridges: r.world.bridges }, inp, dt, (x, y) =>
        !!warpAt(r.world.warps, x, y) || r.world.collision[y]?.[x] === "D" || iceAt(r, x, y) || !!slideDir.current);
      last.current = now - frame.carry;
      walk.current = frame.state;
      const n = walk.current;
      if (!n.move && st.move && surfing.current && dismounts(r.world.collision, n.x, n.y)) surfing.current = false;
      announce(n, inp);
      // 데리고 걷기: 내가 한 칸 걸음을 시작하면 포켓몬은 내가 있던 칸으로 같은 시간 동안 걸어간다.
      if (n.move) {
        const mk = `${n.move.fromX},${n.move.fromY},${n.move.toX},${n.move.toY}`;
        if (mk !== followMoveKey.current) {
          followMoveKey.current = mk;
          if (follower.current) follower.current = followStep(follower.current, { x: n.move.fromX, y: n.move.fromY }, n.move.duration, performance.now(), n.move.mode);
        }
      } else followMoveKey.current = "";
      // 풀숲 칸에 막 도착했으면 일정 확률로 야생 포켓몬을 만난다(서버가 상대와 레벨을 정한다).
      const arrived = st.move && (!n.move || n.move.toX !== st.move.toX || n.move.toY !== st.move.toY) ? { x: st.move.toX, y: st.move.toY } : null;
      if (!arrived && st.facing !== n.facing) setExitHint(fieldExitHint(r.world.maps, r.world.warps, n.x, n.y, n.facing));
      if (arrived) {
        reportCell(r, arrived.x, arrived.y);
        const warp = warpAt(r.world.warps, arrived.x, arrived.y);
        slideDir.current = !warp && !surfing.current && iceAt(r, arrived.x, arrived.y) && st.move ? st.move.dir : null;
        // 챔피언로드 문: 서버가 아는 뱃지 수(서로 다른 뱃지)가 조건 이상일 때만 안으로 순간 이동하고, 모자라면 안내만 한다.
        const gate = warp ? r.world.doors?.find((d) => d.x === arrived.x && d.y === arrived.y && d.interior === "champion-road-1") : undefined;
        const northGate = warp?.via ? enterNorthGate(r.world.warps ?? [], warp) : null;
        if (northGate) {
          keys.current = { held: [], run: false, bike: keys.current.bike };
          invoke("send_presence_hide").catch(() => {});
          setInterior(northGate);
        } else if (warp && gate) {
          keys.current = { held: [], run: false, bike: keys.current.bike };
          warping.current = true;
          invoke<GymTrainersResponse>("trainers_get")
            .then(({ badges, championRoadBadges: need = PLAZA.championRoadBadges }) => {
              warping.current = false;
              if (badges.length >= need) startWarp(r, warp, undefined, false, st.move?.dir);
              else setPlace({ kind: "championRoad", name: gate.name });
            })
            .catch(() => {
              warping.current = false;
              setPlace({ kind: "championRoad", name: gate.name });
            });
        } else if (warp) startWarp(r, warp, undefined, false, st.move?.dir);
        else if (!trainerSight(r, arrived.x, arrived.y)) maybeEncounter(r, arrived.x, arrived.y);
        if (trainerBusy.current) slideDir.current = null;
      } else if (slideDir.current && !n.move) slideDir.current = null; // 막혀서 더 못 간다
      draw();
      const t = performance.now();
      const othersMoving = [...others.current.values()].some((o) => o.w.ms > 0 && t - o.w.t0 < o.w.ms + 50);
      const fw = follower.current;
      const followerMoving = !!fw && fw.ms > 0 && t - fw.t0 < fw.ms + 50;
      if (n.move || inp.dir || slideDir.current || n.turn > 0 || othersMoving || followerMoving) raf.current = requestAnimationFrame(tick);
    },
    [draw, announce, reportCell, startWarp],
  );

  const say = (text: string) => setScene({ art: null, artKey: `say-${Date.now()}`, anim: "fade", text, onAdvance: () => setScene(null) });
  // 바로 앞이 풀베기 나무면 서버에 조건을 물어 베어 낸다(뱃지·파티의 풀베기). 나무는 대사가 끝난 뒤 사라진다.
  const cutFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r) return false;
    const tree = treeInFront(treesNow(r), { x: st.x, y: st.y, facing: st.facing });
    if (!tree) return false;
    if (cutBusy.current) return true;
    cutBusy.current = true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    invoke<{ ok: true; byNameKo: string }>("field_move", { move: "cut" })
      .then((v) => {
        sfx("pop");
        setScene({
          art: null,
          artKey: `cut-${Date.now()}`,
          anim: "fade",
          text: cutSuccessText(v.byNameKo),
          onAdvance: () => {
            setScene(null);
            cutKeys.current.add(treeKey(tree));
            if (!raf.current) drawRef.current();
          },
        });
      })
      .catch((e: unknown) => {
        sfx("deny");
        say(cutErrorText(e));
      })
      .finally(() => {
        cutBusy.current = false;
      });
    return true;
  };
  // 바로 앞이 바위깨기 바위면 서버에 조건을 물어 부순다(뱃지·파티의 바위깨기). 서버가 약 30% 로 꼬마돌이 튀어나오게 굴려 알려 주고,
  // 그러면 대사가 끝난 뒤 서버에 야생 전투 시작을 요청한다(서버가 준 표 없이는 시작되지 않는다).
  const smashFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r) return false;
    const rock = treeInFront(rocksNow(r), { x: st.x, y: st.y, facing: st.facing });
    if (!rock) return false;
    if (smashBusy.current) return true;
    smashBusy.current = true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    invoke<{ ok: true; byNameKo: string; encounter?: boolean }>("field_move", { move: "rock" })
      .then((v) => {
        sfx("pop");
        setScene({
          art: null,
          artKey: `rock-${Date.now()}`,
          anim: "fade",
          text: rockSuccessText(v.byNameKo),
          onAdvance: () => {
            setScene(null);
            smashKeys.current.add(treeKey(rock));
            if (!raf.current) drawRef.current();
            if (v.encounter) {
              invoke<WildResponse>("wild_start", { section: 9, rock: true })
                .then((w) => {
                  if (!w.battle) return;
                  keys.current = { held: [], run: false, bike: keys.current.bike };
                  setBattle(startSession(w.battle));
                })
                .catch(() => {});
            }
          },
        });
      })
      .catch((e: unknown) => {
        sfx("deny");
        say(rockErrorText(e));
      })
      .finally(() => {
        smashBusy.current = false;
      });
    return true;
  };
  // 바로 앞이 괴력 바위면 서버에 조건을 물어(뱃지·파티의 괴력) 한 칸 민다. 뒤 칸이 땅이고 비어 있어야 한다. 민 자리는 메모리에만 둔다(앱을 다시 켜면 제자리).
  const pushFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r || surfing.current) return false;
    const b = boulderInFront(r.world.boulders, boulderMoves.current, { x: st.x, y: st.y, facing: st.facing });
    if (!b) return false;
    if (boulderBusy.current) return true;
    boulderBusy.current = true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    invoke<{ ok: true; byNameKo: string }>("field_move", { move: "strength" })
      .then((v) => {
        const others_ = [...others.current.values()].map((o) => o.w);
        const blocked = [...treesNow(r), ...rocksNow(r), ...bouldersNow(r), ...pickupsNow(r), ...berriesNow(r), ...legendsNow(r), ...trainerBlockCells(trainersNow(r)), ...blockedCells(others_, [])];
        const to = boulderPushTarget(b.at, st.facing, r.world.collision, r.heights, blocked);
        if (!to) {
          sfx("deny");
          say(BOULDER_STUCK_TEXT);
          return;
        }
        sfx("pop");
        boulderMoves.current.set(`${b.origin.x},${b.origin.y}`, to);
        if (!raf.current) drawRef.current();
        say(strengthSuccessText(v.byNameKo));
      })
      .catch((e: unknown) => {
        sfx("deny");
        say(strengthErrorText(e));
      })
      .finally(() => {
        boulderBusy.current = false;
      });
    return true;
  };
  // 파도타기 중 폭포 앞에서 A: 아래 물에서 위를 보면 폭포오르기(서버가 뱃지·기술 확인)로 위 물로 올라가고, 위 물에서 아래를 보면 조건 없이 내려간다.
  const fallFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r || !surfing.current || warping.current) return false;
    const m = fallMove(r.world.waterfalls, { x: st.x, y: st.y, facing: st.facing });
    if (!m) return false;
    if (fallBusy.current) return true;
    fallBusy.current = true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    const go = (text: string | null) => {
      const done = () => {
        fallBusy.current = false;
      };
      startWarp(r, { x: st.x, y: st.y, toX: m.toX, toY: m.toY, dir: m.dir }, () => {
        done();
        if (text) say(text);
      }, true);
    };
    if (m.kind === "descend") {
      sfx("pop");
      go(null);
      return true;
    }
    invoke<{ ok: true; byNameKo: string }>("field_move", { move: "waterfall" })
      .then((v) => {
        sfx("pop");
        go(fallSuccessText(v.byNameKo));
      })
      .catch((e: unknown) => {
        sfx("deny");
        fallBusy.current = false;
        say(fallErrorText(e));
      });
    return true;
  };
  // 암벽 앞에서 A: 서버가 조건(뱃지·기술)과 위치를 확인하면 "쓸까?"를 묻고(A 예, B 아니오), 예면 암벽 줄의 반대쪽 끝으로 오르내린다(화면이 잠깐 어두워졌다 밝아짐).
  const climbFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r || surfing.current || warping.current) return false;
    const m = climbMove(r.world.rockClimbs, r.world.collision, { x: st.x, y: st.y, facing: st.facing });
    if (!m) return false;
    if (climbBusy.current) return true;
    climbBusy.current = true;
    drawRef.current();
    keys.current = { held: [], run: false, bike: keys.current.bike };
    invoke<{ ok: true; byNameKo: string }>("field_move", { move: "rockclimb" })
      .then((v) => {
        sfx("pop");
        setScene({
          art: null,
          artKey: `climb-${Date.now()}`,
          anim: "fade",
          text: climbAskText(v.byNameKo),
          onAdvance: () => {
            setScene(null);
            startWarp(r, { x: st.x, y: st.y, toX: m.toX, toY: m.toY, dir: m.dir }, () => {
              climbBusy.current = false;
              say(climbSuccessText(v.byNameKo));
            });
          },
          onCancel: () => {
            setScene(null);
            climbBusy.current = false;
            drawRef.current(); // 화면이 숨겨져 있으면 필드가 다시 보일 때 그린다.
          },
        });
      })
      .catch((e: unknown) => {
        sfx("deny");
        climbBusy.current = false;
        drawRef.current();
        say(climbErrorText(e));
      });
    return true;
  };
  // 바로 앞이 줍기 아이템이면 줍는다(서버가 위치와 이미 주웠는지를 확인하고 가방에 넣는다).
  const pickupFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r) return false;
    const p = pickupInFront(pickupsNow(r), { x: st.x, y: st.y, facing: st.facing });
    if (!p) return false;
    if (pickupBusy.current) return true;
    pickupBusy.current = true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    if (isRareCell(p)) {
      invoke<{ nameKo: string }>("rareball_pick", { id: rareIdOf(p) })
        .then((v) => {
          sfx("pop");
          rareBall.current = null;
          if (!raf.current) drawRef.current();
          say(rarePickText(v));
        })
        .catch((e: unknown) => {
          sfx("deny");
          if (String(e) === "gone" || String(e) === "not_found") {
            rareBall.current = null;
            if (!raf.current) drawRef.current();
          }
          say(rareErrorText(e));
        })
        .finally(() => {
          pickupBusy.current = false;
        });
      return true;
    }
    invoke<PickupTakeResponse>("pickup_take", { id: p.id })
      .then((v) => {
        sfx("pop");
        takenPickups.current.add(p.id);
        if (!raf.current) drawRef.current();
        say(pickupSuccessText(v.nameKo, v.qty));
      })
      .catch((e: unknown) => {
        sfx("deny");
        if (String(e) === "already_taken") {
          takenPickups.current.add(p.id);
          if (!raf.current) drawRef.current();
        }
        say(pickupErrorText(e));
      })
      .finally(() => {
        pickupBusy.current = false;
      });
    return true;
  };
  // 열매나무: 바라보고 A. 나무마다 하루에 한 번(한국 시간). 위치·오늘 땄는지는 서버가 확인한다. 이미 딴 나무는 서버 확인 없이 안내만.
  const berryFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r) return false;
    const b = berryInFront(berriesNow(r), { x: st.x, y: st.y, facing: st.facing });
    if (!b) return false;
    if (berryBusy.current) return true;
    if (berryDay.current.has(b.id, Date.now())) {
      say(berryErrorText("already_picked"));
      return true;
    }
    berryBusy.current = true;
    invoke<{ nameKo: string; qty: number }>("berry_pick", { id: b.id })
      .then((v) => {
        sfx("pop");
        berryDay.current.add(b.id, Date.now());
        if (!raf.current) drawRef.current();
        say(berrySuccessText(v.nameKo, v.qty));
      })
      .catch((e: unknown) => {
        sfx("deny");
        if (String(e) === "already_picked") {
          berryDay.current.add(b.id, Date.now());
          if (!raf.current) drawRef.current();
        }
        say(berryErrorText(e));
      })
      .finally(() => {
        berryBusy.current = false;
      });
    return true;
  };
  // 이스터에그 ④ 보물찾기: 단서 칸을 바라보고 A. 차례·위치·보상은 서버가 판정하고, 차례가 아니면 아무 반응이 없다.
  const treasureFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r) return false;
    const spot = treasureInFront(r.world.maps, { x: st.x, y: st.y, facing: st.facing });
    if (spot === null) return false;
    if (treasureBusy.current) return true;
    treasureBusy.current = true;
    invoke<Parameters<typeof treasureText>[0] & { progress: number }>("treasure_search", { spot })
      .then((v) => {
        treasureProgress.current = v.progress;
        const text = treasureText(v);
        if (!text) return;
        sfx("pop");
        say(text);
      })
      .catch((e: unknown) => {
        sfx("deny");
        say(treasureError(e));
      })
      .finally(() => {
        treasureBusy.current = false;
      });
    return true;
  };
  // 낚시: 낚싯대를 들고 물가를 바라보고 v(WASD 방식 m). 던짐은 저절로 넘어가고, 1~3초 뒤 입질이 오면 약 2초 안에 끌어올리기 키(방향키 방식 A, WASD 방식 m)를 눌러야 걸린다(흐름은 fishing.ts).
  // 낚싯대·물 칸·위치는 서버가 확인하고, 나오는 포켓몬도 서버가 구간 낚시 표로 정한다.
  const fishFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r || surfing.current || !ownedRef.current.includes("fishing-rod")) return false;
    const water = waterInFront(r.world.collision, { x: st.x, y: st.y, facing: st.facing });
    if (!water) return false;
    if (fishBusy.current) return true;
    const m = r.world.maps.find((mm) => st.x >= mm.x && st.x < mm.x + mm.w && st.y >= mm.y && st.y < mm.y + mm.h);
    const section = String(m?.section ?? "");
    fishBusy.current = true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    const finish = (text: string | null) => {
      fishBusy.current = false;
      fishRun.current = null;
      if (text) say(text);
      else setScene(null);
    };
    const show = (key: string, text: string) => setScene({ art: null, artKey: `${key}-${Date.now()}`, anim: "fade", text });
    sfx("pop");
    // 장면에는 onAdvance 가 없어 A 버튼·Enter 로는 넘어가지 않는다. 끌어올리기는 아래 별도 키 처리(fishRun)만 받는다.
    fishRun.current = startFishing({
      onPhase: (p) => {
        if (p === "cast") show("fish", "낚싯줄을 던졌다…");
        else if (p === "wait") show("fish-wait", "찌를 가만히 지켜본다…");
        else {
          sfx("deny");
          show("bite", `앗! 입질이다! ${reelLabel().toUpperCase()} 키로 끌어올려!`);
        }
      },
      onEnd: (r) => {
        if (r === "early") return finish("너무 빨랐다… 아무것도 낚이지 않았다.");
        if (r === "missed") return finish("아무것도 낚이지 않았다…");
        setScene(null);
        fishRun.current = null;
        invoke<WildResponse>("wild_fish", { section, x: water.x, y: water.y })
          .then((res2) => {
            fishBusy.current = false;
            if (!res2.battle) return;
            keys.current = { held: [], run: false, bike: keys.current.bike };
            setBattle(startSession(res2.battle));
          })
          .catch((e: unknown) => {
            sfx("deny");
            finish(fishErrorText(e));
          });
      },
    });
    return true;
  };
  // 바로 앞이 물이면 서버에 조건과 위치를 확인받고 올라타 물 위로 한 칸 나간다(뱃지·파티의 파도타기). 이미 물 위면 아무것도 하지 않는다.
  const surfFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r || surfing.current) return false;
    const water = waterInFront(r.world.collision, { x: st.x, y: st.y, facing: st.facing });
    if (!water) return false;
    if (surfBusy.current) return true;
    // 다리 위에서 물속으로 내려가거나 다리 끝에서 갑판 아래로 들어갈 수 없다.
    const board = (rr: Resources, cur: WalkState) => boardSurfStep(cur, { collision: collisionNow(rr, cur), heights: rr.heights, bridges: rr.world.bridges }, water);
    if (!board(r, st)) return false;
    surfBusy.current = true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    invoke<{ ok: true; byNameKo: string }>("field_move", { move: "surf", x: water.x, y: water.y })
      .then((v) => {
        sfx("pop");
        setScene({
          art: null,
          artKey: `surf-${Date.now()}`,
          anim: "fade",
          text: surfSuccessText(v.byNameKo),
          onAdvance: () => {
            setScene(null);
            const cur = walk.current;
            const rr = res.current;
            if (!cur || !rr) return;
            const next = board(rr, cur);
            if (!next) {
              sentKey.current = "";
              announce(cur, input());
              return;
            }
            surfing.current = true;
            keys.current.bike = false; // 자전거는 내려놓는다
            // 바라보던 물 칸으로 한 걸음 나간다
            walk.current = next;
            kickRef.current();
          },
        });
      })
      .catch((e: unknown) => {
        // 파도타기를 못 하는 사람(뱃지·기술 없음)이 낚싯대를 가졌으면 A 로도 낚시를 한다.
        if ((String(e) === "no_badge" || String(e) === "no_move_pokemon") && fishFront()) return;
        sfx("deny");
        say(surfErrorText(e));
      })
      .finally(() => {
        surfBusy.current = false;
      });
    return true;
  };
  // ---- 필드 트레이너 ----
  const clearTrainerTimers = () => {
    trainerTimers.current.forEach((id) => window.clearTimeout(id));
    trainerTimers.current = [];
  };
  const refreshTrainerDefeated = () => {
    invoke<GymTrainersResponse>("trainers_get")
      .then((r) => {
        trainerDefeated.current = new Set(r.defeated);
        redOpen.current = r.redOpen === true;
      })
      .catch(() => {});
  };
  /** 대사창을 띄우고 A 로 닫으면 onDone(없으면 그냥 닫는다) */
  const sayThen = (text: string, onDone: () => void) => setScene({ art: null, artKey: `ftr-${Date.now()}`, anim: "fade", text, onAdvance: onDone });
  const startFieldBattle = (id: string) => {
    setScene(null);
    invoke<WildResponse>("trainer_start", { trainerId: id })
      .then((res) => {
        if (!res.battle) throw new Error("no_battle");
        trainerMoved.current.clear(); // 이긴 뒤 돌아와 보면 제자리에 서 있다
        trainerExclaim.current = null;
        trainerBusy.current = false;
        keys.current = { held: [], run: false, bike: keys.current.bike };
        setBattle(startSession(res.battle));
      })
      .catch((e: unknown) => {
        trainerBusy.current = false;
        trainerExclaim.current = null;
        const code = String(e);
        if (code.includes("already_defeated")) refreshTrainerDefeated();
        sayThen(fieldTrainerError(code), () => setScene(null));
        drawRef.current();
      });
  };
  /** 시야에 걸렸다: 멈추고 "!" 를 띄운 뒤 트레이너가 앞 칸까지 걸어와 대사, 그리고 전투. 걸렸으면 true. */
  const trainerSight = (r: Resources, x: number, y: number): boolean => {
    if (trainerBusy.current || surfing.current || !trainerDefeated.current) return false;
    const list = trainersNow(r);
    const hit = sightedFieldTrainer(list, trainerDefeated.current, r.world.collision, x, y);
    if (!hit) return false;
    const t = hit.trainer;
    trainerBusy.current = true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    if (walk.current) walk.current = { ...walk.current, facing: oppositeDir(t.dir) };
    trainerExclaim.current = t.id;
    sfx("select");
    drawRef.current();
    const later = (fn: () => void, ms: number) => trainerTimers.current.push(window.setTimeout(fn, ms));
    later(() => {
      trainerExclaim.current = null;
      const path = approachCells(t, hit.distance);
      path.forEach((p, i) =>
        later(() => {
          trainerMoved.current.set(t.id, p);
          drawRef.current();
        }, i * 140),
      );
      later(() => sayThen(t.line, () => startFieldBattle(t.id)), path.length * 140 + 120);
    }, 500);
    return true;
  };
  // 이벤트 NPC 선물: 기간·위치·올해 받았는지는 서버가 확인한다(이미 받았으면 인사만). 재전송해도 두 번 받지 않는다.
  const giftBusy = useRef(false);
  const eventGift = (fallback: string) => {
    const ev = eventNow();
    if (!ev) return say(fallback);
    if (giftBusy.current) return;
    giftBusy.current = true;
    invoke<EventGiftResponse>("event_gift")
      .then((v) => {
        if (!v.already) sfx("pop");
        say(eventGiftText(v.event, v));
      })
      .catch((e: unknown) => {
        sfx("deny");
        say(eventGiftError(e));
      })
      .finally(() => {
        giftBusy.current = false;
      });
  };
  // 바로 앞이 트레이너·말 거는 사람이면 말을 건다(이기기 전이면 대사 뒤 싸움, 이긴 뒤엔 이긴 뒤 대사).
  const trainerFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r) return false;
    const t = trainerInFront(trainersNow(r), { x: st.x, y: st.y, facing: st.facing });
    if (!t) return false;
    if (trainerBusy.current) return true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    trainerFace.current.set(t.id, dirToward(t.x, t.y, st.x, st.y));
    drawRef.current();
    if (isEventNpc(t)) eventGift(t.line);
    else if (isTalker(t)) say(t.line);
    else if (trainerDefeated.current?.has(t.id)) say(t.afterLine);
    else if (!trainerDefeated.current) say("...");
    else {
      trainerBusy.current = true;
      sayThen(t.line, () => startFieldBattle(t.id));
    }
    return true;
  };
  // 바로 앞이 전설 포켓몬이면 서버에 전투를 건다(위치·이미 잡았는지는 서버가 확인).
  const legendFront = (): boolean => {
    const st = walk.current;
    const r = res.current;
    if (!st || st.move || !r) return false;
    const v = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[st.facing];
    const l = legendsNow(r).find((q) => q.x === st.x + v[0]! && q.y === st.y + v[1]!);
    if (!l) return false;
    if (legendBusy.current) return true;
    legendBusy.current = true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    invoke<WildResponse>("legendary_start", { id: l.id })
      .then((res) => {
        if (res.battle) setBattle(startSession(res.battle));
      })
      .catch((e: unknown) => {
        sfx("deny");
        const code = String(e);
        if (code === "already_caught") {
          legendCaught.current.add(l.id);
          drawRef.current();
        } else say(code === "too_soon" ? "아직 기운이 느껴진다... 잠시 뒤에 다시 다가가 보자." : code === "no_party" || code === "party_fainted" ? "싸울 수 있는 포켓몬이 없다." : "지금은 다가갈 수 없다.");
      })
      .finally(() => {
        legendBusy.current = false;
      });
    return true;
  };
  // 앞 칸에 다른 플레이어가 있으면 대전·교환 선택 창을 연다(풀베기 나무·파도·전설이 먼저다). 서버는 방향을 보지 않으므로 앞 칸 판정은 여기서 한다.
  // 바라보는 칸에 내 포켓몬이 서 있으면(주인공이 뒤를 돌아본 때) 짧은 반응 문장을 보여 준다. 이름은 서버의 내 포켓몬 목록에서 읽는다.
  const followFront = (): boolean => {
    const st = walk.current;
    const f = follower.current;
    if (!st || st.move || !f || f.ms > 0 && performance.now() - f.t0 < f.ms) return false;
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[st.facing];
    if (f.toX !== st.x + d[0]! || f.toY !== st.y + d[1]!) return false;
    if (followBusy.current) return true;
    followBusy.current = true;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    const pick = Math.random();
    invoke<{ representativeId: string | null; creatures: { id: string; nameKo: string }[] }>("get_creatures")
      .then((c) => c.creatures.find((x) => x.id === c.representativeId)?.nameKo ?? "포켓몬")
      .catch(() => "포켓몬")
      .then((name) => say(followReaction(name, pick)))
      .finally(() => {
        followBusy.current = false;
      });
    return true;
  };
  const talkFront = () => {
    const st = walk.current;
    if (!st || st.move || !res.current) return;
    const list = [...others.current].map(([id, o]) => ({ id, name: o.name, x: o.w.toX, y: o.w.toY }));
    const t = playerInFront(list, { x: st.x, y: st.y, facing: st.facing });
    if (!t) return;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    openDuelSelect(t.id, t.name);
  };
  const kick = useCallback(() => {
    if (raf.current || !res.current || !visibleRef.current) return;
    last.current = performance.now();
    raf.current = requestAnimationFrame(tick);
  }, [tick]);
  kickRef.current = kick;
  drawRef.current = draw;

  // 다른 플레이어 위치 받기
  useEffect(() => {
    const offs: (() => void)[] = [];
    let dead = false;
    const add = (p: Promise<() => void>) => p.then((f) => (dead ? f() : offs.push(f)));
    add(
      listen<PresenceEvent>("presence-event", (e) => {
        const ev = e.payload;
        if (ev.type === "time_levelup") {
          // 시간 경험치로 레벨이 올랐다: 어느 화면에서든 보이게 토스트로 알린다.
          sfx("levelUp");
          const lines = ev.ups.map((u) => `${u.nameKo} 레벨 ${u.level}로 올랐다!${u.evolve ? " ✦진화할 수 있다" : ""}`);
          window.dispatchEvent(new CustomEvent("kant:toast", { detail: lines }));
        } else if (ev.type === "box_gift") {
          // 친구가 내 상자를 대신 열어 줬다: 어느 화면에서든 보이게 토스트로 알린다(받은 포켓몬은 이미 내 목록에 있다).
          window.dispatchEvent(new CustomEvent("kant:toast", { detail: giftToastLines(ev) }));
        } else if (ev.type === "presence_leave") {
          others.current.delete(ev.id);
        } else if (ev.type === "roster") {
          // 접속 중인 사람들의 대표 포켓몬(종·이로치): 그 사람 뒤를 따라다니는 모습에 쓴다(서버는 DB 에 쓰지 않고 이미 보내던 목록이다).
          const m = new Map<string, { speciesId: number; shiny: boolean }>();
          for (const p of ev.players ?? []) if (p && typeof p.id === "string" && typeof p.speciesId === "number") m.set(p.id, { speciesId: p.speciesId, shiny: p.shiny === true });
          rosterRep.current = m;
        } else if (ev.type !== "presence") {
          // 모르는 알림(앞으로 서버가 더할 수 있는 것)은 무시한다
        } else {
          const prev = others.current.get(ev.id);
          const now = performance.now();
          const cur = prev ? otherRender(prev.w, now) : null;
          // 알림이 조금 늦거나 몰려도 멈칫하지 않게, 걷는 중에는 1.25배 느리게 이어 그리고(앞 걸음이 끝나기 전에 다음이 와서 이어진다),
          // 멈출 때는 남은 거리를 짧게 미끄러져 간다. 시작점은 지금 그려지는 위치다.
          const dist = cur ? Math.hypot(cur.x - ev.x, cur.y - ev.y) : 0;
          const ms = ev.ms > 0 ? Math.round(ev.ms * 1.25) : dist > 0.01 ? Math.max(60, Math.round(dist * 150)) : 0;
          // 데리고 걷기: 그 사람이 걸음을 시작하면 포켓몬이 그 사람이 있던 칸으로 걸어간다. 자전거·파도타기 중이거나 멀리 순간이동했으면 뒤 칸에 다시 세운다.
          const follow = followOther(prev?.follow, prev ? { toX: prev.w.toX, toY: prev.w.toY, mode: prev.w.mode } : undefined, ev, ms, now);
          others.current.set(ev.id, {
            name: ev.name,
            trainer: ev.trainer,
            follow,
            w: {
              fromX: ms > 0 && cur ? cur.x : ev.x,
              fromY: ms > 0 && cur ? cur.y : ev.y,
              toX: ev.x,
              toY: ev.y,
              dir: ev.dir,
              mode: ev.mode,
              t0: now,
              ms,
              leg: prev ? ((1 - prev.w.leg) as 0 | 1) : 0,
            },
          });
        }
        kickRef.current();
        if (!raf.current) drawRef.current();
      }),
    );
    add(listen("presence-connected", () => others.current.clear()));
    // 내 대표 포켓몬(종·이로치): 처음 한 번 읽고, 바뀌면 알림을 받는다. 포켓몬 이름은 바라보고 A 를 눌렀을 때만 따로 묻는다.
    Promise.all([invoke<number | null>("get_representative"), invoke<boolean>("get_representative_shiny").catch(() => false)])
      .then(([sp, sh]) => {
        if (!dead) {
          myRep.current = { speciesId: sp ?? null, shiny: sh === true };
          follower.current = null;
          kickRef.current();
          drawRef.current();
        }
      })
      .catch(() => {});
    add(
      listen<{ speciesId: number | null; shiny?: boolean }>("representative-changed", (e) => {
        myRep.current = { speciesId: e.payload.speciesId ?? null, shiny: e.payload.shiny === true };
        follower.current = null;
        drawRef.current();
      }),
    );
    return () => {
      dead = true;
      offs.forEach((f) => f());
    };
  }, []);

  /** 남은 바닥 그림 조각을 지금 주인공에서 가까운 것부터 뒤에서 받는다(동시에 3개). 받을 때마다 다시 그린다. 실패한 조각은 한 번 더 시도한다. */
  const loadRestTiles = async (r: Resources, isDead: () => boolean) => {
    const pending: [number, number][] = [];
    r.base.forEach((row, ty) => row.forEach((img, tx) => void (img ? null : pending.push([tx, ty]))));
    const tries = new Map<string, number>();
    const worker = async () => {
      for (;;) {
        if (isDead()) return;
        const here = walk.current ? renderPos(walk.current) : { x: 0, y: 0 };
        const t = nextTile(pending, here.x, here.y, r.tileCells);
        if (!t) return;
        pending.splice(pending.indexOf(t), 1);
        const [tx, ty] = t;
        try {
          r.base[ty]![tx] = await loadImage(r.baseSrc[ty]![tx]!);
          if (!isDead()) drawRef.current();
        } catch {
          const k = `${tx},${ty}`;
          const n = (tries.get(k) ?? 0) + 1;
          tries.set(k, n);
          if (n < 2) pending.push(t);
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  };

  // 그림·지도 받기
  useEffect(() => {
    if (!url || !trainer) return;
    let dead = false;
    loadResources(url, trainer)
      .then(async (r) => {
        // 처음에는 광장 한가운데, 그 뒤에는 마지막으로 있던 칸에서 시작한다.
        const saved = await invoke<{ position: { x: number; y: number } | null }>("get_last_position").then((v) => v.position).catch(() => null);
        if (dead) return;
        res.current = r;
        // 바다 위에서 끝냈다면 그 칸에서 이어 간다(파도타기 중으로 서버에 다시 알린다. 안 되면 땅으로 걸어 나가면 된다).
        // 다시 접속할 때는 부순 바위·벤 나무도 제자리로 돌아온다. 이미 주운 아이템은 계정에 저장되므로 제외한다.
        const area = saved && areaMapAt(r.world.maps ?? [], saved.x, saved.y);
        const route35 = area?.id === "jh-r35" ? area : null;
        const route35Props = route35 ? [...trainersNow(r), ...pickupsNow(r)] : [];
        const occupied = new Set([...bouldersNow(r), ...rocksNow(r), ...treesNow(r), ...berriesNow(r), ...route35Props, ...(r.world.warps ?? [])].map(b => `${b.x},${b.y}`));
        const isOccupied = (p: { x: number; y: number }) => occupied.has(`${p.x},${p.y}`);
        // 쉼터를 만들기 전에 분수·벤치가 생긴 칸에서 종료했다면 35번도로의 기존 시작 칸에서 복귀한다.
        const route35Start = route35 && { x: route35.x + 17, y: route35.y + 24 };
        const route35Safe = route35Start && !isOccupied(route35Start) && r.world.collision[route35Start.y]?.[route35Start.x] === "." ? route35Start : null;
        const spot = resumeFieldCell(r.world.collision, saved, { occupied: isOccupied, heights: r.heights }) ?? route35Safe ?? plazaCenter(r.world);
        const onWater = isWaterCell(r.world.collision, spot.x, spot.y);
        walk.current = initialWalk(spot.x, spot.y);
        reportCell(r, spot.x, spot.y);
        surfing.current = onWater;
        sentKey.current = "";
        announce(walk.current, input());
        if (onWater) {
          // send_position은 전송 대기열에 들어간다. HTTP 요청이 첫 위치보다 빨랐을 때만 재시도한다.
          for (const delay of [0, 200, 500]) {
            if (delay) await new Promise<void>((resolve) => setTimeout(resolve, delay));
            if (dead) return;
            try {
              await invoke("field_move", { move: "surf", x: spot.x, y: spot.y });
              break;
            } catch (error) {
              if (dead) return;
              if (String(error) === "no_position" && delay !== 500) continue;
              surfing.current = false;
              break;
            }
          }
          if (dead) return;
        }
        if (r.tileCells > 0) {
          // 첫 화면에 걸리는 둘레 조각만 기다린다. 못 받은 조각은 비워 두고 아래 뒤 받기에서 다시 시도한다.
          const rows = r.base.length, cols = r.base[0]?.length ?? 0;
          await Promise.all(
            nearTiles(spot.x, spot.y, r.tileCells, cols, rows).map(([tx, ty]) =>
              loadImage(r.baseSrc[ty]![tx]!).then((img) => void (r.base[ty]![tx] = img)).catch(() => {}),
            ),
          );
          if (dead) return;
          void loadRestTiles(r, () => dead);
        }
        setReady(true);
      })
      .catch((e: unknown) => {
        if (!dead) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      dead = true;
    };
  }, [url, trainer]);

  // 전멸하면 마지막에 들른 센터(없으면 첫 센터) 문 앞으로 옮기고 회복 대화를 연다.
  useEffect(() => {
    const onWhiteout = () => {
      const r = res.current;
      const door = lastCenter.current ?? r?.world.doors?.find((d) => d.name.includes("센터"));
      if (!r || !door) return;
      keys.current = { held: [], run: false, bike: keys.current.bike };
      surfing.current = false;
      walk.current = initialWalk(door.x, door.y + 1);
      reportCell(r, door.x, door.y + 1);
      sentKey.current = "";
      announce(walk.current, input());
      drawRef.current();
      setInterior(null); // 체육관 안에서 졌다면 그 실내를 정리한다
      setPlace({ kind: "center", name: door.name, healed: true });
    };
    window.addEventListener("kant:whiteout", onWhiteout);
    return () => window.removeEventListener("kant:whiteout", onWhiteout);
  }, []);

  // 공중날기: 서버가 옮긴 칸(센터 문 앞)으로 어두워졌다 밝아지며 이동한다. 타운맵이 열려 있는 동안은 필드가 숨어 있으니 보일 때까지 기다린다.
  const flyPending = useRef<FlyDetail | null>(null);
  const runFly = useCallback(() => {
    const f = flyPending.current;
    const r = res.current;
    if (!f || !r || !visibleRef.current || warping.current) return;
    flyPending.current = null;
    setInterior(null);
    lastCenter.current = r.world.doors?.find((d) => d.x === f.x && d.y === f.y - 1 && d.name.includes("센터")) ?? lastCenter.current;
    startWarp(r, { x: -1, y: -1, toX: f.x, toY: f.y, dir: "down" }, () => say(flyArriveText(f)));
  }, [startWarp]);
  useEffect(() => {
    const onFly = (e: Event) => {
      flyPending.current = (e as CustomEvent<FlyDetail>).detail;
      runFly();
    };
    window.addEventListener("kant:fly", onFly);
    return () => window.removeEventListener("kant:fly", onFly);
  }, [runFly]);
  useEffect(() => {
    if (visible) runFly();
  }, [visible, runFly]);

  // 잡은 전설 목록: 필드가 준비되면, 그리고 전투가 끝날 때마다(잡았을 수 있다) 다시 받는다.
  useEffect(() => {
    if (!ready || battle) return;
    invoke<LegendariesResponse>("legendaries_get")
      .then((r) => {
        legendCaught.current = new Set(r.caught);
        if (!raf.current) drawRef.current();
      })
      .catch(() => {});
  }, [ready, battle]);

  // 이긴 필드 트레이너: 필드가 준비되면, 그리고 전투가 끝날 때마다 다시 받는다(타이머는 화면을 떠날 때 정리).
  useEffect(() => {
    if (!ready || battle) return;
    refreshTrainerDefeated();
    return () => clearTrainerTimers();
  }, [ready, battle]);

  // 이미 주운 줍기 아이템: 필드가 준비되면 서버 기록을 받아 둔다(주운 것은 그리지도 막지도 않는다).
  useEffect(() => {
    if (!ready) return;
    invoke<PickupsResponse>("pickups_get")
      .then((r) => {
        takenPickups.current = new Set(r.taken);
        if (!raf.current) drawRef.current();
      })
      .catch(() => {});
    invoke<{ progress: number }>("treasure_get")
      .then((t) => {
        treasureProgress.current = t.progress;
      })
      .catch(() => {});
    // 오늘 딴 열매나무(옛 서버는 404 라 무시)
    invoke<{ picked: string[]; day: number }>("berries_get")
      .then((r) => {
        berryDay.current.load(r.picked, r.day);
        if (!raf.current) drawRef.current();
      })
      .catch(() => {});
  }, [ready]);

  // 전체 채팅이 오면 보낸 사람 머리 위에 몇 초 동안 말풍선을 띄운다.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; mine: boolean; body: string; msgId: number }>).detail;
      const key = d.mine ? "me" : d.id;
      const text = [...d.body].slice(0, 60).join("");
      const ms = 3500 + Math.min(4000, text.length * 120);
      bubbles.current.set(key, { text, until: performance.now() + ms, msgId: d.msgId });
      kickRef.current();
      if (!raf.current) drawRef.current();
      setTimeout(() => {
        kickRef.current();
        if (!raf.current) drawRef.current();
      }, ms + 50);
    };
    window.addEventListener("kant:bubble", on);
    return () => window.removeEventListener("kant:bubble", on);
  }, []);

  // 보통 건물은 들어온 문 아래, 북문은 나가는 매트와 같은 방향의 워프 도착 칸에 선다.
  useEffect(() => {
    const onExit = (e: Event) => {
      const detail = (e as CustomEvent<{ x: number; y: number; exitTo?: string; gateMat?: { x: number; y: number } }>).detail;
      const gate = detail.gateMat && exitNorthGate(res.current?.world.warps ?? [], detail.gateMat);
      // exitTo(문의 실내 id)가 있으면 들어온 문이 아니라 그 문 앞에 선다(금빛 지하통로 두 토막)
      const door = (detail.exitTo ? res.current?.world.doors?.find((d) => d.interior === detail.exitTo) : undefined) ?? detail;
      keys.current = { held: [], run: false, bike: keys.current.bike };
      walk.current = gate ? initialWalk(gate.toX, gate.toY, gate.dir) : initialWalk(door.x, door.y + 1);
      if (res.current) reportCell(res.current, walk.current.x, walk.current.y);
      sentKey.current = "";
      announce(walk.current, input());
      kickRef.current();
    };
    window.addEventListener("kant:exit-interior", onExit);
    return () => window.removeEventListener("kant:exit-interior", onExit);
  }, []);

  // 처음·보일 때·창 크기가 바뀔 때 한 번 그린다
  useEffect(() => {
    if (!ready || !visible) return;
    draw();
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [ready, visible, draw]);

  // 대전 창이 열리거나 대전이 시작되면 눌려 있던 키를 잊는다(걷던 중이면 다음 칸에서 멈춘다)
  useEffect(
    () =>
      subscribeDuel(() => {
        if (blocksField(getDuel())) keys.current = { held: [], run: false, bike: keys.current.bike };
      }),
    [],
  );

  // 교환 창이 열리거나 교환이 시작되어도 마찬가지
  useEffect(
    () =>
      subscribeTrade(() => {
        if (tradeBlocks()) keys.current = { held: [], run: false, bike: keys.current.bike };
      }),
    [],
  );

  // 숨겨지면 멈추고 눌린 키를 잊는다
  useEffect(() => {
    if (visible) return;
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
    keys.current = { held: [], run: false, bike: keys.current.bike };
  }, [visible]);

  // 낚시 중 끌어올리기 키(낚시 장면이 떠 있어 필드 키 처리는 꺼져 있으므로 따로 받는다). 나머지 키는 낚시를 넘기지 않는다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const run = fishRun.current;
      if (!run || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (isReelKey(e)) {
        e.preventDefault();
        run.reel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      fishRun.current?.cancel();
      fishRun.current = null;
      fishBusy.current = false;
    };
  }, []);

  // 키: 방향 이동, B 달리기(누르는 동안), 자전거 키로 타고 내리기(현재 조작 방식을 따른다). 아래 화면이 홈일 때만.
  useEffect(() => {
    const active = () => visibleRef.current && fieldKeysEnabled() && !!res.current && !blocksField(getDuel()) && !tradeBlocks();
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      // 같은 키 입력을 앞선 화면(전투 경험치 창·장면 넘김 등)이 이미 처리했다면 필드가 다시 받지 않는다.
      // (경험치 창을 Z 로 닫으면 전투가 닫힌 뒤 같은 keydown 이 필드에 닿아 물가에서 낚시가 이어지던 원인)
      if (e.defaultPrevented) return;
      if (e.key === "F2" && !e.repeat && visibleRef.current) {
        debugCol.current = !debugCol.current;
        e.preventDefault();
        kick();
        return;
      }
      if (!active()) {
        // 걷기 키가 꺼지는 순간 눌려 있던 키를 잊는다
        keys.current = { held: [], run: false, bike: keys.current.bike };
        return;
      }
      const dir = dirOf(e);
      if (dir) {
        e.preventDefault();
        if (!e.repeat) {
          directionEpoch.current++;
          keys.current.held = pressDir(keys.current.held, dir);
        }
        kick();
      } else if (isRunKey(e) && ownedRef.current.includes("running-shoes")) {
        keys.current.run = true;
        kick();
      } else if (isA(e) && !e.repeat) {
        if (!cutFront() && !smashFront() && !pushFront() && !fallFront() && !climbFront() && !pickupFront() && !berryFront() && !treasureFront() && !surfFront() && !legendFront() && !trainerFront() && !followFront()) talkFront();
      } else if (isFishKey(e) && !e.repeat) {
        fishFront();
      } else if (isBikeKey(e) && !e.repeat && !surfing.current && ownedRef.current.includes("bicycle")) {
        keys.current.bike = !keys.current.bike;
        kick();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const dir = dirOfCode(e.code);
      if (dir) {
        directionEpoch.current++;
        keys.current.held = releaseDir(keys.current.held, dir);
      } else if (isRunCode(e.code)) keys.current.run = false;
    };
    const onBlur = () => {
      directionEpoch.current++;
      keys.current = { held: [], run: false, bike: keys.current.bike };
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [kick]);

  return (
    <div ref={wrapRef} className="field" style={{ display: visible ? "block" : "none" }}>
      <canvas ref={canvasRef} className="field-canvas" />
      <TimeTint url={url} lightRef={lightRef} />
      <WeatherLayer />
      <TreasureSparkle walkRef={walk} resRef={res} progressRef={treasureProgress} />
      {banner && <div key={banner.n} className="area-banner">{banner.name}</div>}
      {ready && fieldInputOn && climbHint && <div className="field-action-hint"><kbd>{aLabel().toUpperCase()}</kbd> 암벽오르기 확인</div>}
      {ready && fieldInputOn && !climbHint && exitHint && <div className="field-action-hint">{exitHint}</div>}
      <div ref={fadeRef} style={{ position: "absolute", inset: 0, zIndex: 6, background: "#000", opacity: 0, pointerEvents: "none" }} />
      {!ready && <div className="sign">{error ? `필드를 못 불러왔다: ${error}` : fallbackLabel || "필드 준비 중"}</div>}
    </div>
  );
}
