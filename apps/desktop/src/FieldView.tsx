import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { advance, cameraOrigin, currentDir, heroCell, initialWalk, otherRender, pressDir, releaseDir, renderPos, sheetMode, type Dir, type MoveMode, type OtherWalker, type WalkInput, type WalkState } from "@kant/field";
import { fieldKeysEnabled } from "./fieldInput";
import { objectOpacity, type OccludingPlacement } from "./fieldOcclusion";
import { useServerUrl } from "./hooks";
import { startSession } from "./BattleScreen";
import { interiorKindOfDoor, type ItemBallPickupResponse, type ItemBallsResponse, type ItemBallView, type WildResponse } from "@kant/shared";
import { sfx } from "./sound";
import { chatErrorText, clampBody, prepareBody, shouldSendOnEnter } from "./chat";
import { useUi } from "./ui";

type SpriteInfo = { ax: number; ay: number; w: number; h: number; ox: number; oy: number };
type WorldJson = {
  tile: number;
  w: number;
  h: number;
  start: { x: number; y: number };
  collision: string[];
  heights: string[];
  sprites: Record<string, SpriteInfo>;
  objects: ({ id: string; b: number } & OccludingPlacement)[];
  /** 지도 위치(칸)와 구간 번호("1"~"5", "town", "none") */
  maps: { id: string; section: string; x: number; y: number; w: number; h: number }[];
  /** 건물 문(월드 칸 좌표) */
  doors: { x: number; y: number; interior: string; name: string }[];
};
type Placement = WorldJson["objects"][number];
type Resources = {
  world: WorldJson;
  heights: number[][];
  base: HTMLImageElement;
  objs: HTMLImageElement;
  heroes: Record<MoveMode, HTMLImageElement>;
  /** 발밑 줄(b)별 오브젝트 */
  rows: Placement[][];
};

type Other = { name: string; trainer: string | null; w: OtherWalker };
type PresenceEvent =
  | { type: "presence"; id: string; name: string; trainer: string | null; x: number; y: number; dir: Dir; mode: MoveMode; ms: number }
  | { type: "presence_leave"; id: string }
  | { type: "time_levelup"; ups: { nameKo: string; level: number; evolve: boolean }[] };
type Sheets = Record<MoveMode, HTMLImageElement>;

/** 풀숲 칸에 도착할 때마다 야생 포켓몬을 만날 확률 */
const ENCOUNTER_RATE = 0.1;
const HERO_CELL = 48; // hero-*.png 한 칸(px)
const HERO_FEET = 45; // 칸 위에서 발까지(px)
const DIR_KEYS: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`그림을 못 받았다: ${src}`));
    img.src = src;
  });
}

const walkable = (w: WorldJson, x: number, y: number) => ".g".includes(w.collision[y]?.[x] ?? "#");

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
  const [base, objs, walk] = await Promise.all(
    ["world-base", "world-objects", `hero-${trainer}-walk`].map((n) => loadImage(`${url}/field/${n}.png`)),
  );
  // 달리기·자전거 그림이 없는 주인공(레드)은 걷기 그림으로 대신한다.
  const [run, bike] = await Promise.all(
    ["run", "bike"].map((m) => loadImage(`${url}/field/hero-${trainer}-${m}.png`).catch(() => walk!)),
  );
  const rows: Placement[][] = Array.from({ length: world.h + 12 }, () => []);
  for (const o of world.objects) rows[o.b]?.push(o);
  return { world, heights: world.heights.map((r) => r.split("").map(Number)), base: base!, objs: objs!, heroes: { walk: walk!, run: run!, bike: bike! }, rows };
}

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

/**
 * 위 화면의 필드: 주인공이 화면 가운데에서 걷는다. 움직이는 동안만 requestAnimationFrame 으로 다시 그린다.
 * visible 이 false 면(상자 결과·강점 보기 등이 위 화면을 쓰는 중) 숨기고 키도 받지 않는다. 상태는 그대로 둔다.
 */
export function FieldView({ visible, fallbackLabel }: { visible: boolean; fallbackLabel: string }) {
  const url = useServerUrl();
  const urlRef = useRef(url);
  urlRef.current = url;
  const { trainer, owned, setBattle, setPlace, setInterior, setScene } = useUi();
  const encounterBusy = useRef(false);
  const ownedRef = useRef(owned);
  ownedRef.current = owned;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const res = useRef<Resources | null>(null);
  const walk = useRef<WalkState | null>(null);
  const keys = useRef({ held: [] as Dir[], run: false, bike: false });
  const raf = useRef(0);
  const last = useRef(0);
  const others = useRef(new Map<string, Other>());
  const sheetCache = useRef(new Map<string, Sheets | "loading">());
  const sentKey = useRef("");
  // 말풍선: 보낸 사람(내 것은 "me", 남은 계정 id)별 마지막 전체 채팅
  const bubbles = useRef(new Map<string, { text: string; until: number; msgId: number }>());
  const [chatOpen, setChatOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [chatErr, setChatErr] = useState<string | null>(null);
  const chatInput = useRef<HTMLInputElement>(null);
  const balls = useRef<ItemBallView[]>([]);
  const ballImg = useRef<HTMLImageElement | null>(null);
  const lastCenter = useRef<Resources["world"]["doors"][number] | null>(null);
  const visibleRef = useRef(visible);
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
      Promise.all(["walk", "run", "bike"].map((m) => loadImage(`${url}/field/hero-${trainer}-${m}.png`)))
        .then(([walk, run, bike]) => {
          sheetCache.current.set(trainer, { walk: walk!, run: run!, bike: bike! });
          kickRef.current();
        })
        .catch(() => sheetCache.current.set(trainer, "loading"));
    }
    return null;
  };

  const input = (): WalkInput => ({ dir: currentDir(keys.current.held), run: keys.current.run, bike: keys.current.bike });

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const r = res.current;
    const st = walk.current;
    if (!canvas || !wrap || !r || !st) return;
    const cw = wrap.clientWidth;
    const ch = wrap.clientHeight;
    if (cw === 0 || ch === 0) return;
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
    ctx.fillStyle = "#1c3a1c";
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(r.base, -camX, -camY);

    const nowMs = performance.now();
    const rowOf = (y: number) => Math.round(y);
    type Actor = { row: number; paint: () => void };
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
    const actors: Actor[] = [
      {
        row: st.move ? (st.move.elapsed / st.move.duration >= 0.5 ? st.move.toY : st.move.fromY) : st.y,
        paint: () => {
          const cell = heroCell(st);
          sprite(r.heroes[sheetMode(st, input())], cell.col, cell.row, pos.x, pos.y, pos.hop);
        },
      },
    ];
    for (const o of others.current.values()) {
      const sheets = sheetFor(o.trainer);
      if (!sheets) continue;
      const rr = otherRender(o.w, nowMs);
      if (rr.x * T - camX < -HERO_CELL || rr.x * T - camX > cw + HERO_CELL || rr.y * T - camY < -HERO_CELL || rr.y * T - camY > ch + HERO_CELL) continue;
      actors.push({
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
    const bi = ballImg.current;
    if (bi) {
      for (const b of balls.current) {
        if (b.x * T - camX < -T || b.x * T - camX > cw + T || b.y * T - camY < -T || b.y * T - camY > ch + T) continue;
        actors.push({
          row: b.y,
          paint: () => {
            const bob = Math.sin(nowMs / 400 + b.x * 3 + b.y) * 1.5;
            ctx.fillStyle = "rgba(0,0,0,0.25)";
            ctx.beginPath();
            ctx.ellipse((b.x + 0.5) * T - camX, (b.y + 1) * T - 4 - camY, 7, 3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.drawImage(bi, (b.x + 0.5) * T - 10 - camX, (b.y + 1) * T - 22 - camY + bob, 20, 20);
          },
        });
      }
    }
    actors.sort((p, q) => p.row - q.row);
    let next = 0;
    const top = Math.max(0, Math.floor(camY / T) - 2);
    const bottom = Math.min(r.rows.length - 1, Math.ceil((camY + ch) / T) + 8);
    for (let b = top; b <= bottom; b++) {
      while (next < actors.length && b > actors[next]!.row) actors[next++]!.paint();
      for (const o of r.rows[b]!) {
        const s = r.world.sprites[o.id];
        if (!s) continue;
        const dx = o.x * T + s.ox - camX;
        const dy = o.y * T + s.oy - camY;
        if (dx + s.w < 0 || dx > cw || dy + s.h < 0 || dy > ch) continue;
        ctx.globalAlpha = objectOpacity(o, pos.x, pos.y);
        ctx.drawImage(r.objs, s.ax, s.ay, s.w, s.h, dx, dy, s.w, s.h);
        ctx.globalAlpha = 1;
      }
    }
    while (next < actors.length) actors[next++]!.paint();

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
      drawBubble(b.text, (rr.x + 0.5) * T - camX, (rr.y + 1) * T - HERO_FEET - camY - 4);
    }
  }, []);

  // 내 위치를 서버에 알린다: 걸음을 시작할 때와 멈출 때(또는 방향을 바꿀 때)만.
  const announce = useCallback((n: WalkState, inp: WalkInput) => {
    const m = n.move;
    const key = m ? `m${m.toX},${m.toY},${m.dir},${m.mode}` : `s${n.x},${n.y},${n.facing},${inp.bike}`;
    if (key === sentKey.current) return;
    sentKey.current = key;
    const msg = m
      ? { x: m.toX, y: m.toY, dir: m.dir, mode: m.mode, ms: Math.round(m.duration) }
      : { x: n.x, y: n.y, dir: n.facing, mode: inp.bike ? "bike" : "walk", ms: 0 };
    invoke("send_position", msg).catch(() => {});
  }, []);

  const maybeEncounter = (r: Resources, x: number, y: number) => {
    // 문 칸에 도착하면 센터·상점을 열고, 아직 들어갈 수 없는 건물은 안내만 한다.
    const door = r.world.doors?.find((d) => d.x === x && d.y === y);
    if (door) {
      if (door.name.includes("센터")) lastCenter.current = door;
      keys.current = { held: [], run: false, bike: keys.current.bike };
      // 센터·상점은 건물 안으로 들어가 NPC 에게 말을 건다. 아직 실내가 없는 건물은 안내만 한다.
      const kind = interiorKindOfDoor(door.name);
      if (kind) {
        invoke("send_presence_hide").catch(() => {}); // 건물 안에서는 다른 플레이어 화면에서 사라진다
        setInterior({ kind, name: door.name, door: { x: door.x, y: door.y } });
      }
      else setPlace({ kind: "locked", name: door.name });
      return;
    }
    if (encounterBusy.current || r.world.collision[y]?.[x] !== "g" || Math.random() >= ENCOUNTER_RATE) return;
    const m = r.world.maps.find((mm) => x >= mm.x && x < mm.x + mm.w && y >= mm.y && y < mm.y + mm.h);
    const section = Number(m?.section);
    if (!Number.isInteger(section) || section < 1) return;
    encounterBusy.current = true;
    invoke<WildResponse>("wild_start", { section })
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

  const tick = useCallback(
    (now: number) => {
      raf.current = 0;
      const r = res.current;
      const st = walk.current;
      if (!r || !st || !visibleRef.current) return;
      const dt = Math.min(now - last.current, 100);
      last.current = now;
      const inp = input();
      walk.current = advance(st, { collision: r.world.collision, heights: r.heights }, inp, dt);
      const n = walk.current;
      announce(n, inp);
      // 풀숲 칸에 막 도착했으면 일정 확률로 야생 포켓몬을 만난다(서버가 상대와 레벨을 정한다).
      const arrived = st.move && (!n.move || n.move.toX !== st.move.toX || n.move.toY !== st.move.toY) ? { x: st.move.toX, y: st.move.toY } : null;
      if (arrived) maybeEncounter(r, arrived.x, arrived.y);
      draw();
      const t = performance.now();
      const othersMoving = [...others.current.values()].some((o) => o.w.ms > 0 && t - o.w.t0 < o.w.ms + 50);
      if (n.move || inp.dir || n.turn > 0 || othersMoving) raf.current = requestAnimationFrame(tick);
    },
    [draw, announce],
  );

  // 발밑이나 바로 앞 칸의 아이템볼을 줍는다(서버가 거리·가방 여유를 확인하고 먼저 주운 사람에게 준다).
  const say = (text: string) => setScene({ art: null, artKey: `ball-${Date.now()}`, anim: "fade", text, onAdvance: () => setScene(null) });
  const pickFront = (): boolean => {
    const st = walk.current;
    if (!st || st.move || !res.current) return false;
    const v = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[st.facing];
    const ball = balls.current.find((b) => (b.x === st.x && b.y === st.y) || (b.x === st.x + v[0]! && b.y === st.y + v[1]!));
    if (!ball) return false;
    keys.current = { held: [], run: false, bike: keys.current.bike };
    invoke<ItemBallPickupResponse>("pickup_itemball", { id: ball.id })
      .then((r) => {
        balls.current = balls.current.filter((b) => b.id !== ball.id);
        sfx("pop");
        say(`${r.nameKo} ${r.qty}개를 주웠다!`);
      })
      .catch((e: unknown) => {
        const code = String(e);
        if (code === "not_found") {
          balls.current = balls.current.filter((b) => b.id !== ball.id);
          say("앗, 이미 누군가 주워 갔다.");
        } else if (code === "bag_full") say("가방이 가득 차서 주울 수 없다.");
        sfx("deny");
      });
    return true;
  };
  const openChat = () => {
    keys.current = { held: [], run: false, bike: keys.current.bike };
    setChatErr(null);
    setChatOpen(true);
  };
  const closeChat = () => {
    setChatOpen(false);
    setDraft("");
    setChatErr(null);
    chatInput.current?.blur();
  };
  const sendChat = async () => {
    const body = prepareBody(draft);
    if (body === null) {
      if (draft.trim() === "") closeChat();
      else setChatErr(chatErrorText("invalid_message"));
      return;
    }
    try {
      await invoke("chat_call", { method: "POST", path: "/chat/global", body: { clientMessageId: crypto.randomUUID(), body } });
      closeChat();
    } catch (e) {
      setChatErr(chatErrorText(e));
    }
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
        } else if (ev.type === "presence_leave") {
          others.current.delete(ev.id);
        } else {
          const prev = others.current.get(ev.id);
          const now = performance.now();
          const cur = prev ? otherRender(prev.w, now) : null;
          // 알림이 조금 늦거나 몰려도 멈칫하지 않게, 걷는 중에는 1.25배 느리게 이어 그리고(앞 걸음이 끝나기 전에 다음이 와서 이어진다),
          // 멈출 때는 남은 거리를 짧게 미끄러져 간다. 시작점은 지금 그려지는 위치다.
          const dist = cur ? Math.hypot(cur.x - ev.x, cur.y - ev.y) : 0;
          const ms = ev.ms > 0 ? Math.round(ev.ms * 1.25) : dist > 0.01 ? Math.max(60, Math.round(dist * 150)) : 0;
          others.current.set(ev.id, {
            name: ev.name,
            trainer: ev.trainer,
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
    return () => {
      dead = true;
      offs.forEach((f) => f());
    };
  }, []);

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
        const spot = saved && walkable(r.world, saved.x, saved.y) ? saved : plazaCenter(r.world);
        walk.current = initialWalk(spot.x, spot.y);
        sentKey.current = "";
        announce(walk.current, input());
        loadImage(`${url}/sprites/items/poke-ball.png`).then((img) => ((ballImg.current = img), kickRef.current())).catch(() => {});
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
      walk.current = initialWalk(door.x, door.y + 1);
      sentKey.current = "";
      announce(walk.current, input());
      drawRef.current();
      setPlace({ kind: "center", name: door.name, healed: true });
    };
    window.addEventListener("kant:whiteout", onWhiteout);
    return () => window.removeEventListener("kant:whiteout", onWhiteout);
  }, []);

  // 필드의 아이템볼: 보이는 동안 20초마다 목록을 다시 받는다(누가 주웠거나 새로 놓인 것을 반영).
  useEffect(() => {
    if (!ready) return;
    const load = () => {
      if (!visibleRef.current) return;
      invoke<ItemBallsResponse>("get_itemballs")
        .then((r) => {
          balls.current = r.balls;
          kickRef.current();
          if (!raf.current) drawRef.current();
        })
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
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
  useEffect(() => {
    if (chatOpen) chatInput.current?.focus();
  }, [chatOpen]);

  // 건물 밖으로 나오면 문 바로 앞(아래)에 선다.
  useEffect(() => {
    const onExit = (e: Event) => {
      const door = (e as CustomEvent<{ x: number; y: number }>).detail;
      keys.current = { held: [], run: false, bike: keys.current.bike };
      walk.current = initialWalk(door.x, door.y + 1);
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

  // 숨겨지면 멈추고 눌린 키를 잊는다
  useEffect(() => {
    if (visible) return;
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
    keys.current = { held: [], run: false, bike: keys.current.bike };
  }, [visible]);

  // 키: 화살표 이동, x 달리기(누르는 동안), c 자전거 타고 내리기. 아래 화면이 홈일 때만.
  useEffect(() => {
    const active = () => visibleRef.current && fieldKeysEnabled() && !!res.current;
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (!active()) {
        // 걷기 키가 꺼지는 순간 눌려 있던 키를 잊는다
        keys.current = { held: [], run: false, bike: keys.current.bike };
        return;
      }
      const dir = DIR_KEYS[e.key];
      if (dir) {
        e.preventDefault();
        if (!e.repeat) keys.current.held = pressDir(keys.current.held, dir);
        kick();
      } else if (e.code === "KeyX" && ownedRef.current.includes("running-shoes")) {
        keys.current.run = true;
        kick();
      } else if ((e.key === "Enter" || e.key === "z" || e.key === "Z") && !e.repeat) {
        // 앞에 아이템볼이 있으면 줍고, 없을 때 Enter 는 채팅 입력칸을 연다.
        if (!pickFront() && e.key === "Enter") {
          e.preventDefault();
          openChat();
        }
      } else if (e.code === "KeyC" && !e.repeat && ownedRef.current.includes("bicycle")) {
        keys.current.bike = !keys.current.bike;
        kick();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const dir = DIR_KEYS[e.key];
      if (dir) keys.current.held = releaseDir(keys.current.held, dir);
      else if (e.code === "KeyX") keys.current.run = false;
    };
    const onBlur = () => {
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
      {chatOpen && (
        <div className="field-chat">
          <input
            ref={chatInput}
            value={draft}
            maxLength={400}
            placeholder="전체 채팅 (Enter 전송 · Esc 닫기)"
            onChange={(e) => setDraft(clampBody(e.target.value))}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                closeChat();
              } else if (shouldSendOnEnter({ key: e.key, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode, shiftKey: e.shiftKey })) {
                e.preventDefault();
                void sendChat();
              }
            }}
          />
          {chatErr && <span className="field-chat-err">{chatErr}</span>}
        </div>
      )}
      {!ready && <div className="sign">{error ? `필드를 못 불러왔다: ${error}` : fallbackLabel || "필드 준비 중"}</div>}
    </div>
  );
}
