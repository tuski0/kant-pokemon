import { useCallback, useEffect, useRef, useState } from "react";
import { advance, cameraOrigin, currentDir, heroCell, initialWalk, pressDir, releaseDir, renderPos, sheetMode, type Dir, type MoveMode, type WalkInput, type WalkState } from "@kant/field";
import { fieldKeysEnabled } from "./fieldInput";
import { objectOpacity, type OccludingPlacement } from "./fieldOcclusion";
import { useServerUrl } from "./hooks";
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
  const { trainer } = useUi();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const res = useRef<Resources | null>(null);
  const walk = useRef<WalkState | null>(null);
  const keys = useRef({ held: [] as Dir[], run: false, bike: false });
  const raf = useRef(0);
  const last = useRef(0);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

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

    const playerRow = st.move ? (st.move.elapsed / st.move.duration >= 0.5 ? st.move.toY : st.move.fromY) : st.y;
    let heroDrawn = false;
    const drawHero = () => {
      heroDrawn = true;
      const inp = input();
      const sheet = r.heroes[sheetMode(st, inp)];
      const cell = heroCell(st);
      const fx = (pos.x + 0.5) * T - HERO_CELL / 2 - camX;
      const fy = (pos.y + 1) * T - HERO_FEET - pos.hop * T - camY;
      if (pos.hop > 0) {
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath();
        ctx.ellipse(fx + HERO_CELL / 2, (pos.y + 1) * T - 3 - camY, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.drawImage(sheet, cell.col * HERO_CELL, cell.row * HERO_CELL, HERO_CELL, HERO_CELL, fx, fy, HERO_CELL, HERO_CELL);
    };
    const top = Math.max(0, Math.floor(camY / T) - 2);
    const bottom = Math.min(r.rows.length - 1, Math.ceil((camY + ch) / T) + 8);
    for (let b = top; b <= bottom; b++) {
      if (!heroDrawn && b > playerRow) drawHero();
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
    if (!heroDrawn) drawHero();
  }, []);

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
      draw();
      const n = walk.current;
      if (n.move || inp.dir || n.turn > 0) raf.current = requestAnimationFrame(tick);
    },
    [draw],
  );

  const kick = useCallback(() => {
    if (raf.current || !res.current || !visibleRef.current) return;
    last.current = performance.now();
    raf.current = requestAnimationFrame(tick);
  }, [tick]);

  // 그림·지도 받기
  useEffect(() => {
    if (!url || !trainer) return;
    let dead = false;
    loadResources(url, trainer)
      .then((r) => {
        if (dead) return;
        res.current = r;
        walk.current = initialWalk(r.world.start.x, r.world.start.y);
        setReady(true);
      })
      .catch((e: unknown) => {
        if (!dead) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      dead = true;
    };
  }, [url, trainer]);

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
      } else if (e.code === "KeyX") {
        keys.current.run = true;
        kick();
      } else if (e.code === "KeyC" && !e.repeat) {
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
      {!ready && <div className="sign">{error ? "필드를 못 불러왔다 (pnpm field:walk 후 서버 재시작)" : fallbackLabel || "필드 준비 중"}</div>}
    </div>
  );
}
