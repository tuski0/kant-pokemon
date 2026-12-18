import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { currentDir, heroCell, initialWalk, pressDir, releaseDir, renderPos, type Dir, type WalkState } from "@kant/field";
import { advanceInterior } from "./interiorWalk";
import { ALPH_HIDDEN, ALPH_HIDDEN_ARRIVE, ALPH_PUZZLE_ARRIVE, ALPH_WALL_CELL, INTERIORS, hasTrainers, interiorCollisionNow, itemInFront, npcInFront, opposite, signInFront, type AlphPuzzleId, type AlphPuzzlesResponse, type DevroomCertResponse, type DexResponse, type DexRewardResponse, type GymTrainersResponse, type InteriorNpc, type PickupsResponse, type PickupTakeResponse, type WildResponse } from "@kant/shared";
import { useServerUrl } from "./hooks";
import { sfx } from "./sound";
import { dirOf, dirOfCode, isA } from "./keymap";
import { useUi } from "./ui";
import { interiorCamera } from "./interiorCamera";
import { drawInterior, drawInteriorBackground, drawInteriorForeground, TILE as T } from "./interiorArt";
import { approachPath, faceToward, orderHint, sightedBy } from "./gymSight";
import { startSession } from "./BattleScreen";
import { pickedBallIndexes } from "./alphHidden";
import { drawPickupBall, pickedCellIndexes } from "./interiorPickups";
import { devroomCertError, devroomCertText } from "./devroomText";
import { DEX_LAB_ERROR, dexLabClaims, dexLabSummary } from "./dexLabText";
import { rewardNotice } from "./dexGen";
import { pickupErrorText, pickupSuccessText } from "./rockSmash";
import { canFollow, followCell, followRect, followStep, lostOwner, placeFollower } from "./follower";
import { type OtherWalker } from "@kant/field";

/** 트레이너 시작 오류 코드를 짧은 안내로 */
export function trainerStartError(code: string): string {
  if (code === "already_defeated") return "이미 이긴 상대다.";
  if (code.includes("order_required")) return "앞의 상대부터 차례로 쓰러뜨리고 와라!";
  if (code === "party_fainted") return "쓰러진 포켓몬뿐이다. 센터에서 회복하고 오자.";
  if (code === "no_party") return "데리고 다니는 포켓몬이 없다.";
  if (code === "network") return "서버에 연결할 수 없습니다.";
  return "지금은 싸울 수 없다.";
}

/** 같은 그림(sheet)을 쓰는 NPC 가 둘 이상일 수 있어(새싹탑 수행자들) 상태(바라보는 방향·걸어오는 위치·"!")는 트레이너 id 나 칸으로 구분한다. */
const npcKey = (n: InteriorNpc): string => n.trainerId ?? `${n.x},${n.y}`;

const HERO = 48; // 걷기 그림 한 칸
const FEET = 45;
const DIR_ROW: Record<Dir, number> = { down: 0, left: 1, right: 2, up: 3 };

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(src));
    img.src = src;
  });
}

/** 센터·상점 실내를 걷는 위 화면. 마주 보고 A 키로 NPC 에게 말을 걸고, 아래 매트를 밟으면 밖으로 나간다. */
/** 알프 지하 홀에서 한 걸음마다 야생 안농을 만날 확률(필드 풀숲은 10%) */
const HALL_ENCOUNTER_RATE = 0.08;

export function InteriorView({ visible }: { visible: boolean }) {
  const url = useServerUrl();
  const { interior, setInterior, setPlace, setScene, place, trainer, battle, setBattle } = useUi();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const walk = useRef<WalkState | null>(null);
  // 데리고 걷기(건물 안에서도 따라온다): 내 대표(종·이로치)·따라오는 모습·걷기 시트
  const myRep = useRef<{ speciesId: number | null; shiny: boolean }>({ speciesId: null, shiny: false });
  const follower = useRef<OtherWalker | null>(null);
  const followKey = useRef("");
  const followSheet = useRef<{ key: string; img: HTMLImageElement | null | "none" }>({ key: "", img: null });
  const held = useRef<Dir[]>([]);
  const npcFacing = useRef<Record<string, Dir>>({});
  const bgImg = useRef<HTMLImageElement | null>(null);
  const itemsImg = useRef<HTMLImageElement | null>(null);
  /** 퍼즐 방 무너진 벽 구멍 그림용: 숨은 방 원작 그림(위 구멍 테두리를 잘라 쓴다) */
  const holeImg = useRef<HTMLImageElement | null>(null);
  // 알프 퍼즐 방·숨은 방: 푼 퍼즐·연 숨은 방(서버), 주운 몬스터볼 id(서버 기록 + 방금 주운 것)
  const alphState = useRef<{ solved: AlphPuzzleId[]; opened: AlphPuzzleId[] }>({ solved: [], opened: [] });
  const takenIds = useRef(new Set<string>());
  const pickupBusy = useRef(false);
  const sheets = useRef<{ hero: HTMLImageElement | null; npc: Record<string, HTMLImageElement> }>({ hero: null, npc: {} });
  const raf = useRef(0);
  const last = useRef(0);
  const live = useRef({ visible, interior, place, battle: !!battle });
  live.current = { visible, interior, place, battle: !!battle };
  /** 지금 실내의 상태 반영 충돌·그림에 쓰는 값(알프 퍼즐 방은 벽이 열렸는지, 숨은 방은 주운 볼) */
  const roomState = () => {
    const it = live.current.interior;
    const puzzle: AlphPuzzleId = it?.puzzle ?? "kabuto";
    return {
      puzzle,
      wallOpen: it?.kind === "alphPuzzle" && alphState.current.opened.includes(puzzle),
      pickedItems: it?.kind === "alphHidden" ? pickedBallIndexes(puzzle, takenIds.current) : pickedCellIndexes(it?.kind, takenIds.current),
      defeated: defeated.current ?? [], // 포켓몬리그 방 문은 앞 방 트레이너를 이겨야 열린다(서버 기록)
    };
  };
  const refreshAlph = () => {
    const k = live.current.interior?.kind;
    const hasCells = !!(k && INTERIORS[k].items?.cells.some((c) => c.id));
    if (k !== "alphPuzzle" && k !== "alphHidden" && !hasCells) return;
    if (k === "alphPuzzle" || k === "alphHidden")
      invoke<AlphPuzzlesResponse>("alph_puzzles_get")
        .then((r) => {
          alphState.current = { solved: r.solved, opened: r.opened ?? [] };
          kick();
        })
        .catch(() => {});
    if (k === "alphHidden" || hasCells)
      invoke<PickupsResponse>("pickups_get")
        .then((r) => {
          r.taken.forEach((id) => takenIds.current.add(id));
          kick();
        })
        .catch(() => {});
  };
  // 체육관 트레이너: 이긴 목록, 싸움 진행 단계, 걸어오는 중인 트레이너 위치, "!" 표시
  const defeated = useRef<string[] | null>(null);
  const phase = useRef<"idle" | "encounter" | "battle">("idle");
  const starting = useRef(false);
  const npcPos = useRef<Record<string, { x: number; y: number }>>({});
  const exclaim = useRef<string | null>(null);
  const timers = useRef<number[]>([]);
  const refreshDefeated = () => {
    if (!live.current.interior || !hasTrainers(live.current.interior.kind)) return;
    invoke<GymTrainersResponse>("trainers_get")
      .then((r) => {
        defeated.current = r.defeated;
        kick();
      })
      .catch(() => {});
  };

  const def = interior ? INTERIORS[interior.kind] : null;

  // 들어올 때: 위치·그림 준비
  useEffect(() => {
    if (!interior || !def || !url || !trainer) return;
    walk.current = initialWalk((interior.arrive ?? def.spawn).x, (interior.arrive ?? def.spawn).y, interior.arrive?.dir ?? "up");
    held.current = [];
    follower.current = null;
    followKey.current = "";
    npcFacing.current = Object.fromEntries(def.npcs.map((n) => [npcKey(n), n.facing]));
    phase.current = "idle";
    starting.current = false;
    npcPos.current = {};
    exclaim.current = null;
    defeated.current = null;
    refreshDefeated();
    refreshAlph();
    let dead = false;
    bgImg.current = null;
    itemsImg.current = null;
    holeImg.current = null;
    if (def.kind === "alphPuzzle") loadImage("/interiors/alph-item-hgss.png").then((img) => { if (!dead) { holeImg.current = img; kick(); } }).catch(() => {});
    if (def.bg) loadImage(def.bg.src).then((img) => { if (!dead) { bgImg.current = img; kick(); } }).catch(() => {});
    if (def.items?.src) loadImage(def.items.src).then((img) => { if (!dead) { itemsImg.current = img; kick(); } }).catch(() => {});
    // 그림 속에 이미 있는 NPC(hidden)는 시트를 받지 않는다. 같은 시트는 한 번만 받는다.
    const sheetNames = [...new Set(def.npcs.filter((n) => !n.hidden).map((n) => n.sheet))];
    Promise.all([loadImage(`${url}/field/hero-${trainer}-walk.png`), ...sheetNames.map((nm) => loadImage(`${url}/field/npc-${nm}.png`))])
      .then(([hero, ...npcs]) => {
        if (dead) return;
        sheets.current = { hero: hero!, npc: Object.fromEntries(sheetNames.map((nm, i) => [nm, npcs[i]!])) };
        kick();
      })
      .catch(() => {});
    return () => {
      dead = true;
      timers.current.forEach((t) => clearTimeout(t));
      timers.current = [];
    };
  }, [interior?.kind, interior?.door.x, interior?.door.y, url, trainer]);

  // 내 대표 포켓몬(종·이로치): 처음 한 번 읽고 바뀌면 알림을 받는다.
  useEffect(() => {
    let dead = false;
    Promise.all([invoke<number | null>("get_representative"), invoke<boolean>("get_representative_shiny").catch(() => false)])
      .then(([sp, sh]) => {
        if (!dead) myRep.current = { speciesId: sp ?? null, shiny: sh === true };
      })
      .catch(() => {});
    let off: (() => void) | null = null;
    import("@tauri-apps/api/event")
      .then(({ listen }) => listen<{ speciesId: number | null; shiny?: boolean }>("representative-changed", (e) => {
        myRep.current = { speciesId: e.payload.speciesId ?? null, shiny: e.payload.shiny === true };
        follower.current = null;
      }))
      .then((f) => (dead ? f() : (off = f)))
      .catch(() => {});
    return () => {
      dead = true;
      off?.();
    };
  }, []);

  const draw = () => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const st = walk.current;
    const d = live.current.interior ? INTERIORS[live.current.interior.kind] : null;
    if (!canvas || !wrap || !st || !d || !live.current.visible) return;
    const cw = wrap.clientWidth;
    const ch = wrap.clientHeight;
    if (cw === 0 || ch === 0) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pos = renderPos(st);
    const cam = interiorCamera(pos.x, pos.y, T, cw, ch, d.w, d.h);
    const camX = Math.round(cam.x * dpr) / dpr;
    const camY = Math.round(cam.y * dpr) / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#1d2230";
    ctx.fillRect(0, 0, cw, ch);
    ctx.setTransform(dpr, 0, 0, dpr, -camX * dpr, -camY * dpr);
    if (d.bg) {
      // 원작 화면을 배경으로 쓴다(그림이 올 때까지는 빈 바닥색).
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, d.w * T, d.h * T);
      if (bgImg.current) drawInteriorBackground(ctx, bgImg.current, d);
    } else drawInterior(ctx, d);
    const rs = roomState();
    // 알프 숨은 방: 안 주운 몬스터볼만 원본 그림(볼이 있는)에서 잘라 덮어 그린다
    if (d.items && d.bg) {
      const sc = (d.w * T) / d.bg.w;
      d.items.cells.forEach((c, i) => {
        if (rs.pickedItems.includes(i)) return;
        if (c.rect && itemsImg.current) ctx.drawImage(itemsImg.current, c.rect.x, c.rect.y, c.rect.w, c.rect.h, (c.rect.x - d.bg!.x) * sc, (c.rect.y - d.bg!.y) * sc, c.rect.w * sc, c.rect.h * sc);
        else if (!c.rect) drawPickupBall(ctx, c.x * T, c.y * T, T); // 그림이 없는 줍기 칸은 몬스터볼로 그린다
      });
    }
    // 알프 퍼즐 방: 열린 숨은 방 입구(벽이 무너진 구멍, 벽 글씨 판 자리)
    if (d.kind === "alphPuzzle" && rs.wallOpen) {
      if (holeImg.current && d.bg) {
        // 원작 숨은 방 그림의 위 구멍(석상 사이 테두리 32x26px)을 그대로 잘라 벽 글씨 판 자리에 놓는다
        const sc = (d.w * T) / d.bg.w;
        const dw = 32 * sc;
        const dh = 26 * sc;
        ctx.drawImage(holeImg.current, 72, 44, 32, 26, (ALPH_WALL_CELL.x + 0.5) * T - dw / 2, 1.5 * T - dh / 2, dw, dh);
      } else {
        const hx = ALPH_WALL_CELL.x * T;
        const hy = (ALPH_WALL_CELL.y - 1) * T;
        ctx.fillStyle = "#6b5d3a";
        ctx.fillRect(hx - 2, hy - 2, T + 4, T * 2 + 4);
        ctx.fillStyle = "#0b0907";
        ctx.fillRect(hx + 2, hy + 2, T - 4, T * 2 - 4);
      }
    }
    const sprite = (sheet: HTMLImageElement, col: number, row: number, x: number, y: number) => {
      ctx.drawImage(sheet, col * HERO, row * HERO, HERO, HERO, (x + 0.5) * T - HERO / 2, (y + 1) * T - FEET, HERO, HERO);
    };
    const actors: { y: number; paint: () => void }[] = d.npcs.flatMap((n) => {
      const sh = n.hidden ? undefined : sheets.current.npc[n.sheet];
      const p = npcPos.current[npcKey(n)] ?? n;
      return sh ? [{ y: p.y, paint: () => sprite(sh, 0, DIR_ROW[npcFacing.current[npcKey(n)] ?? n.facing], p.x, p.y) }] : [];
    });
    {
      const rep = myRep.current;
      if (canFollow(rep.speciesId)) {
        const nowMs = performance.now();
        // 건물 안은 칸이 좁아 뒤 칸이 막혔는지 따지지 않고 주인공 칸에서 시작해 겹친 채 따라나선다.
        if (!follower.current || lostOwner(follower.current, st.x, st.y)) follower.current = placeFollower(st.x, st.y, st.move?.dir ?? st.facing, nowMs, () => false);
        const key = `${rep.shiny ? "s" : "n"}${rep.speciesId}`;
        if (followSheet.current.key !== key) {
          followSheet.current = { key, img: null };
          loadImage(`${url}/sprites/follow/walk${rep.shiny ? "-shiny" : ""}/${rep.speciesId}.png`)
            .then((img) => {
              if (followSheet.current.key === key) followSheet.current.img = img;
              kickRef.current();
              draw();
            })
            .catch(() => {
              if (followSheet.current.key === key) followSheet.current.img = "none";
            });
        }
        const fimg = followSheet.current.img;
        if (fimg && fimg !== "none") {
          const fw = follower.current;
          const fc = followCell(fw, nowMs);
          const cell = Math.round(fimg.width / 4);
          const rect = followRect(fc.x, fc.y, T, cell);
          actors.push({ y: Math.round(fc.y) - 0.01, paint: () => ctx.drawImage(fimg, fc.col * cell, fc.row * cell, cell, cell, rect.dx, rect.dy, rect.size, rect.size) });
        }
      } else follower.current = null;
    }
    if (sheets.current.hero) {
      const hero = sheets.current.hero;
      const cell = heroCell(st);
      actors.push({ y: st.move ? (st.move.elapsed / st.move.duration >= 0.5 ? st.move.toY : st.move.fromY) : st.y, paint: () => sprite(hero, cell.col, cell.row, pos.x, pos.y) });
    }
    actors.sort((a, b) => a.y - b.y).forEach((a) => a.paint());
    if (d.bg && bgImg.current) drawInteriorForeground(ctx, bgImg.current, d);
    // 시야에 걸린 트레이너 머리 위 "!"
    const ex = exclaim.current ? d.npcs.find((n) => npcKey(n) === exclaim.current) : null;
    if (ex) {
      const p = npcPos.current[npcKey(ex)] ?? ex;
      ctx.font = "bold 22px sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#fff";
      ctx.strokeText("!", (p.x + 0.5) * T, (p.y + 1) * T - FEET - 2);
      ctx.fillStyle = "#e02020";
      ctx.fillText("!", (p.x + 0.5) * T, (p.y + 1) * T - FEET - 2);
    }
  };

  const kickRef = useRef<() => void>(() => {});
  const kick = () => kickRef.current();
  useEffect(() => {
    const tick = (now: number) => {
      raf.current = 0;
      const st = walk.current;
      const { visible: vis, interior: it } = live.current;
      if (!st || !vis || !it) return;
      const d = INTERIORS[it.kind];
      const dir = live.current.place || phase.current !== "idle" ? null : currentDir(held.current);
      const { next: n, last: consumed } = advanceInterior(st, interiorCollisionNow(d, roomState()), dir, last.current, now);
      last.current = consumed;
      walk.current = n;
      if (n.move) {
        const mk = `${n.move.fromX},${n.move.fromY},${n.move.toX},${n.move.toY}`;
        if (mk !== followKey.current) {
          followKey.current = mk;
          if (follower.current) follower.current = followStep(follower.current, { x: n.move.fromX, y: n.move.fromY }, n.move.duration, performance.now(), n.move.mode);
        }
      } else followKey.current = "";
      draw();
      // 체육관: 멈춰 선 자리가 이기지 않은 트레이너의 시야 안이면 싸움이 시작된다
      if (!n.move && hasTrainers(d.kind) && phase.current === "idle" && defeated.current && !live.current.place) {
        const s = sightedBy(d, defeated.current, n.x, n.y);
        if (s) {
          encounter(s.npc, approachPath(s), faceToward(s));
          return;
        }
      }
      // 알프 지하 홀: 한 걸음마다 일정 확률로 야생 안농(퍼즐을 푼 글자 중 하나, 서버가 고른다)
      if (st.move && !n.move && d.kind === "alphHall" && phase.current === "idle" && !live.current.place && d.rows[n.y]?.[n.x] !== "U" && Math.random() < HALL_ENCOUNTER_RATE) {
        startHallWild();
        return;
      }
      // 알프 사다리: 지하 홀 사다리 아래(U)를 밟으면 지하 입구 방으로, 입구 방의 구멍(D)을 밟으면 지하 홀로(도착 칸은 밟는 칸이 아니라서 되튕기지 않는다)
      if (!n.move && d.kind === "alphHall" && d.rows[n.y]?.[n.x] === "U") {
        held.current = [];
        sfx("select");
        setInterior({ ...it, kind: "alphEntrance", name: "알프의 유적 지하 입구", arrive: undefined });
        return;
      }
      if (!n.move && d.kind === "alphEntrance" && d.rows[n.y]?.[n.x] === "D") {
        held.current = [];
        sfx("select");
        setInterior({ ...it, kind: "alphHall", name: "알프의 유적 지하", arrive: { x: 17, y: 19 } });
        return;
      }
      // 알프 숨은 방: 열린 퍼즐 방 벽 구멍으로 들어가고, 숨은 방 위 구멍(H)으로 퍼즐 방에 돌아온다(도착 칸은 밟는 칸이 아니다)
      if (!n.move && d.kind === "alphPuzzle" && n.x === ALPH_WALL_CELL.x && n.y === ALPH_WALL_CELL.y && roomState().wallOpen) {
        held.current = [];
        sfx("select");
        setInterior({ ...it, kind: "alphHidden", name: "알프의 유적 숨은 방", arrive: { ...ALPH_HIDDEN_ARRIVE } });
        return;
      }
      if (!n.move && d.kind === "alphHidden" && d.rows[n.y]?.[n.x] === "H") {
        held.current = [];
        sfx("select");
        setInterior({ ...it, kind: "alphPuzzle", name: "알프 퍼즐 방", arrive: { ...ALPH_PUZZLE_ARRIVE } });
        return;
      }
      // 새싹탑 사다리: 링크 칸을 밟으면 다른 층으로(도착 칸은 밟는 칸이 아니라서 되튕기지 않는다)
      const link = !n.move ? d.links?.find((l) => l.x === n.x && l.y === n.y) : undefined;
      if (link) {
        held.current = [];
        sfx("select");
        setInterior({ ...it, kind: link.to, name: link.name, arrive: { ...link.arrive } });
        return;
      }
      // 매트에 올라서면 밖으로
      if (!n.move && d.rows[n.y]?.[n.x] === "m") {
        held.current = [];
        sfx("select");
        const gateMat = d.kind === "gateNorth" ? { x: n.x, y: n.y } : undefined;
        window.dispatchEvent(new CustomEvent("kant:exit-interior", { detail: { ...it.door, exitTo: d.exitTo, gateMat } }));
        setInterior(null);
        return;
      }
      if (n.move || held.current.length > 0 || n.turn > 0) raf.current = requestAnimationFrame(tick);
    };
    kickRef.current = () => {
      if (!raf.current) {
        last.current = performance.now();
        raf.current = requestAnimationFrame(tick);
      }
    };
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [setInterior]);

  /** 대사창을 띄우고, A 로 닫으면 onDone. */
  const sayThen = (text: string, onDone: () => void) => setScene({ art: null, artKey: `interior-${Date.now()}`, anim: "fade", text, onAdvance: onDone });

  /** 대사 뒤 전투 시작. 오류면 안내 후 실내로 돌아온다. */
  const startBattle = (trainerId: string) => {
    phase.current = "battle";
    starting.current = true;
    setScene(null);
    invoke<WildResponse>("trainer_start", { trainerId })
      .then((res) => {
        starting.current = false;
        if (!res.battle) throw new Error("no_battle");
        held.current = [];
        setBattle(startSession(res.battle));
      })
      .catch((e) => {
        starting.current = false;
        phase.current = "idle";
        npcPos.current = {};
        const msg = String(e);
        if (msg.includes("already_defeated") || msg.includes("order_required")) refreshDefeated();
        const d = live.current.interior ? INTERIORS[live.current.interior.kind] : null;
        const npc = d?.npcs.find((n) => n.trainerId === trainerId);
        const hint = msg.includes("order_required") && d && npc ? orderHint(d, npc, defeated.current ?? []) : null;
        sayThen(hint ?? trainerStartError(msg.replace(/^Error: /, "")), () => setScene(null));
      });
  };

  const startHallWild = () => {
    phase.current = "battle";
    starting.current = true;
    held.current = [];
    invoke<WildResponse>("wild_start", { section: 9, alph: true })
      .then((res) => {
        starting.current = false;
        if (!res.battle) throw new Error("no_battle");
        setBattle(startSession(res.battle));
      })
      .catch(() => {
        // 너무 이른 재시작(too_soon)·쓰러진 파티 등은 조용히 넘긴다(걸음은 계속된다).
        starting.current = false;
        phase.current = "idle";
        kick();
      });
  };

  /** 시야에 걸렸다: 멈추고 "!" 를 띄운 뒤 트레이너가 앞 칸까지 걸어와 대사, 그리고 전투. */
  const encounter = (npc: InteriorNpc, path: { x: number; y: number }[], face: Dir) => {
    phase.current = "encounter";
    held.current = [];
    if (walk.current) walk.current = { ...walk.current, facing: face };
    exclaim.current = npcKey(npc);
    draw();
    const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
    sfx("select");
    const STEP_MS = 140;
    later(() => {
      exclaim.current = null;
      path.forEach((p, i) =>
        later(() => {
          npcPos.current[npcKey(npc)] = p;
          draw();
        }, i * STEP_MS),
      );
      later(() => sayThen(npc.line ?? "", () => startBattle(npc.trainerId!)), path.length * STEP_MS + 120);
    }, 500);
  };

  // 보이게 되면 다시 그린다. 전투가 끝나 돌아온 거라면 이긴 목록을 다시 읽고 트레이너를 제자리로 돌린다.
  useEffect(() => {
    if (visible) {
      if (phase.current === "battle" && !starting.current && !live.current.battle) {
        phase.current = "idle";
        npcPos.current = {};
        held.current = [];
        refreshDefeated();
      }
      draw();
      kick();
    }
  }, [visible, interior]);

  // 아래 화면(벽 글씨 질문 등)이 닫히면 푼 퍼즐·연 방을 다시 읽는다(방금 열었으면 벽에 구멍이 생긴다)
  useEffect(() => {
    if (!place) refreshAlph();
  }, [place]);

  useEffect(() => {
    const talk = (npc: InteriorNpc) => {
      if (!live.current.interior) return;
      held.current = [];
      sfx("select");
      if (npc.action === "devCertificate") {
        // 이스터에그 ③: 이야기를 들려준 뒤 서버에 증서를 요청한다(완성·이미 받음 판정은 서버).
        sayThen(npc.line ?? "", () =>
          invoke<DevroomCertResponse>("devroom_certificate")
            .then((r) => {
              if (!r.already) sfx("pop");
              say(devroomCertText(r));
            })
            .catch((e: unknown) => say(devroomCertError(e))),
        );
      } else if (npc.action === "dexLab") {
        // 태초 연구소: 이야기 → 세대별 현황 안내 → 받을 보상이 있으면 그 자리에서 받는다(서버가 다시 세어 판정).
        sayThen(npc.line ?? "", () =>
          invoke<DexResponse>("get_pokedex")
            .then((r) => {
              const claims = dexLabClaims(r.rewards);
              const summary = dexLabSummary(r.rewards, r.caught);
              if (!claims.length) return say(summary);
              sayThen(summary, async () => {
                try {
                  const got: DexRewardResponse[] = [];
                  for (const c of claims) got.push(await invoke<DexRewardResponse>("claim_dex_reward", { generation: c.generation, stage: c.stage }));
                  sfx("pop");
                  say(got.map(rewardNotice).join(" "));
                } catch {
                  say(DEX_LAB_ERROR);
                }
              });
            })
            .catch(() => say(DEX_LAB_ERROR)),
        );
      } else if (npc.opens) setPlace({ kind: npc.opens, name: live.current.interior.name, puzzle: live.current.interior.puzzle });
      else if (npc.trainerId) {
        const done = defeated.current?.includes(npc.trainerId);
        const d = INTERIORS[live.current.interior.kind];
        const hint = !done && defeated.current ? orderHint(d, npc, defeated.current) : null;
        if (done) say(npc.afterLine ?? npc.line ?? "");
        else if (hint) say(hint);
        else {
          phase.current = "encounter";
          sayThen(npc.line ?? "", () => startBattle(npc.trainerId!));
        }
      } else say(npc.line ?? "");
    };
    // 대사만 있는 말 걸기(체육관 사람·석상): 위 화면에 대화창이 뜨고 A 로 닫으면 실내로 돌아온다.
    const say = (text: string) => setScene({ art: null, artKey: `interior-${Date.now()}`, anim: "fade", text, onAdvance: () => setScene(null) });
    // 알프 숨은 방 몬스터볼: 바라보고 A. 아이템·위치(방을 열었는지)는 서버가 확인한다(계정당 한 번).
    const pickBall = (i: number) => {
      const it = live.current.interior;
      const spot = it ? (it.kind === "alphHidden" ? ALPH_HIDDEN[it.puzzle ?? "kabuto"].pickups[i] : INTERIORS[it.kind].items?.cells[i]) : undefined;
      if (!spot || !spot.id || pickupBusy.current) return;
      held.current = [];
      const spotId = spot.id;
      pickupBusy.current = true;
      invoke<PickupTakeResponse>("pickup_take", { id: spotId })
        .then((v) => {
          sfx("pop");
          takenIds.current.add(spotId);
          draw();
          say(pickupSuccessText(v.nameKo, v.qty));
        })
        .catch((e: unknown) => {
          sfx("deny");
          if (String(e) === "already_taken") {
            takenIds.current.add(spotId);
            draw();
          }
          say(pickupErrorText(e));
        })
        .finally(() => {
          pickupBusy.current = false;
        });
    };
    const onDown = (e: KeyboardEvent) => {
      const { visible: vis, interior: it, place: pl } = live.current;
      if (!vis || !it || pl || phase.current !== "idle" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const dir = dirOf(e);
      if (dir) {
        e.preventDefault();
        if (!e.repeat) held.current = pressDir(held.current, dir);
        kick();
      } else if (isA(e) && !e.repeat && walk.current && !walk.current.move) {
        const d = INTERIORS[it.kind];
        const st = walk.current;
        const npc = npcInFront(d, st.x, st.y, st.facing);
        const ball = itemInFront(d, st.x, st.y, st.facing, roomState().pickedItems);
        if (ball >= 0) {
          e.preventDefault();
          pickBall(ball);
        } else if (npc) {
          e.preventDefault();
          npcFacing.current[npcKey(npc)] = opposite(st.facing);
          draw();
          talk(npc);
        } else {
          const sign = signInFront(d, st.x, st.y, st.facing);
          if (sign) {
            e.preventDefault();
            held.current = [];
            sfx("select");
            const puz = it.puzzle ?? "kabuto";
            if (sign.opens && sign.requires && !defeated.current?.includes(sign.requires)) say(sign.text); // 아직 열리지 않은 문
            else if (sign.opens) setPlace({ kind: sign.opens, name: it.name, puzzle: it.puzzle });
            else if (sign.hidden && alphState.current.opened.includes(puz)) say("무너진 벽 너머로 안쪽 방이 이어져 있다.");
            else if (sign.hidden && alphState.current.solved.includes(puz) && !alphState.current.opened.includes(puz)) setPlace({ kind: "alphHidden", name: it.name, puzzle: puz });
            else say((it.puzzle && sign.byPuzzle?.[it.puzzle]) || sign.text);
          }
        }
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const dir = dirOfCode(e.code);
      if (dir) held.current = releaseDir(held.current, dir);
    };
    const onBlur = () => {
      held.current = [];
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [setPlace, setScene]);

  return (
    <div ref={wrapRef} className="field" style={{ display: visible ? "block" : "none" }}>
      <canvas ref={canvasRef} className="field-canvas" />
    </div>
  );
}
